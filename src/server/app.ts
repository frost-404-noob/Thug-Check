import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { Language } from '../shared/types.ts';
import { analyzeWithGemini } from './gemini.ts';
import { createSecurityHeadersMiddleware } from './headers.ts';
import { buildFailClosedResponse, validateAndMergeAnalysis } from './outputValidator.ts';
import {
  createDailyBudget,
  createRateLimiter,
  extractClientIp,
  type DailyBudget,
  type RateLimiter,
} from './rateLimit.ts';
import { redactSensitiveDigits } from './redact.ts';
import { runDeterministicRules } from './rules.ts';
import {
  InputValidationError,
  normalizeAndValidateText,
  validateImagePayload,
} from './validation.ts';

export interface AppDependencies {
  devPreview?: boolean;
  rateLimiter?: RateLimiter;
  dailyBudget?: DailyBudget;
  analyzerFn?: (params: {
    redactedText: string;
    imageBuffer?: Buffer;
    imageMimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
    language: Language;
  }) => Promise<unknown>;
}

export function createApp(deps: AppDependencies = {}): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const maxDaily = Math.max(1, Number(process.env.MAX_DAILY_ANALYSES || 500) || 500);
  const rateLimiter = deps.rateLimiter ?? createRateLimiter(10, 60_000);
  const dailyBudget = deps.dailyBudget ?? createDailyBudget(maxDaily);
  const analyzerFn = deps.analyzerFn ?? analyzeWithGemini;

  app.use(createSecurityHeadersMiddleware(Boolean(deps.devPreview)));

  // Minimal privacy-safe audit log: timestamp, status, latencyMs ONLY (never IP, message, or verdict).
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api') || req.path === '/healthz') {
        const entry = {
          timestamp: new Date().toISOString(),
          status: res.statusCode,
          latencyMs: Date.now() - start,
        };
        process.stdout.write(`${JSON.stringify(entry)}\n`);
      }
    });
    next();
  });

  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  // Enforce POST-only & strict Content-Type before parsing JSON body
  app.all('/api/analyze', (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      res.status(405).json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' });
      return;
    }

    const contentType = req.headers['content-type'] ?? '';
    if (!/^application\/json\b/i.test(contentType)) {
      res.status(415).json({ error: 'Content-Type must be application/json.', code: 'UNSUPPORTED_MEDIA_TYPE' });
      return;
    }

    next();
  });

  app.post(
    '/api/analyze',
    express.json({ limit: '6mb', strict: true }),
    async (req: Request, res: Response) => {
      const clientIp = extractClientIp(req);
      const rateCheck = rateLimiter.check(clientIp);
      if (!rateCheck.allowed) {
        res.setHeader('Retry-After', String(rateCheck.retryAfterSec));
        res.status(429).json({
          error: 'Too many requests. Please wait a minute before trying again.',
          code: 'RATE_LIMITED',
        });
        return;
      }

      const budgetCheck = dailyBudget.consume();
      if (!budgetCheck.allowed) {
        res.status(503).json({
          error: 'Daily safety analysis budget reached. Service is temporarily paused to protect capacity.',
          code: 'DAILY_BUDGET_EXHAUSTED',
        });
        return;
      }

      const body = req.body;
      if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        res.status(400).json({ error: 'Request body must be a JSON object.', code: 'INVALID_BODY' });
        return;
      }

      const language: Language = body.language === 'ne' ? 'ne' : 'en';

      let normalizedText = '';
      let validatedImage: { buffer: Buffer; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' } | undefined;

      try {
        normalizedText = normalizeAndValidateText(body.text);
        if (body.imageBase64 !== undefined && body.imageBase64 !== null && body.imageBase64 !== '') {
          validatedImage = validateImagePayload(body.imageBase64, body.imageMimeType);
        }
      } catch (err) {
        if (err instanceof InputValidationError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(400).json({ error: 'Invalid input.', code: 'INVALID_INPUT' });
        return;
      }

      if (normalizedText.trim().length === 0 && !validatedImage) {
        res.status(400).json({
          error: 'Please provide message text or a screenshot to analyze.',
          code: 'EMPTY_SUBMISSION',
        });
        return;
      }

      const redaction = redactSensitiveDigits(normalizedText);
      const rulesResult = runDeterministicRules(normalizedText);

      try {
        const rawAiOutput = await analyzerFn({
          redactedText: redaction.redactedText,
          imageBuffer: validatedImage?.buffer,
          imageMimeType: validatedImage?.mimeType,
          language,
        });

        const merged = validateAndMergeAnalysis(
          rawAiOutput,
          normalizedText,
          rulesResult,
          redaction.redactedCount
        );

        res.status(200).json(merged);
      } catch (err) {
        const errStatus = (err as { status?: number })?.status;
        // Fail closed with generic message; never expose stack traces or API keys
        if (errStatus === 429) {
          const fallback = buildFailClosedResponse(rulesResult, redaction.redactedCount, 'quota');
          res.status(429).json({
            error:
              'AI service quota reached temporarily. Please wait a minute and retry, or check your API key tier in Settings > Secrets.',
            code: 'UPSTREAM_RATE_LIMIT',
            fallback,
          });
          return;
        }
        const fallback = buildFailClosedResponse(rulesResult, redaction.redactedCount, 'unavailable');
        res.status(503).json({
          error: 'Unable to complete AI analysis safely. Please retry later or call your bank directly.',
          code: 'AI_UNAVAILABLE',
          fallback,
        });
      }
    }
  );

  // Body-parser and unhandled error middleware (never leaks stack traces)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const errObj = err as { type?: string; status?: number };
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      res.status(413).json({ error: 'Request payload exceeds 6 MB limit.', code: 'PAYLOAD_TOO_LARGE' });
      return;
    }
    if (errObj?.type === 'entity.parse.failed' || errObj?.status === 400) {
      res.status(400).json({ error: 'Malformed JSON payload.', code: 'MALFORMED_JSON' });
      return;
    }
    res.status(500).json({ error: 'Internal server error.', code: 'INTERNAL_ERROR' });
  });

  return app;
}
