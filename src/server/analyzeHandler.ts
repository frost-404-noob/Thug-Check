import type { Language } from '../shared/types.ts';
import { analyzeWithConfiguredProviders } from './aiProvider.ts';
import { buildFailClosedResponse, validateAndMergeAnalysis } from './outputValidator.ts';
import {
  createDailyBudget,
  createRateLimiter,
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

export type AnalyzerFn = (params: {
  redactedText: string;
  imageBuffer?: Buffer;
  imageMimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  language: Language;
}) => Promise<unknown>;

export interface AnalyzeHandlerDeps {
  rateLimiter: RateLimiter;
  dailyBudget: DailyBudget;
  analyzerFn: AnalyzerFn;
}

export interface AnalyzeHttpResult {
  status: number;
  headers?: Record<string, string>;
  body: unknown;
}

export function getMaxDailyAnalysesFromEnv(): number {
  return Math.max(1, Number(process.env.MAX_DAILY_ANALYSES || 500) || 500);
}

export function createDefaultAnalyzeDeps(): AnalyzeHandlerDeps {
  return {
    rateLimiter: createRateLimiter(10, 60_000),
    dailyBudget: createDailyBudget(getMaxDailyAnalysesFromEnv()),
    analyzerFn: analyzeWithConfiguredProviders,
  };
}

export async function processAnalyzeRequest(params: {
  clientIp: string;
  body: unknown;
  deps: AnalyzeHandlerDeps;
}): Promise<AnalyzeHttpResult> {
  const { clientIp, body, deps } = params;

  const rateCheck = deps.rateLimiter.check(clientIp);
  if (!rateCheck.allowed) {
    return {
      status: 429,
      headers: { 'Retry-After': String(rateCheck.retryAfterSec) },
      body: {
        error: 'Too many requests. Please wait a minute before trying again.',
        code: 'RATE_LIMITED',
      },
    };
  }

  const budgetCheck = deps.dailyBudget.consume();
  if (!budgetCheck.allowed) {
    return {
      status: 503,
      body: {
        error: 'Daily safety analysis budget reached. Service is temporarily paused to protect capacity.',
        code: 'DAILY_BUDGET_EXHAUSTED',
      },
    };
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return {
      status: 400,
      body: { error: 'Request body must be a JSON object.', code: 'INVALID_BODY' },
    };
  }

  const payload = body as Record<string, unknown>;
  const language: Language = payload.language === 'ne' ? 'ne' : 'en';

  let normalizedText = '';
  let validatedImage:
    | { buffer: Buffer; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' }
    | undefined;

  try {
    normalizedText = normalizeAndValidateText(payload.text);
    if (
      payload.imageBase64 !== undefined &&
      payload.imageBase64 !== null &&
      payload.imageBase64 !== ''
    ) {
      validatedImage = validateImagePayload(payload.imageBase64, payload.imageMimeType);
    }
  } catch (err) {
    if (err instanceof InputValidationError) {
      return {
        status: err.statusCode,
        body: { error: err.message, code: err.code },
      };
    }
    return {
      status: 400,
      body: { error: 'Invalid input.', code: 'INVALID_INPUT' },
    };
  }

  if (normalizedText.trim().length === 0 && !validatedImage) {
    return {
      status: 400,
      body: {
        error: 'Please provide message text or a screenshot to analyze.',
        code: 'EMPTY_SUBMISSION',
      },
    };
  }

  const redaction = redactSensitiveDigits(normalizedText);
  const rulesResult = runDeterministicRules(normalizedText);

  try {
    const rawAiOutput = await deps.analyzerFn({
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

    return { status: 200, body: merged };
  } catch (err) {
    const errObj = err as { status?: number; providerFailures?: Array<{ provider: string; status?: number }> };
    const errStatus = errObj?.status;
    // Fail closed with generic message; never expose stack traces or API keys
    if (errStatus === 429) {
      const fallback = buildFailClosedResponse(rulesResult, redaction.redactedCount, 'quota');
      return {
        status: 429,
        body: {
          error:
            'AI service quota reached temporarily. Please wait a minute and retry, or check your API key tier in Settings > Secrets.',
          code: 'UPSTREAM_RATE_LIMIT',
          fallback,
        },
      };
    }

    if (errStatus === 401 || errStatus === 403) {
      const fallback = buildFailClosedResponse(rulesResult, redaction.redactedCount, 'unavailable');
      return {
        status: 503,
        body: {
          error:
            'Configured AI API key was rejected by the provider (401/403). Please verify your key in Settings > Secrets.',
          code: 'AI_AUTH_ERROR',
          fallback,
        },
      };
    }

    const fallback = buildFailClosedResponse(rulesResult, redaction.redactedCount, 'unavailable');
    return {
      status: 503,
      body: {
        error: 'Unable to complete AI analysis safely. Please retry later or call your bank directly.',
        code: 'AI_UNAVAILABLE',
        fallback,
      },
    };
  }
}
