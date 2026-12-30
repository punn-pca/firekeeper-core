/**
 * Convert Markdown chat content to readable plain text for clipboard sharing.
 * The original Markdown remains unchanged for rendering, storage and publishing.
 */
export function markdownToPlainText(markdown: string): string {
  if (!markdown) return '';

  const codeBlocks: string[] = [];
  let text = markdown.replace(/(^|\n)(\x60\x60\x60|~~~)[^\n]*\n([\s\S]*?)\n\2[ \t]*(?=\n|$)/g,
    (_match, prefix: string, _fence: string, code: string) => {
      const index = codeBlocks.push(code) - 1;
      return prefix + '\u0000CODE' + index + '\u0000';
    });

  const inlineCode: string[] = [];
  text = text.replace(/\x60([^\x60\n]+)\x60/g, (_match, code: string) => {
    const index = inlineCode.push(code) - 1;
    return '\u0000INLINE' + index + '\u0000';
  });

  text = text
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt: string) => alt || '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)(?:\s+["'][^)]*["'])?\)/g, '$1 ($2)')
    .replace(/^\s{0,3}#{1,6}[ \t]+/gm, '')
    .replace(/^\s{0,3}(?:\*\s*){3,}$|^\s{0,3}(?:-\s*){3,}$|^\s{0,3}(?:_\s*){3,}$/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^(\s*)[-+*]\s+/gm, '$1• ')
    .replace(/^(\s*)\d+[.)]\s+/gm, '$1• ')
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, '')
    .replace(/\|/g, '  |  ')
    .replace(/<\/?u>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:strong|b|em|i|del|s)>/gi, '')
    .replace(/<\/?[^>]+>/g, '')
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '$1')
    .replace(/(?<![\p{L}\p{N}\p{M}_])__(?=\S)([^\n]*?\S)__(?![\p{L}\p{N}\p{M}_])/gu, '$1')
    .replace(/\*(?=\S)([^*\n]*?\S)\*/g, '$1')
    .replace(/(?<![\p{L}\p{N}\p{M}_])_(?=\S)([^_\n]*?\S)_(?![\p{L}\p{N}\p{M}_])/gu, '$1')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '$1')
    .replace(/\\([\\*_{}\[\]()#+\-.!>])/g, '$1')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  text = text.replace(/\u0000INLINE(\d+)\u0000/g, (_match, index: string) => inlineCode[Number(index)] ?? '');
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_match, index: string) => codeBlocks[Number(index)] ?? '');
  return text;
}
