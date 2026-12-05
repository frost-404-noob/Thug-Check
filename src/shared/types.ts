export type Language = 'en' | 'ne';

export type Verdict =
  | 'Likely Scam'
  | 'Suspicious'
  | 'Looks Safe'
  | 'Could not analyze safely';

export interface TacticItem {
  id: string;
  label: string;
  labelNe: string;
  severity: 'high' | 'medium' | 'low';
  evidence: string;
}

export interface LinkFinding {
  defangedUrl: string;
  hostname: string;
  riskLevel: 'high' | 'medium' | 'low';
  reasons: string[];
  reasonsNe: string[];
}

export interface HighlightSpan {
  start: number;
  end: number;
  reason: string;
  reasonNe: string;
  severity: 'high' | 'medium';
}

export interface ActionStep {
  title: string;
  titleNe: string;
  detail: string;
  detailNe: string;
}

export interface AnalyzeRequest {
  text?: string;
  imageBase64?: string;
  imageMimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  language?: Language;
}

export interface AnalyzeResponse {
  status: 'ok' | 'fail_closed';
  scamScore: number;
  verdict: Verdict;
  verdictNe: string;
  summary: string;
  summaryNe: string;
  parentsExplainNe: string;
  parentsExplainEn: string;
  tactics: TacticItem[];
  links: LinkFinding[];
  highlights: HighlightSpan[];
  actionSteps: ActionStep[];
  whatsappWarningNe: string;
  rulesTriggered: string[];
  redactedDigitCount: number;
}

export interface HistoryEntry {
  id: string;
  verdict: Verdict;
  scamScore: number;
  timestamp: string;
}

export interface GeminiRawAnalysis {
  scamScore: number;
  verdict: string;
  summary: string;
  summaryNe: string;
  parentsExplainNe: string;
  parentsExplainEn: string;
  tactics: Array<{
    id: string;
    label: string;
    labelNe: string;
    severity: string;
    evidence: string;
  }>;
  actionSteps: Array<{
    title: string;
    titleNe: string;
    detail: string;
    detailNe: string;
  }>;
  highlightPhrases: Array<{
    phrase: string;
    reason: string;
    reasonNe: string;
    severity: string;
  }>;
  whatsappWarningNe: string;
}
