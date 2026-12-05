import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  FileImage,
  Lock,
  Mic,
  MicOff,
  SearchCheck,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { EmergencyGuide } from './components/EmergencyGuide.tsx';
import { ResultsPanel } from './components/ResultsPanel.tsx';
import { COPY, DEMO_MESSAGES } from './data/demos.ts';
import type { AnalyzeResponse, HistoryEntry, Language } from './shared/types.ts';
import {
  clearAllClientData,
  loadHistoryEntries,
  loadOptInPreference,
  saveHistoryEntry,
  setOptInPreference,
} from './utils/historyStore.ts';
import { sanitizeImageFileViaCanvas, type SanitizedImage } from './utils/imageSanitizer.ts';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export default function App() {
  const [language, setLanguage] = useState<Language>('en');
  const [text, setText] = useState('');
  const [image, setImage] = useState<SanitizedImage | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [analyzedText, setAnalyzedText] = useState('');

  // Voice dictation with explicit user consent
  const [micConsentGranted, setMicConsentGranted] = useState(false);
  const [showMicConsentModal, setShowMicConsentModal] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Opt-in privacy-preserving history (verdict + score + timestamp ONLY)
  const [historyOptIn, setHistoryOptIn] = useState<boolean>(() =>
    typeof window !== 'undefined' ? loadOptInPreference(window.localStorage) : false
  );
  const [history, setHistory] = useState<HistoryEntry[]>(() =>
    typeof window !== 'undefined' ? loadHistoryEntries(window.localStorage) : []
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const t = COPY[language];

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const handleSelectDemo = (demoText: string) => {
    setText(demoText);
    setErrorMsg(null);
  };

  const handleImageChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    try {
      const sanitized = await sanitizeImageFileViaCanvas(file);
      setImage(sanitized);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process screenshot.');
    }
  };

  const startDictation = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorMsg(
        language === 'ne'
          ? 'यो ब्राउजरमा आवाजबाट लेख्ने सुविधा उपलब्ध छैन। कृपया सन्देश टाइप वा पेस्ट गर्नुहोस्।'
          : 'Voice dictation is not supported in this browser. Please type or paste the message instead.'
      );
      return;
    }

    const recognition = new Ctor();
    recognition.lang = language === 'ne' ? 'ne-NP' : 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      let appended = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) {
          appended += `${event.results[i][0].transcript} `;
        }
      }
      if (appended) {
        setText((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${appended}`.slice(0, 5000));
      }
    };

    recognition.onerror = () => {
      setIsListening(false);
    };
    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const handleDictateClick = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    if (!micConsentGranted) {
      setShowMicConsentModal(true);
      return;
    }
    startDictation();
  };

  const handleConfirmMicConsent = () => {
    setMicConsentGranted(true);
    setShowMicConsentModal(false);
    startDictation();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!text.trim() && !image) {
      setErrorMsg(
        language === 'ne'
          ? 'जाँच गर्नको लागि कृपया सन्देश पेस्ट गर्नुहोस् वा स्क्रिनसट अपलोड गर्नुहोस्।'
          : 'Please paste a message or upload a screenshot before checking.'
      );
      return;
    }

    setIsAnalyzing(true);
    setResult(null);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          imageBase64: image?.base64,
          imageMimeType: image?.mimeType,
          language,
        }),
      });

      const rawBody = await response.text();
      let data: (Partial<AnalyzeResponse> & { error?: string; fallback?: AnalyzeResponse }) | null = null;
      try {
        data = rawBody ? (JSON.parse(rawBody) as Partial<AnalyzeResponse> & { error?: string; fallback?: AnalyzeResponse }) : null;
      } catch {
        data = null;
      }

      if (!response.ok || !data) {
        setErrorMsg(
          data?.error ||
            (language === 'ne'
              ? `विश्लेषण सेवाबाट त्रुटि आयो (HTTP ${response.status})। कृपया पुनः प्रयास गर्नुहोस्।`
              : `Analyzer returned an error (HTTP ${response.status}). Please retry in a moment.`)
        );
        if (data?.fallback) {
          setAnalyzedText(text);
          setResult(data.fallback);
        }
        return;
      }

      const validResult = data as AnalyzeResponse;
      setAnalyzedText(text);
      setResult(validResult);

      if (historyOptIn && typeof window !== 'undefined') {
        const updated = saveHistoryEntry(window.localStorage, true, {
          verdict: validResult.verdict,
          scamScore: validResult.scamScore,
        });
        setHistory(updated);
      }
    } catch {
      setErrorMsg(
        language === 'ne'
          ? 'सर्भरसँग जडान हुन सकेन। कृपया इन्टरनेट जाँच गरी पुनः प्रयास गर्नुहोस्।'
          : 'Network error reaching the analyzer. Please check your connection and try again.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleToggleOptIn = () => {
    const next = !historyOptIn;
    setHistoryOptIn(next);
    if (typeof window !== 'undefined') {
      setOptInPreference(window.localStorage, next);
      if (!next) {
        setHistory([]);
      }
    }
  };

  const handleClearAllData = () => {
    setText('');
    setImage(null);
    setResult(null);
    setAnalyzedText('');
    setErrorMsg(null);
    setHistoryOptIn(false);
    setHistory([]);
    if (typeof window !== 'undefined') {
      clearAllClientData(window.localStorage);
    }
  };

  const scrollToEmergency = () => {
    document.getElementById('emergency')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#090B10] text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones */}
      <header className="sticky top-0 z-30 bg-[#090B10]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#analyzer"
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            ठग Check
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
            <a href="#analyzer" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              {t.navAnalyze}
            </a>
            <a href="#emergency" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              {t.navEmergency}
            </a>
            <a href="#privacy" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              {t.navPrivacy}
            </a>
          </nav>

          <div
            className="flex items-center p-1 rounded-lg bg-[#11151E] border border-white/10 shrink-0"
            role="group"
            aria-label="Language switch"
          >
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                language === 'en' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLanguage('ne')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                language === 'ne' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              नेपाली
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {/* Hero */}
        <section className="max-w-3xl space-y-4 mb-8">
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white text-balance leading-tight">
            {t.heroTitle}
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">{t.heroSubtitle}</p>

          <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs sm:text-sm text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="font-medium">{t.otpWarning}</span>
          </div>
        </section>

        {/* Primary 2-Column Analyzer Workbench */}
        <section id="analyzer" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Input Workbench */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-5 p-5 sm:p-6 rounded-2xl bg-[#11151E] border border-white/10 space-y-5"
          >
            {/* 5 Demo Messages */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-300">{t.demoHeading}</div>
              <div className="flex flex-wrap gap-2">
                {DEMO_MESSAGES.map((demo) => (
                  <button
                    key={demo.id}
                    type="button"
                    onClick={() => handleSelectDemo(demo.text)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium bg-[#090B10] hover:bg-white/10 border border-white/10 text-slate-200 transition-colors whitespace-nowrap"
                  >
                    {language === 'ne' ? demo.labelNe : demo.labelEn}
                  </button>
                ))}
              </div>
            </div>

            {/* Textarea */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="scam-input" className="text-xs font-semibold text-slate-200">
                  {t.pasteLabel}
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {text.length} / 5000
                </span>
              </div>
              <textarea
                id="scam-input"
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, 5000))}
                maxLength={5000}
                rows={6}
                placeholder={t.pastePlaceholder}
                className="w-full rounded-xl bg-[#090B10] border border-white/15 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none resize-y"
              />
            </div>

            {/* Screenshot & Dictation Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageChange}
                className="sr-only"
                aria-label={t.uploadScreenshot}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-[#090B10] hover:bg-white/5 border border-white/15 text-slate-200 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <FileImage className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{t.uploadScreenshot}</span>
              </button>

              <button
                type="button"
                onClick={handleDictateClick}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                  isListening
                    ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                    : 'bg-[#090B10] hover:bg-white/5 border-white/15 text-slate-200'
                }`}
              >
                {isListening ? (
                  <MicOff className="w-4 h-4 text-rose-400 shrink-0" />
                ) : (
                  <Mic className="w-4 h-4 text-sky-400 shrink-0" />
                )}
                <span>{isListening ? t.stopDictation : t.dictateCall}</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-400">{t.uploadHint}</p>

            {/* Sanitized Image Preview */}
            {image && (
              <div className="p-3 rounded-xl bg-[#090B10] border border-white/10 flex items-center gap-3">
                <img
                  src={image.previewDataUrl}
                  alt="Sanitized uploaded screenshot preview"
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-lg object-cover border border-white/10 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium text-emerald-300 truncate">{t.exifStripped}</div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                    {image.mimeType} · {Math.round(image.byteSize / 1024)} KB
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setImage(null)}
                  className="min-h-[36px] min-w-[36px] px-2.5 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/10 flex items-center justify-center"
                  aria-label={t.removeImage}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Visible Privacy Notice */}
            <div className="p-3.5 rounded-xl bg-[#090B10] border border-white/10 flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
              <Lock className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <span>{t.privacyNotice}</span>
            </div>

            {/* Submit & Clear */}
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={isAnalyzing}
                className="flex-1 min-h-[48px] px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <SearchCheck className="w-4 h-4 shrink-0" />
                <span>{isAnalyzing ? t.analyzing : t.analyzeCta}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setText('');
                  setImage(null);
                  setErrorMsg(null);
                }}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#090B10] hover:bg-white/5 border border-white/15 text-xs font-medium text-slate-300 whitespace-nowrap"
              >
                {t.clearInput}
              </button>
            </div>
          </form>

          {/* Right Column: Diagnostic Results / Skeleton / Empty State */}
          <div className="lg:col-span-7 space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 text-sm text-rose-200"
              >
                {errorMsg}
              </div>
            )}

            {isAnalyzing && (
              <div className="p-6 rounded-2xl bg-[#11151E] border border-white/10 space-y-4 animate-pulse">
                <div className="h-24 rounded-xl bg-white/5" />
                <div className="h-16 rounded-xl bg-white/5" />
                <div className="grid grid-cols-2 gap-3">
                  <div className="h-24 rounded-xl bg-white/5" />
                  <div className="h-24 rounded-xl bg-white/5" />
                </div>
                <div className="h-32 rounded-xl bg-white/5" />
              </div>
            )}

            {!isAnalyzing && !result && (
              <div className="p-8 rounded-2xl bg-[#11151E] border border-white/10 text-center space-y-3">
                <div className="w-12 h-12 rounded-xl bg-sky-500/10 border border-sky-400/25 text-sky-400 mx-auto flex items-center justify-center">
                  <Shield className="w-6 h-6" />
                </div>
                <h2 className="text-base font-semibold text-slate-100">{t.emptyTitle}</h2>
                <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
                  {t.emptyDesc}
                </p>
              </div>
            )}

            {!isAnalyzing && result && (
              <ResultsPanel
                result={result}
                analyzedText={analyzedText}
                language={language}
                onOpenEmergency={scrollToEmergency}
              />
            )}
          </div>
        </section>

        {/* Emergency Plan Section */}
        <EmergencyGuide language={language} />

        {/* Privacy & Opt-In History Controls */}
        <section
          id="privacy"
          className="mt-8 p-6 rounded-2xl bg-[#11151E] border border-white/10 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <label className="inline-flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={historyOptIn}
                  onChange={handleToggleOptIn}
                  className="w-4 h-4 rounded border-white/25 bg-[#090B10] text-sky-500"
                />
                <span className="text-sm font-semibold text-slate-100">{t.optInLabel}</span>
              </label>
              <p className="text-xs text-slate-400">{t.optInDesc}</p>
            </div>

            <button
              type="button"
              onClick={handleClearAllData}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium bg-[#090B10] hover:bg-rose-500/15 border border-white/15 hover:border-rose-400/40 text-slate-200 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>{t.clearAllData}</span>
            </button>
          </div>

          {historyOptIn && (
            <div className="pt-2 border-t border-white/10">
              {history.length === 0 ? (
                <p className="text-xs text-slate-400">{t.historyEmpty}</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-lg bg-[#090B10] border border-white/10 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-200 truncate">{item.verdict}</div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {new Date(item.timestamp).toLocaleString()}
                        </div>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-sky-300 shrink-0">
                        {item.scamScore}/100
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-white/10 py-6 px-4 sm:px-6 text-center text-xs text-slate-400">
        <p>{t.footerNote}</p>
      </footer>

      {/* Explicit Microphone Consent Modal */}
      {showMicConsentModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mic-consent-title"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full p-6 rounded-2xl bg-[#11151E] border border-white/15 space-y-4">
            <h2 id="mic-consent-title" className="text-base font-semibold text-white">
              {language === 'ne' ? 'माइक्रोफोन प्रयोगको अनुमति' : 'Voice Dictation Consent'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {language === 'ne'
                ? 'बोलेर सन्देश लेख्न तपाईंको ब्राउजरको स्पीच सेवामा आवाज प्रशोधन हुन्छ। ठग Check सर्भरमा अडियो कहिल्यै पठाइँदैन वा सुरक्षित गरिँदैन।'
                : 'To transcribe your voice, your browser’s speech recognition service processes audio while dictation is active. Thaga Check never records, stores, or uploads audio files.'}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowMicConsentModal(false)}
                className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium bg-[#090B10] border border-white/15 text-slate-300 hover:text-white"
              >
                {language === 'ne' ? 'रद्द गर्नुहोस्' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmMicConsent}
                className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950"
              >
                {language === 'ne' ? 'म सहमत छु — सुरु गर्नुहोस्' : 'I Agree — Start Dictation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
