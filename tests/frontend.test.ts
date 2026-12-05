import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ResultsPanel } from '../src/components/ResultsPanel.tsx';
import { buildSafeTextSegments, sanitizeCanvasText } from '../src/utils/safeRender.ts';
import {
  clearAllClientData,
  loadHistoryEntries,
  saveHistoryEntry,
  type StorageLike,
} from '../src/utils/historyStore.ts';
import type { AnalyzeResponse } from '../src/shared/types.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test('Frontend XSS: <script> and <img onerror> payloads render as escaped plain text, never active HTML', () => {
  const xssPayload = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
  const segments = buildSafeTextSegments(xssPayload, [
    { start: 0, end: 30, reason: 'Suspicious payload', reasonNe: 'शंकास्पद', severity: 'high' },
  ]);

  const element = React.createElement(
    'div',
    null,
    segments.map((seg, idx) =>
      React.createElement(seg.highlighted ? 'mark' : 'span', { key: idx }, seg.text)
    )
  );
  const html = renderToStaticMarkup(element);
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('<img'), false);
  assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
});

test('Frontend XSS (ResultsPanel): renders malicious <script> payload as plain escaped text with zero clickable links', () => {
  const hostileText = '<script>alert(1)</script> visit https://evil-phish.xyz';
  const mockResult: AnalyzeResponse = {
    status: 'ok',
    scamScore: 95,
    verdict: 'Likely Scam',
    verdictNe: 'ठगी हुने उच्च सम्भावना',
    summary: '<script>alert("summary")</script> High risk scam',
    summaryNe: 'उच्च जोखिम',
    parentsExplainNe: 'यो ठगी हो <script>bad()</script>',
    parentsExplainEn: 'This is a scam <img src=x onerror=alert(1)>',
    tactics: [
      {
        id: 'xss',
        label: '<script>tactic</script>',
        labelNe: 'ठगी',
        severity: 'high',
        evidence: '<svg onload=alert(1)>',
      },
    ],
    links: [
      {
        defangedUrl: 'hxxps://evil-phish[.]xyz',
        hostname: 'evil-phish.xyz',
        riskLevel: 'high',
        reasons: ['High risk TLD'],
        reasonsNe: ['जोखिमपूर्ण डोमेन'],
      },
    ],
    highlights: [{ start: 0, end: 25, reason: 'Script tag', reasonNe: 'स्क्रिप्ट', severity: 'high' }],
    actionSteps: [
      {
        title: 'Do not click',
        titleNe: 'नथिच्नुहोस्',
        detail: 'Ignore',
        detailNe: 'वास्ता नगर्नुहोस्',
      },
    ],
    whatsappWarningNe: 'सावधान <script>x</script>',
    rulesTriggered: ['XSS test'],
    redactedDigitCount: 0,
  };

  const rendered = renderToStaticMarkup(
    React.createElement(ResultsPanel, {
      result: mockResult,
      analyzedText: hostileText,
      language: 'en',
      onOpenEmergency: () => {},
    })
  );

  assert.equal(rendered.includes('<script>'), false);
  assert.equal(rendered.includes('<svg onload'), false);
  assert.equal(rendered.includes('<img'), false);
  assert.equal(rendered.includes('<a '), false);
  assert.ok(rendered.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(rendered.includes('hxxps://evil-phish[.]xyz'));
});

test('SR-12: opt-in history stores ONLY verdict, scamScore, timestamp, id — never message text or images', () => {
  const storage = createMemoryStorage();
  const secretMessage = 'My OTP is 998877';

  const optOut = saveHistoryEntry(storage, false, { verdict: 'Likely Scam', scamScore: 92 });
  assert.equal(optOut.length, 0);
  assert.equal(loadHistoryEntries(storage).length, 0);

  const saved = saveHistoryEntry(storage, true, { verdict: 'Likely Scam', scamScore: 92 });
  assert.equal(saved.length, 1);
  const serialized = JSON.stringify(loadHistoryEntries(storage));
  assert.equal(serialized.includes(secretMessage), false);
  assert.deepEqual(Object.keys(saved[0]).sort(), ['id', 'scamScore', 'timestamp', 'verdict']);

  clearAllClientData(storage);
  assert.equal(loadHistoryEntries(storage).length, 0);
});

test('SR-07: canvas text sanitizer strips control characters and clamps length', () => {
  const dirty = 'Warning\x00\x07\nLine2 ' + 'x'.repeat(500);
  const cleaned = sanitizeCanvasText(dirty, 100);
  assert.equal(cleaned.includes('\x00'), false);
  assert.equal(cleaned.includes('\x07'), false);
  assert.ok(cleaned.length <= 100);
});
