import {
  createDefaultAnalyzeDeps,
  processAnalyzeRequest,
} from '../src/server/analyzeHandler.ts';
import { applySecurityHeadersToResponse } from '../src/server/headers.ts';
import { extractClientIp } from '../src/server/rateLimit.ts';

const MAX_JSON_BYTES = 6 * 1024 * 1024;
const defaultDeps = createDefaultAnalyzeDeps();

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 * @param {Record<string, string>=} extraHeaders
 */
function sendJson(res, status, body, extraHeaders) {
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      res.setHeader(key, value);
    }
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

class JsonRequestError extends Error {
  /**
   * @param {number} status
   * @param {string} code
   * @param {string} message
   */
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @returns {Promise<unknown>}
 */
async function readJsonBody(req) {
  const contentLengthHeader = req.headers['content-length'];
  if (typeof contentLengthHeader === 'string') {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BYTES) {
      throw new JsonRequestError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds 6 MB limit.');
    }
  }

  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_JSON_BYTES) {
        throw new JsonRequestError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds 6 MB limit.');
      }
      try {
        return JSON.parse(req.body);
      } catch {
        throw new JsonRequestError(400, 'MALFORMED_JSON', 'Malformed JSON payload.');
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > MAX_JSON_BYTES) {
        throw new JsonRequestError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds 6 MB limit.');
      }
      try {
        return JSON.parse(req.body.toString('utf8'));
      } catch {
        throw new JsonRequestError(400, 'MALFORMED_JSON', 'Malformed JSON payload.');
      }
    }
    if (typeof req.body === 'object' && req.body !== null) {
      const approxBytes = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
      if (approxBytes > MAX_JSON_BYTES) {
        throw new JsonRequestError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds 6 MB limit.');
      }
    }
    return req.body;
  }

  /** @type {Buffer[]} */
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_JSON_BYTES) {
      throw new JsonRequestError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds 6 MB limit.');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(raw);
  } catch {
    throw new JsonRequestError(400, 'MALFORMED_JSON', 'Malformed JSON payload.');
  }
}

/**
 * Creates a Vercel-compatible request handler reusing the shared security & AI modules.
 * @param {Partial<import('../src/server/analyzeHandler.ts').AnalyzeHandlerDeps>=} customDeps
 */
export function createAnalyzeHandler(customDeps = {}) {
  const deps = {
    rateLimiter: customDeps.rateLimiter ?? defaultDeps.rateLimiter,
    dailyBudget: customDeps.dailyBudget ?? defaultDeps.dailyBudget,
    analyzerFn: customDeps.analyzerFn ?? defaultDeps.analyzerFn,
  };

  /**
   * @param {import('node:http').IncomingMessage & { body?: unknown; ip?: string }} req
   * @param {import('node:http').ServerResponse} res
   */
  return async function handler(req, res) {
    const start = Date.now();
    applySecurityHeadersToResponse(res, false);

    res.on('finish', () => {
      const entry = {
        timestamp: new Date().toISOString(),
        status: res.statusCode,
        latencyMs: Date.now() - start,
      };
      process.stdout.write(`${JSON.stringify(entry)}\n`);
    });

    if (req.method !== 'POST') {
      sendJson(
        res,
        405,
        { error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' },
        { Allow: 'POST' }
      );
      return;
    }

    const contentType = String(req.headers['content-type'] ?? '');
    if (!/^application\/json\b/i.test(contentType)) {
      sendJson(res, 415, {
        error: 'Content-Type must be application/json.',
        code: 'UNSUPPORTED_MEDIA_TYPE',
      });
      return;
    }

    let parsedBody;
    try {
      parsedBody = await readJsonBody(req);
    } catch (err) {
      if (err instanceof JsonRequestError) {
        sendJson(res, err.status, { error: err.message, code: err.code });
        return;
      }
      sendJson(res, 400, { error: 'Malformed JSON payload.', code: 'MALFORMED_JSON' });
      return;
    }

    try {
      const clientIp = extractClientIp(req);
      const result = await processAnalyzeRequest({
        clientIp,
        body: parsedBody,
        deps,
      });
      sendJson(res, result.status, result.body, result.headers);
    } catch {
      sendJson(res, 500, { error: 'Internal server error.', code: 'INTERNAL_ERROR' });
    }
  };
}

export default createAnalyzeHandler();
