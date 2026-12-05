import type { NextFunction, Request, Response } from 'express';

const PROD_CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const DEV_PREVIEW_CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob:",
  "connect-src 'self' ws: wss:",
  "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.run.app",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export const PROD_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['Content-Security-Policy', PROD_CSP_HEADER],
  ['Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload'],
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'no-referrer'],
  ['Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)'],
  ['Cross-Origin-Opener-Policy', 'same-origin'],
  ['Cross-Origin-Resource-Policy', 'same-origin'],
  ['X-Frame-Options', 'DENY'],
];

export function applySecurityHeadersToResponse(
  res: { setHeader(name: string, value: string): unknown },
  devPreview = false
): void {
  if (!devPreview) {
    for (const [name, value] of PROD_SECURITY_HEADERS) {
      res.setHeader(name, value);
    }
    return;
  }

  res.setHeader('Content-Security-Policy', DEV_PREVIEW_CSP_HEADER);
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
}

export function createSecurityHeadersMiddleware(devPreview = false) {
  return function applySecurityHeaders(_req: Request, res: Response, next: NextFunction): void {
    applySecurityHeadersToResponse(res, devPreview);
    next();
  };
}

export const applySecurityHeaders = createSecurityHeadersMiddleware(false);
