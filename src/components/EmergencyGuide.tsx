import { PhoneCall, ShieldAlert, KeyRound, FileWarning } from 'lucide-react';
import { COPY, NEPAL_HELPLINES } from '../data/demos.ts';
import type { Language } from '../shared/types.ts';

interface EmergencyGuideProps {
  language: Language;
}

export function EmergencyGuide({ language }: EmergencyGuideProps) {
  const t = COPY[language];

  const steps =
    language === 'ne'
      ? [
          {
            icon: PhoneCall,
            title: '१. तुरुन्त बैंक वा वालेटको आधिकारिक हेल्पलाइनमा फोन गर्नुहोस्',
            body: 'तपाईंको खाता वा वालेट तुरुन्त रोक्का (Freeze) गर्न तल दिइएको आधिकारिक नम्बरमा सम्पर्क गर्नुहोस्। सन्देशभित्रको नम्बरमा कहिल्यै फोन नगर्नुहोस्।',
          },
          {
            icon: KeyRound,
            title: '२. सुरक्षित डिभाइसबाट MPIN, पासवर्ड र इमेल पासवर्ड बदल्नुहोस्',
            body: 'यदि शंकास्पद लिंकमा लगइन गर्नुभयो वा OTP दिनुभयो भने तुरुन्त eSewa/Khalti MPIN, मोबाइल बैंकिङ र इमेल पासवर्ड परिवर्तन गर्नुहोस्।',
          },
          {
            icon: FileWarning,
            title: '३. नेपाल प्रहरी साइबर ब्यूरोमा उजुरी दिनुहोस्',
            body: 'कारोबारको स्क्रिनसट, ठगी गर्नेको फोन नम्बर, खाता नम्बर र सन्देशको प्रमाण सुरक्षित राखी तुरुन्त भोटाहिटीस्थित साइबर ब्यूरो वा नजिकको प्रहरी कार्यालयमा रिपोर्ट गर्नुहोस्।',
          },
        ]
      : [
          {
            icon: PhoneCall,
            title: '1. Call your bank or wallet official helpline immediately',
            body: 'Ask them to freeze outgoing transfers or block your card right away. Always dial the number printed on your card or below—never any number from the scam message.',
          },
          {
            icon: KeyRound,
            title: '2. Change your MPIN, banking passwords, and email password',
            body: 'Use a clean device to reset your wallet MPIN, mobile banking password, and primary email password, and enable 2-step verification.',
          },
          {
            icon: FileWarning,
            title: '3. Report to Nepal Police Cyber Bureau',
            body: 'Keep screenshots of the chat, transaction ID, and phone numbers, then file an urgent complaint with Nepal Police Cyber Bureau (Bhotahity, Kathmandu) or your nearest police office.',
          },
        ];

  return (
    <section
      id="emergency"
      className="mt-10 p-6 sm:p-8 rounded-2xl bg-[#11151E] border border-rose-500/25 space-y-6"
    >
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg sm:text-xl font-semibold text-slate-100">{t.emergencyHeading}</h2>
          <p className="mt-1 text-sm text-slate-300 leading-relaxed">{t.emergencyIntro}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {steps.map((step, i) => {
          const Icon = step.icon;
          return (
            <div key={i} className="p-4 rounded-xl bg-[#090B10] border border-white/10 space-y-2">
              <Icon className="w-4 h-4 text-rose-400" />
              <h3 className="text-sm font-semibold text-slate-100">{step.title}</h3>
              <p className="text-xs text-slate-300 leading-relaxed">{step.body}</p>
            </div>
          );
        })}
      </div>

      <div className="pt-2">
        <h3 className="text-xs font-semibold text-slate-400 mb-3">
          {language === 'ne' ? 'आधिकारिक नेपाली हेल्पलाइन नम्बरहरू' : 'Official Nepal Helplines'}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {NEPAL_HELPLINES.map((item) => (
            <div
              key={item.org}
              className="p-3.5 rounded-lg bg-[#090B10] border border-white/10 space-y-1"
            >
              <div className="text-xs font-semibold text-slate-100">
                {language === 'ne' ? item.orgNe : item.org}
              </div>
              <div className="text-sm font-mono font-semibold text-sky-300 tabular-nums">
                {item.number}
              </div>
              <div className="text-[11px] text-slate-400">
                {language === 'ne' ? item.noteNe : item.noteEn}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
