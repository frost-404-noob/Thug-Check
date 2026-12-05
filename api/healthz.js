import { applySecurityHeadersToResponse } from '../src/server/headers.ts';

/**
 * Vercel Serverless Function for GET /api/healthz (and /healthz rewrite).
 * @param {import('node:http').IncomingMessage & { method?: string }} req
 * @param {import('node:http').ServerResponse} res
 */
export default function handler(req, res) {
  applySecurityHeadersToResponse(res, false);
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' }));
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(JSON.stringify({ status: 'ok' }));
}
