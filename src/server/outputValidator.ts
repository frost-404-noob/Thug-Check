import type {
  ActionStep,
  AnalyzeResponse,
  HighlightSpan,
  TacticItem,
  Verdict,
} from '../shared/types.ts';
import { defangText } from './defang.ts';
import type { RulesEngineResult } from './rules.ts';

export const FAIL_CLOSED_VERDICT = 'Could not analyze safely' as const;

const ALLOWED_AI_VERDICTS = new Set<Verdict>(['Likely Scam', 'Suspicious', 'Looks Safe']);

const VERDICT_NE_MAP: Record<Verdict, string> = {
  'Likely Scam': 'ठगी हुने उच्च सम्भावना',
  Suspicious: 'शंकास्पद सन्देश',
  'Looks Safe': 'सुरक्षित देखिन्छ',
  'Could not analyze safely': 'सुरक्षित रूपमा विश्लेषण गर्न सकिएन',
};

const DEFAULT_EMERGENCY_ACTIONS: ActionStep[] = [
  {
    title: 'Do not click links or share OTP/PIN',
    titleNe: 'कुनै लिंक नखोल्नुहोस् र OTP/PIN नदिनुहोस्',
    detail: 'Never share your OTP, MPIN, password, or bank card details with anyone over SMS, call, or chat.',
    detailNe: 'SMS, फोन वा च्याटमा कसैलाई पनि OTP, MPIN, पासवर्ड वा बैंक विवरण नदिनुहोस्।',
  },
  {
    title: 'Verify directly with official helpline',
    titleNe: 'आधिकारिक हेल्पलाइनमा सिधै फोन गरी यकिन गर्नुहोस्',
    detail: 'Open your bank/wallet app directly or dial the official customer care number printed on your card.',
    detailNe: 'आफ्नो बैंक वा वालेटको आधिकारिक एप वा कार्डमा लेखिएको नम्बरमा सिधै सम्पर्क गर्नुहोस्।',
  },
  {
    title: 'Report if money or OTP was shared',
    titleNe: 'पैसा वा OTP दिइसक्नुभएको भए तुरुन्त रिपोर्ट गर्नुहोस्',
    detail: 'Immediately freeze your account, change passwords, and report to Nepal Police Cyber Bureau (cyberbureau@nepalpolice.gov.np).',
    detailNe: 'तुरुन्त पासवर्ड बदल्नुहोस्, खाता रोक्का गर्नुहोस् र नेपाल प्रहरी साइबर ब्यूरोमा उजुरी दिनुहोस्।',
  },
];

export function buildFailClosedResponse(
  rulesResult: RulesEngineResult,
  redactedDigitCount: number,
  reason: 'invalid_output' | 'quota' | 'unavailable' = 'invalid_output'
): AnalyzeResponse {
  const safeScore = Math.max(rulesResult.rulesScore, 50);
  const summary =
    reason === 'quota'
      ? 'AI quota limit was reached temporarily, so only offline rule checks ran and this check failed closed. Handle this message cautiously and verify directly via your bank or wallet’s official app or phone number.'
      : reason === 'unavailable'
        ? 'AI analysis could not run right now, so only offline rule checks ran and this check failed closed. Handle this message cautiously and verify directly via your bank or wallet’s official app or phone number.'
        : 'Automated AI analysis returned an unverified format, so this check failed closed. Handle this message cautiously and verify directly via your bank or wallet’s official app or phone number.';

  return {
    status: 'fail_closed',
    scamScore: safeScore,
    verdict: FAIL_CLOSED_VERDICT,
    verdictNe: VERDICT_NE_MAP[FAIL_CLOSED_VERDICT],
    summary,
    summaryNe:
      'एआई विश्लेषणको नतिजा पूर्ण रूपमा प्रमाणित गर्न नसकिएकोले सुरक्षाका लागि यसलाई सुरक्षित मानिएको छैन। कृपया आफ्नो बैंक वा वालेटको आधिकारिक नम्बरमा सिधै सम्पर्क गरी यकिन गर्नुहोस्।',
    parentsExplainNe:
      'यो सन्देश सुरक्षित छ कि छैन भनेर प्रणालीले पक्का गर्न सकेन। त्यसैले यसमा विश्वास नगर्नुहोस्, कुनै लिंक नथिच्नुहोस् र शंका लागेमा बैंक वा नजिकको मान्छेसँग सोध्नुहोस्।',
    parentsExplainEn:
      'Our system could not safely confirm this message. Please do not click any links or send money—ask a family member or call your bank directly.',
    tactics: rulesResult.tactics,
    links: rulesResult.links,
    highlights: rulesResult.highlights,
    actionSteps: DEFAULT_EMERGENCY_ACTIONS,
    whatsappWarningNe:
      'सावधान! यो सन्देश सुरक्षित रूपमा प्रमाणित हुन सकेन। कुनै पनि लिंक नखोल्नुहोस् र OTP/PIN कसैलाई नदिनुहोस्।',
    rulesTriggered: rulesResult.rulesTriggered,
    redactedDigitCount,
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function stripUnwantedNepaliSalutation(text: string): string {
  return text
    .replace(/आमा\s*[-\u2013]?\s*बुबा(?:ज्यू|लाई|हरू|हरु)?\s*[,।:!]?\s*/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function asNonEmptyString(val: unknown, maxLen = 1500): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (trimmed.length === 0) return null;
  return defangText(trimmed.slice(0, maxLen));
}

function normalizeHighlights(
  rawPhrases: unknown,
  originalText: string,
  ruleHighlights: HighlightSpan[]
): HighlightSpan[] {
  const spans: HighlightSpan[] = [...ruleHighlights];

  if (Array.isArray(rawPhrases) && originalText.length > 0) {
    const lowerOriginal = originalText.toLowerCase();
    for (const item of rawPhrases.slice(0, 10)) {
      if (!isPlainObject(item)) continue;
      if (typeof item.phrase !== 'string') continue;
      const phrase = item.phrase.trim();
      if (phrase.length < 3 || phrase.length > 200) continue;

      const idx = lowerOriginal.indexOf(phrase.toLowerCase());
      if (idx !== -1 && idx + phrase.length <= originalText.length) {
        const reason = asNonEmptyString(item.reason, 200) ?? 'Suspicious phrasing';
        const reasonNe = asNonEmptyString(item.reasonNe, 200) ?? 'शंकास्पद वाक्य';
        const severity = item.severity === 'high' ? 'high' : 'medium';
        spans.push({
          start: idx,
          end: idx + phrase.length,
          reason,
          reasonNe,
          severity,
        });
      }
    }
  }

  // Sort and deduplicate overlapping spans cleanly
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const nonOverlapping: HighlightSpan[] = [];
  let lastEnd = -1;
  for (const s of spans) {
    if (s.start >= 0 && s.end <= originalText.length && s.start < s.end && s.start >= lastEnd) {
      nonOverlapping.push(s);
      lastEnd = s.end;
    }
  }
  return nonOverlapping;
}

function normalizeVerdict(raw: unknown): Verdict | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'likely scam') return 'Likely Scam';
  if (cleaned === 'suspicious') return 'Suspicious';
  if (cleaned === 'looks safe') return 'Looks Safe';
  return null;
}

export function validateAndMergeAnalysis(
  rawAiOutput: unknown,
  originalText: string,
  rulesResult: RulesEngineResult,
  redactedDigitCount: number
): AnalyzeResponse {
  if (!isPlainObject(rawAiOutput)) {
    return buildFailClosedResponse(rulesResult, redactedDigitCount);
  }

  const rawScore = rawAiOutput.scamScore;
  const parsedScore =
    typeof rawScore === 'number'
      ? rawScore
      : typeof rawScore === 'string' && /^\s*\d{1,3}\s*$/.test(rawScore)
        ? Number(rawScore.trim())
        : NaN;
  if (!Number.isFinite(parsedScore)) {
    return buildFailClosedResponse(rulesResult, redactedDigitCount);
  }

  const rawVerdict = normalizeVerdict(rawAiOutput.verdict);
  if (!rawVerdict || !ALLOWED_AI_VERDICTS.has(rawVerdict)) {
    return buildFailClosedResponse(rulesResult, redactedDigitCount);
  }

  const summary = asNonEmptyString(rawAiOutput.summary, 1000);
  const rawSummaryNe = asNonEmptyString(rawAiOutput.summaryNe, 1000);
  const rawParentsExplainNe = asNonEmptyString(rawAiOutput.parentsExplainNe, 1200);
  const parentsExplainEn = asNonEmptyString(rawAiOutput.parentsExplainEn, 1200) ?? summary;
  const rawWhatsappWarningNe = asNonEmptyString(rawAiOutput.whatsappWarningNe, 800);

  const summaryNe = rawSummaryNe ? stripUnwantedNepaliSalutation(rawSummaryNe) : null;
  const parentsExplainNe = rawParentsExplainNe ? stripUnwantedNepaliSalutation(rawParentsExplainNe) : null;
  const whatsappWarningNe =
    (rawWhatsappWarningNe ? stripUnwantedNepaliSalutation(rawWhatsappWarningNe) : null) ?? summaryNe;

  if (!summary || !summaryNe || !parentsExplainNe || !parentsExplainEn || !whatsappWarningNe) {
    return buildFailClosedResponse(rulesResult, redactedDigitCount);
  }

  const clampedAiScore = Math.max(0, Math.min(100, Math.round(parsedScore)));
  let finalScore = clampedAiScore;
  let finalVerdict = rawVerdict as Verdict;

  if (rulesResult.forceMinimumSuspicious) {
    finalScore = Math.max(clampedAiScore, rulesResult.rulesScore, 55);
    if (finalScore >= 75) {
      finalVerdict = 'Likely Scam';
    } else if (finalVerdict === 'Looks Safe' || finalScore >= 45) {
      finalVerdict = 'Suspicious';
    }
  } else if (rulesResult.rulesScore > finalScore) {
    finalScore = Math.max(finalScore, rulesResult.rulesScore);
    if (finalScore >= 75) {
      finalVerdict = 'Likely Scam';
    } else if (finalScore >= 40 && finalVerdict === 'Looks Safe') {
      finalVerdict = 'Suspicious';
    }
  }

  // Extract validated tactics (allowlisted keys only)
  const aiTactics: TacticItem[] = [];
  if (Array.isArray(rawAiOutput.tactics)) {
    for (const t of rawAiOutput.tactics.slice(0, 6)) {
      if (!isPlainObject(t)) continue;
      const label = asNonEmptyString(t.label, 80);
      const labelNe = asNonEmptyString(t.labelNe, 80);
      const evidence = asNonEmptyString(t.evidence, 240);
      if (!label || !labelNe || !evidence) continue;
      const severity =
        t.severity === 'high' || t.severity === 'medium' || t.severity === 'low'
          ? t.severity
          : 'medium';
      const id =
        typeof t.id === 'string' && t.id.trim()
          ? t.id.trim().slice(0, 40).replace(/[^a-zA-Z0-9_-]/g, '_')
          : `tactic_${aiTactics.length + 1}`;
      aiTactics.push({ id, label, labelNe, severity, evidence });
    }
  }

  // Merge deterministic rule tactics first, then non-duplicate AI tactics
  const mergedTactics: TacticItem[] = [...rulesResult.tactics];
  for (const t of aiTactics) {
    if (!mergedTactics.some((existing) => existing.id === t.id || existing.label.toLowerCase() === t.label.toLowerCase())) {
      mergedTactics.push(t);
    }
  }

  // Extract validated action steps
  const actionSteps: ActionStep[] = [];
  if (Array.isArray(rawAiOutput.actionSteps)) {
    for (const s of rawAiOutput.actionSteps.slice(0, 4)) {
      if (!isPlainObject(s)) continue;
      const title = asNonEmptyString(s.title, 120);
      const titleNe = asNonEmptyString(s.titleNe, 120);
      const detail = asNonEmptyString(s.detail, 350);
      const detailNe = asNonEmptyString(s.detailNe, 350);
      if (!title || !titleNe || !detail || !detailNe) continue;
      actionSteps.push({ title, titleNe, detail, detailNe });
    }
  }

  const finalActions = actionSteps.length >= 1 ? actionSteps : DEFAULT_EMERGENCY_ACTIONS;
  const highlights = normalizeHighlights(
    rawAiOutput.highlightPhrases,
    originalText,
    rulesResult.highlights
  );

  return {
    status: 'ok',
    scamScore: finalScore,
    verdict: finalVerdict,
    verdictNe: VERDICT_NE_MAP[finalVerdict],
    summary,
    summaryNe,
    parentsExplainNe,
    parentsExplainEn,
    tactics: mergedTactics.slice(0, 8),
    links: rulesResult.links,
    highlights,
    actionSteps: finalActions,
    whatsappWarningNe,
    rulesTriggered: rulesResult.rulesTriggered,
    redactedDigitCount,
  };
}
