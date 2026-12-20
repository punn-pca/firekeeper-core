export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_PAGES = 100;
export const MAX_PDF_TEXT_LENGTH = 160000;

export async function extractPdfText(file: File): Promise<string> {
  if (file.size > MAX_PDF_BYTES) throw new Error('PDF ต้องมีขนาดไม่เกิน 10 MB');
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const doc = await task.promise;
    if (doc.numPages > MAX_PDF_PAGES) throw new Error('PDF ต้องมีไม่เกิน 100 หน้า');
    const pages: string[] = [];
    let length = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      try {
        const content = await page.getTextContent();
        const text = content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim();
        length += text.length;
        if (length > MAX_PDF_TEXT_LENGTH) throw new Error('ข้อความ PDF เกินขีดจำกัด กรุณาแบ่งไฟล์');
        if (text) pages.push(text);
      } finally { page.cleanup(); }
    }
    if (!pages.length) throw new Error('ไม่พบข้อความใน PDF อาจเป็นเอกสารสแกนที่ต้องใช้ OCR');
    return pages.join('\n\n');
  } finally { await task.destroy(); }
}
