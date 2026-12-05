import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  MAX_IMAGE_BYTES,
  MAX_TEXT_LENGTH,
  normalizeAndValidateText,
  validateImagePayload,
} from '../src/server/validation.ts';
import { redactSensitiveDigits } from '../src/server/redact.ts';
import { defangText, defangUrl } from '../src/server/defang.ts';
import { runDeterministicRules } from '../src/server/rules.ts';
import {
  FAIL_CLOSED_VERDICT,
  validateAndMergeAnalysis,
} from '../src/server/outputValidator.ts';
import {
  createDailyBudget,
  createRateLimiter,
  extractClientIp,
} from '../src/server/rateLimit.ts';
import { createApp } from '../src/server/app.ts';
import healthzHandler from '../api/healthz.ts';
import { createAnalyzeHandler } from '../api/analyze.ts';
import {
  analyzeWithConfiguredProviders,
  resolveProviderOrder,
  validateOpenAiCompatBaseUrl,
} from '../src/server/aiProvider.ts';

function validPngBase64(): string {
  // Minimal valid 1x1 PNG header + bytes
  const header = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
  return header.toString('base64');
}

function validJpegBase64(): string {
  const header = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  return header.toString('base64');
}

function validWebpBase64(): string {
  const header = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');
  return header.toString('base64');
}

async function startTestServer(app: ReturnType<typeof createApp>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind test server');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

test('SR-02: accepts 5000 chars, rejects 5001 chars, strips control chars, normalizes NFKC', () => {
  const exact = 'a'.repeat(MAX_TEXT_LENGTH);
  assert.equal(normalizeAndValidateText(exact).length, MAX_TEXT_LENGTH);

  const tooLong = 'a'.repeat(MAX_TEXT_LENGTH + 1);
  assert.throws(() => normalizeAndValidateText(tooLong), /5,000|5000|too long/i);

  // Control characters stripped (\x00, \x07, \x1b, \x7f), newline/tab preserved
  const withControls = 'Hello\x00\x07\x1b\x7f\nWorld\t!';
  assert.equal(normalizeAndValidateText(withControls), 'Hello\nWorld\t!');

  // NFKC normalization folds fullwidth ASCII/compat forms
  const fullwidth = 'ｈｔｔｐｓ：／／ｅｓｅｗａ．ｃｏｍ';
  assert.equal(normalizeAndValidateText(fullwidth), 'https://esewa.com');
});

test('SR-03: validates PNG/JPEG/WEBP magic bytes and enforces 4 MB decoded binary cap', () => {
  const png = validateImagePayload(validPngBase64(), 'image/png');
  assert.equal(png.mimeType, 'image/png');
  assert.ok(png.buffer.length > 0);

  const jpg = validateImagePayload(validJpegBase64(), 'image/jpeg');
  assert.equal(jpg.mimeType, 'image/jpeg');

  const webp = validateImagePayload(validWebpBase64(), 'image/webp');
  assert.equal(webp.mimeType, 'image/webp');

  // Oversized (> 4 MB)
  const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1, 0x00);
  oversized[0] = 0x89;
  oversized[1] = 0x50;
  oversized[2] = 0x4e;
  oversized[3] = 0x47;
  oversized[4] = 0x0d;
  oversized[5] = 0x0a;
  oversized[6] = 0x1a;
  oversized[7] = 0x0a;
  assert.throws(
    () => validateImagePayload(oversized.toString('base64'), 'image/png'),
    /4\s*MB|size|large/i
  );
});

test('SR-05: deterministic rules engine detects lookalike domains, suspicious TLDs, shorteners, OTPs, urgency', () => {
  const text =
    'URGENT! Your eSewa KYC suspended today. Verify PIN & OTP immediately at https://esewa-kyc-update.xyz or https://bit.ly/3fake';
  const rules = runDeterministicRules(text);
  assert.ok(rules.rulesScore >= 60, `Expected high rulesScore, got ${rules.rulesScore}`);
  assert.equal(rules.forceMinimumSuspicious, true);
  assert.ok(rules.links.length >= 2);
  assert.ok(rules.rulesTriggered.some((r) => /lookalike|brand/i.test(r)));
  assert.ok(rules.rulesTriggered.some((r) => /tld/i.test(r)));
  assert.ok(rules.rulesTriggered.some((r) => /shortener/i.test(r)));
  assert.ok(rules.rulesTriggered.some((r) => /otp|pin/i.test(r)));
  assert.ok(rules.rulesTriggered.some((r) => /urgency/i.test(r)));
});

test('SR-06: AI output schema validation drops unknown fields, clamps scores, fails closed on invalid output', () => {
  const lowRules = runDeterministicRules('Your bank statement for Chaitra is ready.');
  const validWithNoise = {
    scamScore: 145,
    verdict: 'Likely Scam',
    summary: 'Scam attempt',
    summaryNe: 'ठगी प्रयास',
    parentsExplainNe: 'यो ठगी हो।',
    parentsExplainEn: 'This is a scam.',
    tactics: [
      { id: 'urgency', label: 'Urgency', labelNe: 'हतार', severity: 'high', evidence: 'now', injected: 'bad' },
    ],
    actionSteps: [
      { title: 'Ignore', titleNe: 'वास्ता नगर्नुहोस्', detail: 'Do not reply', detailNe: 'जवाफ नदिनुहोस्' },
    ],
    highlightPhrases: [],
    whatsappWarningNe: 'सावधान!',
    extraEvilField: '<script>alert(1)</script>',
  };

  const validated = validateAndMergeAnalysis(validWithNoise, 'test msg', lowRules, 0);
  assert.equal(validated.scamScore, 100);
  assert.equal('extraEvilField' in validated, false);
  assert.equal('injected' in (validated.tactics[0] ?? {}), false);

  // Strips unwanted "आमाबुबा," salutation from Nepali output
  const withSalutation = {
    ...validWithNoise,
    parentsExplainNe: 'आमाबुबा, यो मेसेज पुरै झुटो र ठगी हो।',
  };
  const cleanedSalutation = validateAndMergeAnalysis(withSalutation, 'test msg', lowRules, 0);
  assert.equal(cleanedSalutation.parentsExplainNe, 'यो मेसेज पुरै झुटो र ठगी हो।');
  assert.equal(cleanedSalutation.parentsExplainNe.includes('आमाबुबा'), false);

  // Invalid / malformed AI output MUST fail closed and NEVER return "Looks Safe"
  for (const broken of [null, undefined, 'not-json', {}, { scamScore: 5, verdict: 'Looks Safe' }]) {
    const failed = validateAndMergeAnalysis(broken, 'test msg', lowRules, 0);
    assert.equal(failed.status, 'fail_closed');
    assert.equal(failed.verdict, FAIL_CLOSED_VERDICT);
    assert.notEqual(failed.verdict, 'Looks Safe');
  }
});

test('SR-07: URL defanging neutralizes http/https schemes and dots', () => {
  assert.equal(defangUrl('https://esewa-verify.xyz/login?a=1'), 'hxxps://esewa-verify[.]xyz/login?a=1');
  assert.equal(defangUrl('http://192.168.1.1/test'), 'hxxp://192[.]168[.]1[.]1/test');
  const defanged = defangText('Click https://bit.ly/abc now');
  assert.ok(defanged.includes('hxxps://bit[.]ly/abc'));
  assert.equal(defanged.includes('https://'), false);
});

test('SR-08: rate limiter enforces 10 req/min per IP and extracts rightmost trusted X-Forwarded-For hop', () => {
  const limiter = createRateLimiter(10, 60_000);
  for (let i = 0; i < 10; i++) {
    assert.equal(limiter.check('203.0.113.5').allowed, true);
  }
  const blocked = limiter.check('203.0.113.5');
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);

  // Spoofed leftmost XFF must be ignored; rightmost hop (Cloud Run client IP) is used
  const ip = extractClientIp({
    headers: { 'x-forwarded-for': '1.2.3.4, 198.51.100.42' },
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' } as never,
  });
  assert.equal(ip, '198.51.100.42');
});

test('SR-09: daily global budget cap fails closed when exhausted', () => {
  const budget = createDailyBudget(2);
  assert.equal(budget.consume().allowed, true);
  assert.equal(budget.consume().allowed, true);
  const third = budget.consume();
  assert.equal(third.allowed, false);
  assert.equal(budget.remaining(), 0);
});

test('SR-11: digit redaction masks 6+ digit OTP/PIN/account numbers', () => {
  const res = redactSensitiveDigits('Your eSewa OTP is 482910 and account 01234567890123');
  assert.equal(res.redactedCount, 2);
  assert.equal(res.redactedText.includes('482910'), false);
  assert.equal(res.redactedText.includes('01234567890123'), false);
  assert.ok(res.redactedText.includes('[REDACTED_NUMBER]'));
});

test('SR-10, SR-13, SR-14, SR-16: HTTP endpoint enforces security headers, POST-only, Content-Type, /healthz, and generic errors', async () => {
  const app = createApp({
    rateLimiter: createRateLimiter(10, 60_000),
    dailyBudget: createDailyBudget(100),
    analyzerFn: async () => {
      throw new Error('SECRET_INTERNAL_STACK_TRACE_GEMINI_KEY_LEAK');
    },
  });
  const srv = await startTestServer(app);
  try {
    const health = await fetch(`${srv.baseUrl}/healthz`);
    assert.equal(health.status, 200);
    assert.ok(health.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.ok(health.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"));
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(health.headers.get('cross-origin-opener-policy'), 'same-origin');

    const getAnalyze = await fetch(`${srv.baseUrl}/api/analyze`, { method: 'GET' });
    assert.equal(getAnalyze.status, 405);

    const wrongType = await fetch(`${srv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'hello',
    });
    assert.equal(wrongType.status, 415);

    // When AI fails internally, must fail closed or return generic error without leaking stack/key
    const failedAi = await fetch(`${srv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Hello friend', language: 'en' }),
    });
    const bodyText = await failedAi.text();
    assert.equal(bodyText.includes('SECRET_INTERNAL_STACK_TRACE'), false);
    assert.equal(bodyText.includes('at '), false);
  } finally {
    await srv.close();
  }
});

test('Upstream 429 RESOURCE_EXHAUSTED returns 429 with fail-closed fallback and no stack trace', async () => {
  const app = createApp({
    rateLimiter: createRateLimiter(10, 60_000),
    dailyBudget: createDailyBudget(100),
    analyzerFn: async () => {
      const err = new Error('Quota exceeded') as Error & { status?: number };
      err.status = 429;
      throw err;
    },
  });
  const srv = await startTestServer(app);
  try {
    const res = await fetch(`${srv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Verify eSewa at https://esewa-kyc.xyz', language: 'en' }),
    });
    assert.equal(res.status, 429);
    const json = (await res.json()) as { code: string; fallback: { verdict: string } };
    assert.equal(json.code, 'UPSTREAM_RATE_LIMIT');
    assert.equal(json.fallback.verdict, FAIL_CLOSED_VERDICT);
  } finally {
    await srv.close();
  }
});

test('Vercel serverless /api/healthz.ts & /api/analyze.ts preserve headers, limits, and fail-closed behavior', async () => {
  const healthServer = http.createServer(healthzHandler);
  await new Promise<void>((resolve) => healthServer.listen(0, '127.0.0.1', resolve));
  const healthAddr = healthServer.address();
  if (!healthAddr || typeof healthAddr === 'string') throw new Error('No addr');

  const analyzeHandler = createAnalyzeHandler({
    rateLimiter: createRateLimiter(10, 60_000),
    dailyBudget: createDailyBudget(10),
    analyzerFn: async () => {
      throw new Error('INTERNAL_GEMINI_SECRET_FAILURE');
    },
  });
  const analyzeServer = http.createServer(analyzeHandler);
  await new Promise<void>((resolve) => analyzeServer.listen(0, '127.0.0.1', resolve));
  const analyzeAddr = analyzeServer.address();
  if (!analyzeAddr || typeof analyzeAddr === 'string') throw new Error('No addr');

  try {
    const hRes = await fetch(`http://127.0.0.1:${healthAddr.port}/api/healthz`);
    assert.equal(hRes.status, 200);
    assert.ok(hRes.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.ok(hRes.headers.get('strict-transport-security')?.includes('max-age=63072000'));
    assert.equal(hRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(hRes.headers.get('referrer-policy'), 'no-referrer');
    assert.ok(hRes.headers.get('permissions-policy')?.includes('microphone=(self)'));
    assert.equal(hRes.headers.get('cross-origin-opener-policy'), 'same-origin');

    const hPost = await fetch(`http://127.0.0.1:${healthAddr.port}/api/healthz`, { method: 'POST' });
    assert.equal(hPost.status, 405);

    const aGet = await fetch(`http://127.0.0.1:${analyzeAddr.port}/api/analyze`, { method: 'GET' });
    assert.equal(aGet.status, 405);

    const aWrongType = await fetch(`http://127.0.0.1:${analyzeAddr.port}/api/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'hello',
    });
    assert.equal(aWrongType.status, 415);

    const aMalformed = await fetch(`http://127.0.0.1:${analyzeAddr.port}/api/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not-json',
    });
    assert.equal(aMalformed.status, 400);

    const aFailClosed = await fetch(`http://127.0.0.1:${analyzeAddr.port}/api/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Verify eSewa KYC at https://esewa-kyc.xyz', language: 'en' }),
    });
    assert.equal(aFailClosed.status, 503);
    const bodyText = await aFailClosed.text();
    assert.equal(bodyText.includes('INTERNAL_GEMINI_SECRET_FAILURE'), false);
    assert.equal(bodyText.includes('at '), false);
    const parsed = JSON.parse(bodyText) as { code: string; fallback: { verdict: string } };
    assert.equal(parsed.code, 'AI_UNAVAILABLE');
    assert.equal(parsed.fallback.verdict, FAIL_CLOSED_VERDICT);
  } finally {
    await Promise.all([
      new Promise<void>((resolve, reject) => healthServer.close((e) => (e ? reject(e) : resolve()))),
      new Promise<void>((resolve, reject) => analyzeServer.close((e) => (e ? reject(e) : resolve()))),
    ]);
  }
});

test('Multi-provider AI routing supports NVIDIA_API_KEY / OpenAI-compatible keys and blocks SSRF base URLs', async () => {
  assert.deepEqual(
    resolveProviderOrder({ NVIDIA_API_KEY: '"nvapi-test-key"' } as NodeJS.ProcessEnv),
    ['nvidia']
  );
  assert.deepEqual(
    resolveProviderOrder({
      GEMINI_API_KEY: 'AIzaTestGeminiKey12345678901234567890123',
      NVIDIA_API_KEY: 'nvapi-test-key',
    } as NodeJS.ProcessEnv),
    ['nvidia', 'gemini']
  );
  assert.deepEqual(
    resolveProviderOrder({
      GEMINI_API_KEY: 'nvapi-pasted-into-gemini-slot',
    } as NodeJS.ProcessEnv),
    ['nvidia']
  );
  assert.deepEqual(
    resolveProviderOrder({
      GEMINI_API_KEY: 'MY_GEMINI_API_KEY',
      NVIDIA_API_KEY: 'nvapi-test-key',
      OPENAI_API_KEY: 'sk-test-key',
      AI_PROVIDER: 'openai',
    } as NodeJS.ProcessEnv),
    ['openai', 'nvidia']
  );

  // SSRF protection on custom OpenAI-compatible base URLs
  assert.throws(() => validateOpenAiCompatBaseUrl('http://api.openai.com/v1'), /HTTPS/i);
  assert.throws(() => validateOpenAiCompatBaseUrl('https://169.254.169.254/latest'), /not permitted/i);
  assert.throws(() => validateOpenAiCompatBaseUrl('https://127.0.0.1:8080/v1'), /not permitted/i);
  assert.equal(validateOpenAiCompatBaseUrl('https://api.groq.com/openai/v1/'), 'https://api.groq.com/openai/v1');

  let calledUrl = '';
  let calledAuth = '';
  let callCount = 0;
  const result = await analyzeWithConfiguredProviders({
    redactedText: 'Verify eSewa KYC',
    language: 'en',
    env: { NVIDIA_API_KEY: 'nvapi-test-only' } as NodeJS.ProcessEnv,
    fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
      callCount += 1;
      calledUrl = String(url);
      calledAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
      if (callCount === 1) {
        return new Response(JSON.stringify({ error: 'response_format unsupported' }), { status: 400 });
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  scamScore: 88,
                  verdict: 'Likely Scam',
                  summary: 'Fake KYC prompt.',
                  summaryNe: 'नक्कली सन्देश।',
                  parentsExplainNe: 'यो ठगी हो।',
                  parentsExplainEn: 'This is a scam.',
                  tactics: [],
                  actionSteps: [],
                  highlightPhrases: [],
                  whatsappWarningNe: 'सावधान!',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as typeof fetch,
  });

  assert.equal(callCount, 2);
  assert.equal(calledUrl, 'https://integrate.api.nvidia.com/v1/chat/completions');
  assert.equal(calledAuth, 'Bearer nvapi-test-only');
  assert.equal((result as { scamScore: number }).scamScore, 88);
});

