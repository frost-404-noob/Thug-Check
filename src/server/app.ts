import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import {
  getMaxDailyAnalysesFromEnv,
  processAnalyzeRequest,
  type AnalyzerFn,
} from './analyzeHandler.ts';
import { analyzeWithConfiguredProviders } from './aiProvider.ts';
import { createSecurityHeadersMiddleware } from './headers.ts';
import {
  createDailyBudget,
  createRateLimiter,
  extractClientIp,
  type DailyBudget,
  type RateLimiter,
} from './rateLimit.ts';

export interface AppDependencies {
  devPreview?: boolean;
  rateLimiter?: RateLimiter;
  dailyBudget?: DailyBudget;
  analyzerFn?: AnalyzerFn;
}

export function createApp(deps: AppDependencies = {}): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const rateLimiter = deps.rateLimiter ?? createRateLimiter(10, 60_000);
  const dailyBudget = deps.dailyBudget ?? createDailyBudget(getMaxDailyAnalysesFromEnv());
  const analyzerFn = deps.analyzerFn ?? analyzeWithConfiguredProviders;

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
      const result = await processAnalyzeRequest({
        clientIp,
        body: req.body,
        deps: { rateLimiter, dailyBudget, analyzerFn },
      });

      if (result.headers) {
        for (const [key, value] of Object.entries(result.headers)) {
          res.setHeader(key, value);
        }
      }
      res.status(result.status).json(result.body);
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
