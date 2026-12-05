import type { Language } from '../shared/types.ts';

export interface DemoMessage {
  id: string;
  labelEn: string;
  labelNe: string;
  channel: string;
  text: string;
}

export const DEMO_MESSAGES: DemoMessage[] = [
  {
    id: 'esewa-kyc',
    labelEn: 'Fake eSewa KYC',
    labelNe: 'नक्कली eSewa KYC',
    channel: 'SMS',
    text: 'ALERT: Your eSewa wallet will be suspended within 24 hours due to incomplete KYC. Update your MPIN and verify OTP immediately at https://esewa-kyc-update.xyz/verify or call 9800001122.',
  },
  {
    id: 'lottery-25-lakh',
    labelEn: 'Won Rs. 25 Lakh',
    labelNe: '२५ लाख लटरी ठगी',
    channel: 'WhatsApp',
    text: 'CONGRATULATIONS! Your WhatsApp number won Rs. 25,00,000 in KBC & Ncell Lucky Draw 2026! To release prize money today, send Rs. 4,500 tax processing fee via IME Pay and submit details at https://bit.ly/25lakh-claim',
  },
  {
    id: 'ncell-bonus',
    labelEn: 'Fake Ncell Bonus',
    labelNe: 'नक्कली Ncell बोनस',
    channel: 'SMS',
    text: 'Ncell Special Gift: You are selected for 50GB Free Data + Rs. 5,000 bonus balance! Claim before midnight at https://ncell-bonus.top/claim and confirm your 6-digit OTP code.',
  },
  {
    id: 'foreign-job',
    labelEn: 'Fake Foreign-Job Fee',
    labelNe: 'वैदेशिक रोजगारी ठगी',
    channel: 'WhatsApp',
    text: 'URGENT DUBAI VISA APPROVED! Supermarket Helper salary NPR 1,45,000/month with free food & room. Only 2 seats left! Pay Rs. 25,000 medical & ticket advance fee today via eSewa 9812345678 to lock your flight.',
  },
  {
    id: 'genuine-bank',
    labelEn: 'Genuine Bank Alert',
    labelNe: 'वास्तविक बैंक सूचना',
    channel: 'Bank SMS',
    text: 'Dear Valued Customer, NPR 2,500.00 has been debited from A/C XX8910 via QR Payment on 2026-12-04. Never share your OTP or PIN with anyone. If unauthorized, call Nabil Bank at 01-5970015 or check the official nBank app.',
  },
];

export interface HelplineItem {
  org: string;
  orgNe: string;
  number: string;
  noteEn: string;
  noteNe: string;
}

export const NEPAL_HELPLINES: HelplineItem[] = [
  {
    org: 'Nepal Police Cyber Bureau',
    orgNe: 'नेपाल प्रहरी साइबर ब्यूरो',
    number: '01-5319044 / 9851286770',
    noteEn: 'Bhotahity, Kathmandu · cyberbureau@nepalpolice.gov.np',
    noteNe: 'भोटाहिटी, काठमाडौं · cyberbureau@nepalpolice.gov.np',
  },
  {
    org: 'eSewa Support',
    orgNe: 'eSewa सहायता केन्द्र',
    number: '1660-01-02121',
    noteEn: 'Toll-free official wallet support',
    noteNe: 'निःशुल्क आधिकारिक वालेट हेल्पलाइन',
  },
  {
    org: 'Khalti Support',
    orgNe: 'Khalti सहायता केन्द्र',
    number: '01-5970017 / 1660-01-58888',
    noteEn: 'Official digital wallet helpline',
    noteNe: 'आधिकारिक डिजिटल वालेट हेल्पलाइन',
  },
  {
    org: 'IME Pay / ConnectIPS',
    orgNe: 'IME Pay / ConnectIPS',
    number: '1660-01-61616 / 01-5970065',
    noteEn: 'Call before approving unknown transactions',
    noteNe: 'अज्ञात कारोबार हुनुअघि नै सम्पर्क गर्नुहोस्',
  },
];

export const COPY: Record<
  Language,
  {
    navAnalyze: string;
    navEmergency: string;
    navPrivacy: string;
    heroTitle: string;
    heroSubtitle: string;
    otpWarning: string;
    privacyNotice: string;
    pasteLabel: string;
    pastePlaceholder: string;
    demoHeading: string;
    uploadScreenshot: string;
    uploadHint: string;
    exifStripped: string;
    removeImage: string;
    dictateCall: string;
    stopDictation: string;
    analyzeCta: string;
    analyzing: string;
    clearInput: string;
    emptyTitle: string;
    emptyDesc: string;
    scamMeterTitle: string;
    scamDnaTitle: string;
    xrayTitle: string;
    linkAutopsyTitle: string;
    noLinksFound: string;
    parentsModeTitle: string;
    parentsModeToggle: string;
    actionStepsTitle: string;
    emergencyBtn: string;
    emergencyHeading: string;
    emergencyIntro: string;
    whatsappCardTitle: string;
    copyWarning: string;
    copied: string;
    downloadCard: string;
    optInLabel: string;
    optInDesc: string;
    clearAllData: string;
    historyEmpty: string;
    footerNote: string;
    redactedNotice: (count: number) => string;
  }
> = {
  en: {
    navAnalyze: 'Analyzer',
    navEmergency: 'Emergency Plan',
    navPrivacy: 'Privacy',
    heroTitle: 'Verify suspicious messages before you tap or pay',
    heroSubtitle:
      'Built for Nepal. Paste an SMS, WhatsApp, or email, upload a screenshot, or dictate a suspicious phone call to uncover scam tactics in seconds.',
    otpWarning: 'Never paste your real OTP, PIN, or password.',
    privacyNotice:
      'Privacy notice: Messages and screenshots are processed in memory only. Sequences of 6+ digits are masked before AI analysis, and zero content is saved or logged on our servers.',
    pasteLabel: 'Suspicious message or call transcript',
    pastePlaceholder:
      'Paste SMS, WhatsApp message, email, or call details here (max 5,000 characters)...',
    demoHeading: 'Try 5 Nepal scam & genuine examples',
    uploadScreenshot: 'Upload screenshot',
    uploadHint: 'PNG, JPEG, or WEBP up to 4 MB · EXIF metadata stripped locally before upload',
    exifStripped: 'EXIF metadata stripped locally',
    removeImage: 'Remove',
    dictateCall: 'Dictate call',
    stopDictation: 'Stop dictation',
    analyzeCta: 'Check for scam',
    analyzing: 'Analyzing safely...',
    clearInput: 'Clear',
    emptyTitle: 'Ready to inspect a message or screenshot',
    emptyDesc:
      'Choose one of the 5 demo messages on the left or paste your own suspicious text to inspect manipulation tactics, defanged links, and family-friendly safety advice.',
    scamMeterTitle: 'Scam Risk Score',
    scamDnaTitle: 'Scam DNA & Manipulation Tactics',
    xrayTitle: 'X-Ray Message Highlights',
    linkAutopsyTitle: 'Link Autopsy (Defanged · Never Fetched)',
    noLinksFound: 'No URLs or domain links detected in this message.',
    parentsModeTitle: 'Explain to My Parents (Simple Nepali)',
    parentsModeToggle: 'Show English version',
    actionStepsTitle: 'Recommended 3-Step Action Plan',
    emergencyBtn: 'I already clicked or shared my OTP',
    emergencyHeading: 'Emergency Plan: If you already clicked or shared an OTP',
    emergencyIntro:
      'Stay calm and act within minutes. Follow these steps in order to protect your bank account, mobile wallet, and identity.',
    whatsappCardTitle: 'WhatsApp Family Warning Card',
    copyWarning: 'Copy warning text',
    copied: 'Copied',
    downloadCard: 'Download PNG card',
    optInLabel: 'Save local check summary (opt-in)',
    optInDesc:
      'Stores only score, verdict, and timestamp in your browser. Message text and screenshots are never saved.',
    clearAllData: 'Clear all data',
    historyEmpty: 'No local summaries saved.',
    footerNote: 'AI can make mistakes. When in doubt, call your bank or wallet’s official number directly.',
    redactedNotice: (count) =>
      `${count} long number sequence(s) were automatically masked before AI analysis for your privacy.`,
  },
  ne: {
    navAnalyze: 'जाँच गर्नुहोस्',
    navEmergency: 'आपतकालीन योजना',
    navPrivacy: 'गोपनीयता',
    heroTitle: 'लिंक थिच्नु वा पैसा पठाउनु अघि शंकास्पद सन्देश जाँच गर्नुहोस्',
    heroSubtitle:
      'नेपालका लागि बनाइएको। शंकास्पद SMS, WhatsApp, इमेल पेस्ट गर्नुहोस्, स्क्रिनसट अपलोड गर्नुहोस् वा फोन कलको कुरा बोलेर केही सेकेन्डमै ठगी पत्ता लगाउनुहोस्।',
    otpWarning: 'आफ्नो वास्तविक OTP, PIN वा पासवर्ड कहिल्यै नराख्नुहोस्।',
    privacyNotice:
      'गोपनीयता सूचना: सन्देश र स्क्रिनसट मेमोरीमा मात्र जाँचिन्छन्। ६+ अंकका संख्याहरू AI मा पठाउनुअघि नै लुकाइन्छन् र सर्भरमा कुनै सामग्री सुरक्षित गरिँदैन।',
    pasteLabel: 'शंकास्पद सन्देश वा फोन कलको विवरण',
    pastePlaceholder:
      'SMS, WhatsApp सन्देश, इमेल वा फोन कलको कुरा यहाँ राख्नुहोस् (अधिकतम ५,००० अक्षर)...',
    demoHeading: 'नेपालका ५ नमुना सन्देश परीक्षण गर्नुहोस्',
    uploadScreenshot: 'स्क्रिनसट अपलोड',
    uploadHint: 'PNG, JPEG, वा WEBP (अधिकतम ४ MB) · EXIF विवरण ब्राउजरमै हटाइन्छ',
    exifStripped: 'EXIF विवरण स्थानीय रूपमै हटाइयो',
    removeImage: 'हटाउनुहोस्',
    dictateCall: 'कल बोलेर लेख्नुहोस्',
    stopDictation: 'बोल्न रोक्नुहोस्',
    analyzeCta: 'ठगी जाँच गर्नुहोस्',
    analyzing: 'सुरक्षित जाँच हुँदैछ...',
    clearInput: 'मेटाउनुहोस्',
    emptyTitle: 'सन्देश वा स्क्रिनसट जाँच गर्न तयार',
    emptyDesc:
      'बायाँतिरका ५ नमुना सन्देश छान्नुहोस् वा आफूसँग आएको शंकास्पद सन्देश राखेर ठगी तरिका, सुरक्षित पारिएको लिंक र सरल नेपाली सल्लाह हेर्नुहोस्।',
    scamMeterTitle: 'ठगी जोखिम अंक',
    scamDnaTitle: 'ठगी DNA र झुक्याउने तरिका',
    xrayTitle: 'एक्स-रे सन्देश हाइलाइट',
    linkAutopsyTitle: 'लिंक परीक्षण (निष्क्रिय पारिएको · कहिल्यै नखोलिने)',
    noLinksFound: 'यस सन्देशमा कुनै वेबसाइट लिंक फेला परेन।',
    parentsModeTitle: 'सरल नेपालीमा बुझाउनुहोस्',
    parentsModeToggle: 'अंग्रेजी संस्करण हेर्नुहोस्',
    actionStepsTitle: 'अपनाउनुपर्ने ३ सुरक्षित कदम',
    emergencyBtn: 'मैले लिंक थिचेँ वा OTP दिइसकेँ',
    emergencyHeading: 'आपतकालीन योजना: यदि लिंक थिच्नुभयो वा OTP दिनुभयो भने',
    emergencyIntro:
      'नआत्तिनुहोस् र तुरुन्त यी कदम चाल्नुहोस्। छिटो कदमले तपाईंको बैंक खाता र वालेट सुरक्षित राख्न मद्दत गर्छ।',
    whatsappCardTitle: 'WhatsApp परिवार चेतावनी कार्ड',
    copyWarning: 'चेतावनी सन्देश कपी',
    copied: 'कपी भयो',
    downloadCard: 'PNG कार्ड डाउनलोड',
    optInLabel: 'ब्राउजरमा नतिजा मात्र सुरक्षित राख्नुहोस् (ऐच्छिक)',
    optInDesc:
      'अंक, नतिजा र समय मात्र राखिन्छ। सन्देश वा स्क्रिनसट कहिल्यै सुरक्षित हुँदैन।',
    clearAllData: 'सबै डेटा मेटाउनुहोस्',
    historyEmpty: 'कुनै नतिजा सुरक्षित छैन।',
    footerNote:
      'AI ले गल्ती गर्न सक्छ। शंका लागेमा आफ्नो बैंक वा वालेटको आधिकारिक नम्बरमा सिधै फोन गर्नुहोस्।',
    redactedNotice: (count) =>
      `तपाईंको गोपनीयताका लागि ${count} वटा लामो संख्या AI मा पठाउनुअघि नै लुकाइयो।`,
  },
};
