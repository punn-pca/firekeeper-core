export const MAX_OCR_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_OCR_PIXELS = 12000000;
export async function extractImageText(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('รองรับ PNG, JPEG และ WebP');
  if (file.size > MAX_OCR_IMAGE_BYTES) throw new Error('รูปภาพต้องมีขนาดไม่เกิน 5 MB');
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > MAX_OCR_PIXELS) throw new Error('รูปภาพมีความละเอียดสูงเกินกำหนด');
  } finally { bitmap.close(); }
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(['tha', 'eng']);
  try {
    const result = await worker.recognize(file);
    const text = result.data.text.trim();
    if (!text) throw new Error('ไม่พบข้อความในรูปภาพ');
    if (text.length > 160000) throw new Error('ข้อความเกินขีดจำกัด');
    return text;
  } finally { await worker.terminate(); }
}
