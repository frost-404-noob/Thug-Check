import type { Language } from '../shared/types.ts';
import { analyzeWithGemini, buildPromptPayload } from './gemini.ts';

const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const DEFAULT_NVIDIA_TEXT_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const NVIDIA_TEXT_FALLBACK_MODELS = [
  'moonshotai/kimi-k3.1-pro',
  'minimaxai/minimax-m3.1-flash',
];
const DEFAULT_NVIDIA_VISION_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

const PLACEHOLDER_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'MY_NVIDIA_API_KEY',
  'MY_OPENAI_API_KEY',
  'MY_AI_API_KEY',
]);

const OPENAI_COMPAT_JSON_CONTRACT = [
  'Output MUST be a single valid JSON object with exact keys:',
  '{',
  '  "scamScore": integer 0..100,',
  '  "verdict": "Likely Scam" | "Suspicious" | "Looks Safe",',
  '  "summary": "2 concise English sentences",',
  '  "summaryNe": "2 concise Nepali (Devanagari) sentences",',
  '  "parentsExplainNe": "simple Nepali explanation without the word आमाबुबा",',
  '  "parentsExplainEn": "simple plain-English explanation",',
  '  "tactics": [{"id": string, "label": string, "labelNe": string, "severity": "high"|"medium"|"low", "evidence": string}],',
  '  "actionSteps": [{"title": string, "titleNe": string, "detail": string, "detailNe": string}],',
  '  "highlightPhrases": [{"phrase": "exact substring from message", "reason": string, "reasonNe": string, "severity": "high"|"medium"}],',
  '  "whatsappWarningNe": "concise Nepali warning"',
  '}',
  'Return JSON only with no extra text.',
].join('\n');

function cleanSecret(val: string | undefined): string {
  if (!val) return '';
  return val.trim().replace(/^["']|["']$/g, '');
}

function isConfiguredKey(val: string | undefined): val is string {
  const cleaned = cleanSecret(val);
  return cleaned.length > 0 && !PLACEHOLDER_KEYS.has(cleaned);
}

function getNvidiaApiKey(env: NodeJS.ProcessEnv): string {
  const direct = cleanSecret(env.NVIDIA_API_KEY ?? env.NVIDIA_NIM_API_KEY ?? env.NVAPI_KEY);
  if (isConfiguredKey(direct)) return direct;
  const geminiVal = cleanSecret(env.GEMINI_API_KEY);
  if (geminiVal.startsWith('nvapi-')) return geminiVal;
  return '';
}

function getGeminiApiKey(env: NodeJS.ProcessEnv): string {
  const val = cleanSecret(env.GEMINI_API_KEY);
  if (!isConfiguredKey(val)) return '';
  if (val.startsWith('nvapi-') || val.startsWith('sk-')) return '';
  return val;
}

function getOpenAiCompatKey(env: NodeJS.ProcessEnv): string {
  const direct = cleanSecret(env.OPENAI_API_KEY ?? env.AI_API_KEY);
  if (isConfiguredKey(direct)) return direct;
  const geminiVal = cleanSecret(env.GEMINI_API_KEY);
  if (geminiVal.startsWith('sk-')) return geminiVal;
  return '';
}

function isDisallowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // Block raw IPv4 loopback, private, link-local (cloud metadata 169.254.169.254), and unspecified addresses
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const [, a, b] = ipv4.map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }

  if (host === '::1' || host === '::' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }

  return false;
}

export function validateOpenAiCompatBaseUrl(rawUrl: string | undefined): string {
  const candidate = (rawUrl ?? '').trim() || DEFAULT_OPENAI_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid AI base URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('AI base URL must use HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('AI base URL must not contain embedded credentials.');
  }
  if (isDisallowedHost(parsed.hostname)) {
    throw new Error('AI base URL host is not permitted.');
  }

  return candidate.replace(/\/+$/, '');
}

function extractJsonFromModelText(raw: string): unknown {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(withoutThink);
  const candidate = fenced ? fenced[1].trim() : withoutThink;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function isNonEmptyParsedJson(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val) && Object.keys(val).length > 0;
}

export async function analyzeWithOpenAiCompatible(params: {
  endpointUrl: string;
  apiKey: string;
  model: string;
  redactedText: string;
  imageBuffer?: Buffer;
  imageMimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  language: Language;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<unknown> {
  const { systemInstruction, userPrompt } = buildPromptPayload(params.redactedText, params.language);
  const fetchFn = params.fetchImpl ?? fetch;

  const userContent: string | Array<{ type: string; text?: string; image_url?: { url: string } }> =
    params.imageBuffer && params.imageMimeType
      ? [
          {
            type: 'image_url',
            image_url: {
              url: `data:${params.imageMimeType};base64,${params.imageBuffer.toString('base64')}`,
            },
          },
          { type: 'text', text: userPrompt },
        ]
      : userPrompt;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 20_000);

  try {
    const fullSystem = `${systemInstruction}\n\n${OPENAI_COMPAT_JSON_CONTRACT}`;
    const buildBody = (includeResponseFormat: boolean, mergeSystemIntoUser: boolean) => {
      const messages = mergeSystemIntoUser
        ? [
            {
              role: 'user',
              content:
                typeof userContent === 'string'
                  ? `${fullSystem}\n\n${userContent}`
                  : [{ type: 'text', text: fullSystem }, ...userContent],
            },
          ]
        : [
            { role: 'system', content: fullSystem },
            { role: 'user', content: userContent },
          ];

      const isNemotron = params.model.startsWith('nvidia/nemotron');
      return JSON.stringify({
        model: params.model,
        temperature: 0.1,
        max_tokens: 4096,
        ...(includeResponseFormat ? { response_format: { type: 'json_object' } } : {}),
        ...(includeResponseFormat && isNemotron
          ? { chat_template_kwargs: { enable_thinking: false } }
          : {}),
        messages,
      });
    };

    const parseCompletionResponse = async (res: Response): Promise<unknown> => {
      const payload = (await res.json()) as {
        choices?: Array<{ finish_reason?: string; message?: Record<string, unknown> }>;
      };
      const choice = payload.choices?.[0];
      const msg = choice?.message;
      const rawContent =
        typeof msg?.content === 'string' && msg.content.trim().length > 0
          ? msg.content
          : typeof msg?.reasoning_content === 'string'
            ? msg.reasoning_content
            : '';
      if (rawContent.trim().length === 0) {
        return null;
      }
      return extractJsonFromModelText(rawContent);
    };

    let response = await fetchFn(params.endpointUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: buildBody(true, false),
      signal: controller.signal,
    });

    if (response.ok) {
      const parsed = await parseCompletionResponse(response);
      if (isNonEmptyParsedJson(parsed)) {
        return parsed;
      }
      // Some NIM models return {} or null when response_format: { type: 'json_object' } is passed; retry without it
      response = await fetchFn(params.endpointUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: buildBody(false, true),
        signal: controller.signal,
      });
    } else if (response.status === 400 || response.status === 422) {
      // Some NIM / OpenAI-compatible models reject response_format or role:system with 400/422; retry with merged user prompt
      response = await fetchFn(params.endpointUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: buildBody(false, true),
        signal: controller.signal,
      });
    }

    if (!response.ok) {
      const err = new Error('Upstream AI provider request failed.') as Error & { status?: number };
      err.status = response.status;
      throw err;
    }

    return await parseCompletionResponse(response);
  } finally {
    clearTimeout(timer);
  }
}

export type ProviderId = 'gemini' | 'nvidia' | 'openai';

export function hasAnyConfiguredAiProvider(env: NodeJS.ProcessEnv = process.env): boolean {
  return resolveProviderOrder(env).length > 0;
}

export function resolveProviderOrder(env: NodeJS.ProcessEnv = process.env): ProviderId[] {
  const configured: ProviderId[] = [];
  // Prefer explicitly added third-party keys (NVIDIA / OpenAI-compatible) before platform-default Gemini
  if (getNvidiaApiKey(env)) configured.push('nvidia');
  if (getOpenAiCompatKey(env)) configured.push('openai');
  if (getGeminiApiKey(env)) configured.push('gemini');

  const preferred = (env.AI_PROVIDER ?? '').trim().toLowerCase() as ProviderId | '';
  if (preferred && configured.includes(preferred)) {
    return [preferred, ...configured.filter((p) => p !== preferred)];
  }
  return configured;
}

export interface ProviderFailureSummary {
  provider: ProviderId;
  status?: number;
}

export async function analyzeWithConfiguredProviders(params: {
  redactedText: string;
  imageBuffer?: Buffer;
  imageMimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  language: Language;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<unknown> {
  const env = params.env ?? process.env;
  const order = resolveProviderOrder(env);
  if (order.length === 0) {
    throw new Error('No AI API key is configured on the server.');
  }

  let primaryError: unknown;
  const failures: ProviderFailureSummary[] = [];

  for (const provider of order) {
    try {
      if (provider === 'gemini') {
        return await analyzeWithGemini({
          redactedText: params.redactedText,
          imageBuffer: params.imageBuffer,
          imageMimeType: params.imageMimeType,
          language: params.language,
        });
      }

      if (provider === 'nvidia') {
        const apiKey = getNvidiaApiKey(env);
        const hasImage = Boolean(params.imageBuffer && params.imageMimeType);
        const configuredModel = hasImage
          ? (env.NVIDIA_VISION_MODEL ?? '').trim()
          : (env.NVIDIA_MODEL ?? '').trim();
        const candidateModels = configuredModel
          ? [configuredModel]
          : hasImage
            ? [DEFAULT_NVIDIA_VISION_MODEL]
            : [DEFAULT_NVIDIA_TEXT_MODEL, ...NVIDIA_TEXT_FALLBACK_MODELS];

        let lastNvidiaErr: unknown;
        for (let i = 0; i < candidateModels.length; i += 1) {
          const model = candidateModels[i];
          const isLastCandidate = i === candidateModels.length - 1;
          try {
            const parsed = await analyzeWithOpenAiCompatible({
              endpointUrl: NVIDIA_CHAT_URL,
              apiKey,
              model,
              redactedText: params.redactedText,
              imageBuffer: params.imageBuffer,
              imageMimeType: params.imageMimeType,
              language: params.language,
              timeoutMs: i === 0 ? (isLastCandidate ? 20_000 : 16_000) : 10_000,
              fetchImpl: params.fetchImpl,
            });
            if (isNonEmptyParsedJson(parsed) || isLastCandidate) {
              return parsed;
            }
          } catch (nvidiaErr) {
            const st = (nvidiaErr as { status?: number })?.status;
            // Auth or rate-limit errors apply to the API key as a whole; don't waste budget retrying other models
            if (st === 401 || st === 403 || st === 429) {
              throw nvidiaErr;
            }
            lastNvidiaErr = nvidiaErr;
          }
        }
        throw lastNvidiaErr ?? new Error('NVIDIA NIM models did not return a valid response.');
      }

      const openaiKey = getOpenAiCompatKey(env);
      const baseUrl = validateOpenAiCompatBaseUrl(env.OPENAI_BASE_URL ?? env.AI_BASE_URL);
      const endpointUrl = baseUrl.endsWith('/chat/completions')
        ? baseUrl
        : `${baseUrl}/chat/completions`;
      const model = (env.OPENAI_MODEL ?? env.AI_MODEL ?? '').trim() || DEFAULT_OPENAI_MODEL;

      return await analyzeWithOpenAiCompatible({
        endpointUrl,
        apiKey: openaiKey,
        model,
        redactedText: params.redactedText,
        imageBuffer: params.imageBuffer,
        imageMimeType: params.imageMimeType,
        language: params.language,
        fetchImpl: params.fetchImpl,
      });
    } catch (err) {
      const status = (err as { status?: number })?.status;
      failures.push({ provider, status });
      process.stdout.write(
        `${JSON.stringify({ timestamp: new Date().toISOString(), event: 'provider_failed', provider, status: status ?? 'error' })}\n`
      );
      if (primaryError === undefined) {
        primaryError = err;
      }
    }
  }

  const finalError = (primaryError instanceof Error ? primaryError : new Error('All AI providers failed.')) as Error & {
    status?: number;
    providerFailures?: ProviderFailureSummary[];
  };
  finalError.providerFailures = failures;
  throw finalError;
}
