export interface RedactionResult {
  redactedText: string;
  redactedCount: number;
}

// Redacts sequences of 6+ digits (OTPs, PINs, account/card/phone numbers) as well as grouped 12-16 digit card numbers.
const CARD_GROUP_REGEX = /\b\d{4}(?:[- ]\d{4}){2,3}\b/g;
const LONG_DIGITS_REGEX = /\d{6,}/g;

export function redactSensitiveDigits(text: string): RedactionResult {
  let redactedCount = 0;

  let redactedText = text.replace(CARD_GROUP_REGEX, () => {
    redactedCount += 1;
    return '[REDACTED_NUMBER]';
  });

  redactedText = redactedText.replace(LONG_DIGITS_REGEX, () => {
    redactedCount += 1;
    return '[REDACTED_NUMBER]';
  });

  return { redactedText, redactedCount };
}
