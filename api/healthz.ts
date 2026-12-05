import type { IncomingMessage, ServerResponse } from 'node:http';
import { applySecurityHeadersToResponse } from '../src/server/headers.ts';

/**
 * Vercel Serverless Function for GET /api/healthz (and /healthz rewrite).
 */
export default function handler(req: IncomingMessage, res: ServerResponse): void {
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
