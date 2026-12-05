import { useState } from 'react';
import {
  AlertOctagon,
  HeartHandshake,
  Link2Off,
  ScanText,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import { COPY } from '../data/demos.ts';
import type { AnalyzeResponse, Language } from '../shared/types.ts';
import { buildSafeTextSegments } from '../utils/safeRender.ts';
import { ScamMeter } from './ScamMeter.tsx';

interface ResultsPanelProps {
  result: AnalyzeResponse;
  analyzedText: string;
  language: Language;
  onOpenEmergency: () => void;
}

export function ResultsPanel({
  result,
  analyzedText,
  language,
  onOpenEmergency,
}: ResultsPanelProps) {
  const t = COPY[language];
  const [showParentsEnglish, setShowParentsEnglish] = useState(false);
  const [activeHighlightIdx, setActiveHighlightIdx] = useState<number | null>(null);

  const segments = buildSafeTextSegments(analyzedText, result.highlights);
  const summaryText = language === 'ne' ? result.summaryNe : result.summary;

  return (
    <div className="space-y-5">
      <ScamMeter
        score={result.scamScore}
        verdict={result.verdict}
        verdictNe={result.verdictNe}
        language={language}
      />

      {result.redactedDigitCount > 0 && (
        <div className="px-4 py-3 rounded-lg bg-sky-500/10 border border-sky-400/25 text-xs text-sky-200">
          {t.redactedNotice(result.redactedDigitCount)}
        </div>
      )}

      <div className="p-5 rounded-xl bg-[#11151E] border border-white/10 space-y-2">
        <p className="text-sm sm:text-base text-slate-100 leading-relaxed">{summaryText}</p>
        {result.rulesTriggered.length > 0 && (
          <p className="text-xs text-slate-400">
            {result.rulesTriggered.join(' · ')}
          </p>
        )}
      </div>

      {/* Explain to my parents simple-Nepali mode */}
      <div className="p-5 rounded-xl bg-[#11151E] border border-amber-400/25 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-amber-300">
            <HeartHandshake className="w-4 h-4 shrink-0" />
            <h3 className="text-sm font-semibold">{t.parentsModeTitle}</h3>
          </div>
          <button
            type="button"
            onClick={() => setShowParentsEnglish((v) => !v)}
            className="text-xs font-medium text-slate-300 hover:text-white underline underline-offset-4 min-h-[36px] px-2"
          >
            {showParentsEnglish
              ? language === 'ne'
                ? 'नेपालीमा हेर्नुहोस्'
                : 'Show Nepali version'
              : t.parentsModeToggle}
          </button>
        </div>
        <p className="text-sm sm:text-base text-slate-100 leading-relaxed">
          {showParentsEnglish ? result.parentsExplainEn : result.parentsExplainNe}
        </p>
      </div>

      {/* Scam DNA Tactics */}
      {result.tactics.length > 0 && (
        <div className="p-5 rounded-xl bg-[#11151E] border border-white/10 space-y-3">
          <div className="flex items-center gap-2 text-slate-100">
            <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0" />
            <h3 className="text-sm font-semibold">{t.scamDnaTitle}</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {result.tactics.map((tactic, idx) => {
              const sevColor =
                tactic.severity === 'high'
                  ? 'text-rose-300 border-rose-500/30 bg-rose-500/10'
                  : tactic.severity === 'medium'
                    ? 'text-amber-300 border-amber-500/30 bg-amber-500/10'
                    : 'text-slate-300 border-white/15 bg-white/5';
              return (
                <div
                  key={`${tactic.id}-${idx}`}
                  className="p-3.5 rounded-lg bg-[#090B10] border border-white/10 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">
                      {language === 'ne' ? tactic.labelNe : tactic.label}
                    </span>
                    <span className={`text-[11px] font-mono px-2 py-0.5 rounded border ${sevColor}`}>
                      {tactic.severity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{tactic.evidence}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* X-Ray Message Highlights (strictly safe text nodes) */}
      {analyzedText.trim().length > 0 && (
        <div className="p-5 rounded-xl bg-[#11151E] border border-white/10 space-y-3">
          <div className="flex items-center gap-2 text-slate-100">
            <ScanText className="w-4 h-4 text-sky-400 shrink-0" />
            <h3 className="text-sm font-semibold">{t.xrayTitle}</h3>
          </div>
          <div className="p-4 rounded-lg bg-[#090B10] border border-white/10 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap break-words font-sans">
            {segments.map((seg, idx) =>
              seg.highlighted ? (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveHighlightIdx(activeHighlightIdx === idx ? null : idx)}
                  className={`inline text-left rounded px-1 py-0.5 mx-0.5 border transition-colors ${
                    seg.severity === 'high'
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-100 hover:bg-rose-500/30'
                      : 'bg-amber-500/20 border-amber-400/50 text-amber-100 hover:bg-amber-500/30'
                  }`}
                >
                  {seg.text}
                </button>
              ) : (
                <span key={idx}>{seg.text}</span>
              )
            )}
          </div>
          {activeHighlightIdx !== null && segments[activeHighlightIdx]?.highlighted && (
            <div className="p-3 rounded-lg bg-[#090B10] border border-sky-400/30 text-xs text-slate-200">
              {language === 'ne'
                ? segments[activeHighlightIdx].reasonNe
                : segments[activeHighlightIdx].reason}
            </div>
          )}
        </div>
      )}

      {/* Link Autopsy (Pure string analysis, defanged, non-clickable) */}
      <div className="p-5 rounded-xl bg-[#11151E] border border-white/10 space-y-3">
        <div className="flex items-center gap-2 text-slate-100">
          <Link2Off className="w-4 h-4 text-amber-300 shrink-0" />
          <h3 className="text-sm font-semibold">{t.linkAutopsyTitle}</h3>
        </div>
        {result.links.length === 0 ? (
          <p className="text-xs text-slate-400">{t.noLinksFound}</p>
        ) : (
          <div className="space-y-3">
            {result.links.map((link, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-lg bg-[#090B10] border border-white/10 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code className="text-xs font-mono text-rose-300 break-all select-all">
                    {link.defangedUrl}
                  </code>
                  <span className="text-[11px] font-mono text-slate-400">
                    risk: {link.riskLevel}
                  </span>
                </div>
                <ul className="space-y-1 text-xs text-slate-300">
                  {(language === 'ne' ? link.reasonsNe : link.reasons).map((reason, rIdx) => (
                    <li key={rIdx}>• {reason}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3-Step Action Plan + Emergency Button */}
      <div className="p-5 rounded-xl bg-[#11151E] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-slate-100">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <h3 className="text-sm font-semibold">{t.actionStepsTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onOpenEmergency}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 transition-colors whitespace-nowrap"
          >
            <Siren className="w-3.5 h-3.5" />
            <span>{t.emergencyBtn}</span>
          </button>
        </div>

        <ol className="space-y-2.5">
          {result.actionSteps.map((step, idx) => (
            <li
              key={idx}
              className="p-3.5 rounded-lg bg-[#090B10] border border-white/10 space-y-1"
            >
              <div className="text-xs font-semibold text-slate-100 tabular-nums">
                {idx + 1}. {language === 'ne' ? step.titleNe : step.title}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {language === 'ne' ? step.detailNe : step.detail}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
