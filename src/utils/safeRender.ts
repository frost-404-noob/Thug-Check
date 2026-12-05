import type { HighlightSpan } from '../shared/types.ts';

export interface TextSegment {
  text: string;
  highlighted: boolean;
  reason?: string;
  reasonNe?: string;
  severity?: 'high' | 'medium';
}

export function buildSafeTextSegments(
  text: string,
  highlights: HighlightSpan[]
): TextSegment[] {
  if (!text) return [];
  if (!highlights || highlights.length === 0) {
    return [{ text, highlighted: false }];
  }

  const valid = highlights
    .filter((h) => h.start >= 0 && h.end <= text.length && h.start < h.end)
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const h of valid) {
    if (h.start < cursor) continue;
    if (h.start > cursor) {
      segments.push({ text: text.slice(cursor, h.start), highlighted: false });
    }
    segments.push({
      text: text.slice(h.start, h.end),
      highlighted: true,
      reason: h.reason,
      reasonNe: h.reasonNe,
      severity: h.severity,
    });
    cursor = h.end;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), highlighted: false });
  }

  return segments;
}

const CONTROL_STRIP = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]/g;

export function sanitizeCanvasText(input: string, maxLen = 400): string {
  return input
    .normalize('NFKC')
    .replace(CONTROL_STRIP, '')
    .replace(/\r?\n/g, ' ')
    .trim()
    .slice(0, maxLen);
}
