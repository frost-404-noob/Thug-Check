import { AlertTriangle, CheckCircle2, HelpCircle, ShieldAlert } from 'lucide-react';
import type { Language, Verdict } from '../shared/types.ts';

interface ScamMeterProps {
  score: number;
  verdict: Verdict;
  verdictNe: string;
  language: Language;
}

export function ScamMeter({ score, verdict, verdictNe, language }: ScamMeterProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 54;
  const circumference = Math.PI * radius; // Semi-circle arc length
  const dashOffset = circumference - (clamped / 100) * circumference;

  const palette =
    verdict === 'Likely Scam'
      ? { stroke: '#F43F5E', text: 'text-rose-400', border: 'border-rose-500/30', bg: 'bg-rose-500/10' }
      : verdict === 'Suspicious' || verdict === 'Could not analyze safely'
        ? { stroke: '#F59E0B', text: 'text-amber-300', border: 'border-amber-500/30', bg: 'bg-amber-500/10' }
        : { stroke: '#10B981', text: 'text-emerald-400', border: 'border-emerald-500/30', bg: 'bg-emerald-500/10' };

  const Icon =
    verdict === 'Likely Scam'
      ? ShieldAlert
      : verdict === 'Suspicious'
        ? AlertTriangle
        : verdict === 'Could not analyze safely'
          ? HelpCircle
          : CheckCircle2;

  const verdictLabel = language === 'ne' ? verdictNe : verdict;
  const secondaryLabel = language === 'ne' ? verdict : verdictNe;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 p-5 rounded-xl bg-[#11151E] border border-white/10">
      <div className="relative w-40 h-24 shrink-0 flex items-end justify-center">
        <svg viewBox="0 0 140 80" className="w-full h-full overflow-visible" aria-hidden="true">
          <path
            d="M 16 70 A 54 54 0 0 1 124 70"
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d="M 16 70 A 54 54 0 0 1 124 70"
            fill="none"
            stroke={palette.stroke}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-700 ease-out"
          />
        </svg>
        <div className="absolute bottom-0 flex flex-col items-center">
          <span className={`text-3xl font-bold font-mono tabular-nums tracking-tight ${palette.text}`}>
            {clamped}
          </span>
          <span className="text-[11px] text-slate-400 font-mono tabular-nums">/ 100</span>
        </div>
      </div>

      <div className="flex-1 text-center sm:text-left">
        <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border ${palette.border} ${palette.bg}`}>
          <Icon className={`w-4 h-4 shrink-0 ${palette.text}`} aria-hidden="true" />
          <span className={`text-sm font-semibold ${palette.text}`}>{verdictLabel}</span>
        </div>
        <p className="mt-2 text-xs text-slate-400">{secondaryLabel}</p>
      </div>
    </div>
  );
}
