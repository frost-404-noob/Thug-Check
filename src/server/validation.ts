export const MAX_TEXT_LENGTH = 5000;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export class InputValidationError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'INVALID_INPUT') {
    super(message);
    this.name = 'InputValidationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

// Strip ASCII/Unicode control chars and bidirectional/zero-width obfuscation chars, keeping \n, \r, \t.
const CONTROL_CHAR_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]/g;

export function normalizeAndValidateText(input: unknown): string {
  if (input === undefined || input === null) {
    return '';
  }
  if (typeof input !== 'string') {
    throw new InputValidationError('Message text must be a string.', 400, 'INVALID_TEXT_TYPE');
  }

  const normalized = input.normalize('NFKC').replace(CONTROL_CHAR_REGEX, '');
  if (normalized.length > MAX_TEXT_LENGTH) {
    throw new InputValidationError(
      `Message text exceeds maximum limit of ${MAX_TEXT_LENGTH} characters.`,
      400,
      'TEXT_TOO_LONG'
    );
  }
  return normalized;
}

function detectImageMagicMime(buffer: Buffer): AllowedImageMime | null {
  if (buffer.length >= 8) {
    const isPng =
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a;
    if (isPng) return 'image/png';
  }

  if (buffer.length >= 3) {
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (isJpeg) return 'image/jpeg';
  }

  if (buffer.length >= 12) {
    const riff = buffer.subarray(0, 4).toString('ascii') === 'RIFF';
    const webp = buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    if (riff && webp) return 'image/webp';
  }

  return null;
}

export function validateImagePayload(
  base64: unknown,
  declaredMime: unknown
): { buffer: Buffer; mimeType: AllowedImageMime } {
  if (typeof base64 !== 'string' || base64.trim().length === 0) {
    throw new InputValidationError('Screenshot data must be a non-empty base64 string.', 400, 'INVALID_IMAGE_DATA');
  }

  let cleanBase64 = base64.trim();
  const dataUriMatch = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(cleanBase64);
  if (cleanBase64.startsWith('data:')) {
    if (!dataUriMatch) {
      throw new InputValidationError('Unsupported data URI image format.', 400, 'UNSUPPORTED_IMAGE_FORMAT');
    }
    cleanBase64 = dataUriMatch[2];
  }

  cleanBase64 = cleanBase64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleanBase64) || cleanBase64.length % 4 !== 0) {
    throw new InputValidationError('Invalid base64 encoding.', 400, 'INVALID_BASE64');
  }

  // Quick pre-decode upper bound check to prevent excessive memory allocation
  const estimatedBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (estimatedBytes > MAX_IMAGE_BYTES + 4) {
    throw new InputValidationError('Screenshot exceeds 4 MB size limit.', 400, 'IMAGE_TOO_LARGE');
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    throw new InputValidationError('Empty screenshot payload.', 400, 'EMPTY_IMAGE');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new InputValidationError('Screenshot exceeds 4 MB size limit.', 400, 'IMAGE_TOO_LARGE');
  }

  const detectedMime = detectImageMagicMime(buffer);
  if (!detectedMime) {
    throw new InputValidationError(
      'Unsupported image signature: only PNG, JPEG, and WEBP magic bytes are permitted.',
      400,
      'INVALID_IMAGE_SIGNATURE'
    );
  }

  if (
    declaredMime !== undefined &&
    declaredMime !== null &&
    (typeof declaredMime !== 'string' || declaredMime !== detectedMime)
  ) {
    throw new InputValidationError(
      'Image MIME type does not match verified magic-byte signature.',
      400,
      'MIME_SIGNATURE_MISMATCH'
    );
  }

  return { buffer, mimeType: detectedMime };
}
