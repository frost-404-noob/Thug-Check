export interface SanitizedImage {
  base64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  previewDataUrl: string;
  byteSize: number;
}

const MAX_CLIENT_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_DIMENSION = 1600;

/**
 * Re-encodes any uploaded screenshot via an offscreen HTMLCanvasElement.
 * This strips EXIF metadata (GPS, camera model, timestamps) and prevents
 * non-image payloads (e.g. disguised .exe or .svg) from being sent.
 */
export async function sanitizeImageFileViaCanvas(file: File): Promise<SanitizedImage> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Only PNG, JPEG, and WEBP screenshots are supported.');
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Selected file is too large. Please choose an image under 15 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file. It may be corrupted or invalid.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas rendering is unavailable in this browser.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const targetMime: 'image/png' | 'image/jpeg' | 'image/webp' =
      file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';

    let quality = 0.88;
    let dataUrl = canvas.toDataURL(targetMime, quality);
    let base64 = dataUrl.split(',')[1] ?? '';
    let byteSize = Math.floor((base64.length * 3) / 4);

    // If PNG is over 4 MB, fall back to JPEG and iteratively lower quality to stay under 4 MB.
    let activeMime: 'image/png' | 'image/jpeg' | 'image/webp' = targetMime;
    if (byteSize > MAX_CLIENT_IMAGE_BYTES) {
      activeMime = 'image/jpeg';
      while (quality >= 0.45 && byteSize > MAX_CLIENT_IMAGE_BYTES) {
        dataUrl = canvas.toDataURL(activeMime, quality);
        base64 = dataUrl.split(',')[1] ?? '';
        byteSize = Math.floor((base64.length * 3) / 4);
        quality -= 0.12;
      }
    }

    if (byteSize > MAX_CLIENT_IMAGE_BYTES || base64.length === 0) {
      throw new Error('Screenshot remains larger than 4 MB after compression. Please crop and retry.');
    }

    return {
      base64,
      mimeType: activeMime,
      previewDataUrl: dataUrl,
      byteSize,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
