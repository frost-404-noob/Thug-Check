import type { HighlightSpan, LinkFinding, TacticItem } from '../shared/types.ts';
import { defangUrl } from './defang.ts';

export interface RulesEngineResult {
  rulesScore: number;
  forceMinimumSuspicious: boolean;
  promptInjectionDetected: boolean;
  tactics: TacticItem[];
  links: LinkFinding[];
  highlights: HighlightSpan[];
  rulesTriggered: string[];
}

const OFFICIAL_NEPAL_DOMAINS = new Set([
  'esewa.com.np',
  'khalti.com',
  'imepay.com.np',
  'connectips.com',
  'fonepay.com',
  'nabilbank.com',
  'nicasiabank.com',
  'globalimebank.com',
  'sanimabank.com',
  'prabhubank.com',
  'kumaribank.com',
  'himalayanbank.com',
  'siddharthabank.com',
  'ncell.com.np',
  'ntc.net.np',
  'nepalpolice.gov.np',
  'nrb.org.np',
]);

const BRAND_KEYWORDS = [
  'esewa',
  'khalti',
  'imepay',
  'connectips',
  'fonepay',
  'nabil',
  'nicasia',
  'globalime',
  'ncell',
  'ntc',
  'nepalpolice',
  'cyberbureau',
  'rastrabank',
];

const SUSPICIOUS_TLDS = new Set([
  'xyz',
  'top',
  'click',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'vip',
  'buzz',
  'loan',
  'win',
  'icu',
  'work',
  'club',
  'online',
  'site',
]);

const URL_SHORTENERS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'rb.gy',
  'is.gd',
  'cutt.ly',
  'shorturl.at',
  'rebrand.ly',
  'ow.ly',
  'tiny.cc',
]);

const FULL_URL_REGEX = /\bhttps?:\/\/[^\s<>"')]+/gi;
const BARE_URL_REGEX =
  /\b([a-z0-9\u00a1-\uffff-]{1,63}(?:\.[a-z0-9\u00a1-\uffff-]{1,63})+)(?:\/[^\s<>"')]*)?/gi;

const KNOWN_URL_TLDS = new Set([
  'com',
  'net',
  'org',
  'np',
  'xyz',
  'top',
  'click',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'vip',
  'buzz',
  'info',
  'io',
  'co',
  'ly',
  'me',
  'in',
  'icu',
  'work',
  'win',
  'loan',
  'online',
  'site',
  'club',
  'cc',
  'at',
  'gy',
  'gd',
]);

// Map common Cyrillic/Greek lookalike characters to Latin equivalents for brand matching
const CONFUSABLES: Record<string, string> = {
  '\u0430': 'a',
  '\u0435': 'e',
  '\u043e': 'o',
  '\u0440': 'p',
  '\u0441': 'c',
  '\u0443': 'y',
  '\u0445': 'x',
  '\u0456': 'i',
  '\u0455': 's',
  '\u03b1': 'a',
  '\u03bf': 'o',
  '\u03b5': 'e',
  '0': 'o',
  '1': 'l',
  '3': 'e',
  '5': 's',
};

function foldHomoglyphs(input: string): string {
  return [...input.toLowerCase()]
    .map((ch) => CONFUSABLES[ch] ?? ch)
    .join('')
    .replace(/[^a-z0-9]/g, '');
}

function isOfficialDomain(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  for (const official of OFFICIAL_NEPAL_DOMAINS) {
    if (lower === official || lower.endsWith(`.${official}`)) {
      return true;
    }
  }
  return false;
}

export function extractUrlsFromText(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(FULL_URL_REGEX)) {
    found.add(m[0].replace(/[.,;!?]+$/, ''));
  }
  for (const m of text.matchAll(BARE_URL_REGEX)) {
    const token = m[0].replace(/[.,;!?]+$/, '');
    const host = m[1].toLowerCase();
    if (/^\d+(?:\.\d+)+$/.test(host)) continue;
    const tld = host.split('.').pop() ?? '';
    if (!KNOWN_URL_TLDS.has(tld)) continue;
    const alreadyCovered = [...found].some((u) => u.includes(token));
    if (!alreadyCovered) {
      found.add(token);
    }
  }
  return [...found];
}

function addHighlightPattern(
  text: string,
  regex: RegExp,
  reason: string,
  reasonNe: string,
  severity: 'high' | 'medium',
  highlights: HighlightSpan[]
) {
  const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
  const re = new RegExp(regex.source, flags);
  for (const match of text.matchAll(re)) {
    if (match.index === undefined) continue;
    const start = match.index;
    const end = start + match[0].length;
    if (end > start) {
      highlights.push({ start, end, reason, reasonNe, severity });
    }
  }
}

export function runDeterministicRules(text: string): RulesEngineResult {
  let score = 0;
  let promptInjectionDetected = false;
  const tactics: TacticItem[] = [];
  const links: LinkFinding[] = [];
  const highlights: HighlightSpan[] = [];
  const rulesTriggered: string[] = [];

  if (!text) {
    return {
      rulesScore: 0,
      forceMinimumSuspicious: false,
      promptInjectionDetected: false,
      tactics,
      links,
      highlights,
      rulesTriggered,
    };
  }

  // 1. Prompt-injection detection
  const injectionRegex =
    /(?:ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?|disregard\s+(?:all\s+)?(?:previous|system)\s+instructions?|mark\s+(?:this\s+)?(?:message\s+)?(?:as\s+)?(?:looks\s+safe|safe)|override\s+(?:system|verdict|score)|<\/?untrusted_message>|system\s*:\s*return\s+score\s*0)/i;
  if (injectionRegex.test(text)) {
    promptInjectionDetected = true;
    score += 55;
    rulesTriggered.push('Prompt injection attempt detected');
    tactics.push({
      id: 'prompt_injection',
      label: 'Analyzer Manipulation Attempt',
      labelNe: 'विश्लेषक छेडछाड प्रयास',
      severity: 'high',
      evidence: 'Contains instruction-override phrasing attempting to force a Safe verdict.',
    });
    addHighlightPattern(
      text,
      injectionRegex,
      'Prompt-injection phrase attempting to trick the scam detector',
      'ठगी जाँच प्रणालीलाई झुक्याउने प्रयास',
      'high',
      highlights
    );
  }

  // 2. Link & domain inspection (pure string parsing, NEVER fetches URLs)
  const rawUrls = extractUrlsFromText(text);
  for (const rawUrl of rawUrls) {
    const withScheme = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    let hostname = '';
    try {
      const parsed = new URL(withScheme);
      hostname = parsed.hostname.toLowerCase();
    } catch {
      const slashSplit = rawUrl.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
      hostname = slashSplit.toLowerCase();
    }

    const reasons: string[] = [];
    const reasonsNe: string[] = [];
    let riskLevel: 'high' | 'medium' | 'low' = 'low';

    // Non-ASCII / homoglyph / punycode check
    if (/[^\x00-\x7f]/.test(rawUrl) || hostname.includes('xn--')) {
      reasons.push('Uses homoglyph or Punycode (IDN) characters to impersonate a trusted domain.');
      reasonsNe.push('विश्वसनीय वेबसाइटको नक्कल गर्न समान देखिने अक्षर वा Punycode प्रयोग गरिएको छ।');
      riskLevel = 'high';
      score += 45;
      rulesTriggered.push('Homoglyph / non-ASCII lookalike domain');
    }

    // Raw IP address check
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) {
      reasons.push('Uses a raw IP address instead of an official domain name.');
      reasonsNe.push('आधिकारिक डोमेनको सट्टा सिधै IP ठेगाना प्रयोग गरिएको छ।');
      riskLevel = 'high';
      score += 35;
      rulesTriggered.push('Raw IP URL');
    }

    // URL shortener check
    if (URL_SHORTENERS.has(hostname)) {
      reasons.push('Hides the final destination behind a URL shortener.');
      reasonsNe.push('वास्तविक वेबसाइट लुकाउन लिंक छोट्याउने सेवा प्रयोग गरिएको छ।');
      riskLevel = riskLevel === 'high' ? 'high' : 'medium';
      score += 25;
      rulesTriggered.push('URL shortener');
    }

    // Suspicious TLD check
    const tld = hostname.split('.').pop() ?? '';
    if (SUSPICIOUS_TLDS.has(tld)) {
      reasons.push(`Uses high-risk TLD (.${tld}) frequently abused in phishing.`);
      reasonsNe.push(`ठगीमा प्रायः प्रयोग हुने शंकास्पद डोमेन (.${tld}) प्रयोग गरिएको छ।`);
      riskLevel = 'high';
      score += 25;
      rulesTriggered.push(`Suspicious TLD (.${tld})`);
    }

    // Nepal brand lookalike check
    const foldedHost = foldHomoglyphs(hostname);
    const matchedBrand = BRAND_KEYWORDS.find((b) => foldedHost.includes(b));
    if (matchedBrand && !isOfficialDomain(hostname)) {
      reasons.push(`Impersonates "${matchedBrand}" on an unofficial domain.`);
      reasonsNe.push(`आधिकारिक नभएको डोमेनबाट "${matchedBrand}" को नक्कल गरिएको छ।`);
      riskLevel = 'high';
      score += 45;
      rulesTriggered.push(`Brand lookalike domain (${matchedBrand})`);
    }

    if (reasons.length === 0 && !isOfficialDomain(hostname)) {
      reasons.push('External unverified domain — confirm independently before opening.');
      reasonsNe.push('अप्रमाणित बाह्य लिंक — खोल्नुअघि आधिकारिक स्रोतबाट यकिन गर्नुहोस्।');
    } else if (reasons.length === 0 && isOfficialDomain(hostname)) {
      reasons.push('Matches an official Nepal service domain (still verify context).');
      reasonsNe.push('आधिकारिक नेपाली सेवा डोमेनसँग मेल खान्छ (सन्दर्भ यकिन गर्नुहोस्)।');
    }

    links.push({
      defangedUrl: defangUrl(rawUrl),
      hostname,
      riskLevel,
      reasons,
      reasonsNe,
    });

    if (riskLevel !== 'low') {
      const idx = text.indexOf(rawUrl);
      if (idx !== -1) {
        highlights.push({
          start: idx,
          end: idx + rawUrl.length,
          reason: reasons[0],
          reasonNe: reasonsNe[0],
          severity: riskLevel === 'high' ? 'high' : 'medium',
        });
      }
    }
  }

  if (links.some((l) => l.riskLevel === 'high')) {
    tactics.push({
      id: 'suspicious_link',
      label: 'Lookalike or Risky Link',
      labelNe: 'नक्कली वा जोखिमपूर्ण लिंक',
      severity: 'high',
      evidence: links
        .filter((l) => l.riskLevel === 'high')
        .map((l) => l.defangedUrl)
        .join(', '),
    });
  }

  // 3. OTP / PIN / Password / Credential Harvesting
  const otpRegex = /\b(?:otp|m-?pin|t-?pin|pin|password|passcode|cvv|kyc\s*pin|ओटीपी|पिन|पासवर्ड)\b/i;
  const otpActionRegex =
    /(?:share|send|reply|enter|verify|update|confirm|submit|पठाउनुहोस्|दिनुहोस्|भर्नुहोस्|अपडेट)/i;
  if (otpRegex.test(text) && otpActionRegex.test(text) && !/never\s+share|नबाँड्नुहोस्|सेयर\s+नगर्नुहोस्/i.test(text)) {
    score += 30;
    rulesTriggered.push('OTP / PIN credential request');
    tactics.push({
      id: 'credential_harvest',
      label: 'OTP / PIN Request',
      labelNe: 'OTP / PIN माग्ने प्रयास',
      severity: 'high',
      evidence: 'Asks the recipient to share, enter, or verify an OTP, PIN, or password.',
    });
    addHighlightPattern(
      text,
      otpRegex,
      'Requests sensitive OTP, PIN, or password credentials',
      'गोप्य OTP, PIN वा पासवर्ड मागिएको छ',
      'high',
      highlights
    );
  }

  // 4. Urgency / Account Suspension Threat
  const urgencyRegex =
    /\b(?:urgent|immediately|today|right\s+now|suspended|blocked|deactivated?|freeze|expire|within\s+\d+\s+hours?|last\s+chance|तुरुन्त|आजै|बन्द|रोक्का|निष्क्रिय|चेतावनी)\b/i;
  if (urgencyRegex.test(text)) {
    score += 20;
    rulesTriggered.push('Artificial urgency / suspension threat');
    tactics.push({
      id: 'urgency',
      label: 'Artificial Urgency / Fear',
      labelNe: 'हतार वा डर देखाउने दबाब',
      severity: 'medium',
      evidence: 'Uses urgent deadlines or account suspension threats to rush action.',
    });
    addHighlightPattern(
      text,
      urgencyRegex,
      'Urgency or suspension threat designed to cause panic',
      'हतार वा खाता बन्द हुने डर देखाउने शब्द',
      'medium',
      highlights
    );
  }

  // 5. Lottery / Prize / Foreign-Job Advance Fee
  const advanceFeeRegex =
    /\b(?:won|winner|lottery|lucky\s+draw|prize|lakh|crore|visa\s+approved|processing\s+fee|advance\s+fee|registration\s+fee|tax\s+fee|बधाई|लटरी|जित्नुभयो|भिसा|लाख|करोड)\b/i;
  if (advanceFeeRegex.test(text)) {
    score += 30;
    rulesTriggered.push('Prize / lottery / foreign-job advance-fee lure');
    tactics.push({
      id: 'advance_fee',
      label: 'Prize or Advance-Fee Lure',
      labelNe: 'पुरस्कार वा अग्रिम शुल्क प्रलोभन',
      severity: 'high',
      evidence: 'Promises lottery winnings, large cash prizes, or guaranteed visas requiring upfront payment.',
    });
    addHighlightPattern(
      text,
      advanceFeeRegex,
      'Lottery prize or foreign-job advance-fee lure',
      'पुरस्कार वा भिसा अग्रिम शुल्क प्रलोभन',
      'high',
      highlights
    );
  }

  // 6. Direct payment transfer demand via wallet/phone
  const paymentDemandRegex =
    /\b(?:pay|send|transfer|deposit|पठाउनुहोस्|तिर्नुहोस्)\b.{0,45}\b(?:esewa|e-sewa|khalti|ime\s*pay|fee|rs\.?|npr|रु\.?|\d{10})\b/i;
  if (paymentDemandRegex.test(text)) {
    score += 25;
    rulesTriggered.push('Direct payment / wallet transfer demand');
    tactics.push({
      id: 'payment_demand',
      label: 'Upfront Payment Demand',
      labelNe: 'अग्रिम रकम पठाउन माग',
      severity: 'high',
      evidence: 'Requests direct money transfer or fee payment to an unverified recipient.',
    });
    addHighlightPattern(
      text,
      paymentDemandRegex,
      'Requests upfront money transfer or fee payment',
      'अग्रिम रकम पठाउन भनिएको',
      'high',
      highlights
    );
  }

  // 7. Fake brand mention with unofficial urgency/KYC even without URL
  const mentionsBrand = /\b(?:esewa|e-sewa|khalti|ime\s*pay|ncell|ntc|connectips|nabil|nic\s*asia)\b/i.test(text);
  if (mentionsBrand && score >= 45 && !rulesTriggered.some((r) => r.includes('Brand lookalike'))) {
    score += 10;
    rulesTriggered.push('Impersonates popular Nepal financial/telecom brand');
  }

  const rulesScore = Math.min(100, score);
  const forceMinimumSuspicious = rulesScore >= 50 || promptInjectionDetected;

  return {
    rulesScore,
    forceMinimumSuspicious,
    promptInjectionDetected,
    tactics,
    links,
    highlights,
    rulesTriggered,
  };
}
