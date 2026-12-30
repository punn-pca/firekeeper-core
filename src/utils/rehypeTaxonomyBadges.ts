import type { Element, Root, Text } from 'hast';
import { getTaxonomyMeta } from './taxonomyTokens';

const TAG = /(\[[A-Za-z][A-Za-z0-9 _-]*\])/g;
const EXACT_TAG = /^\[[A-Za-z][A-Za-z0-9 _-]*\]$/;

// Pure presentation transform: use the canonical palette without changing
// recorded text, raw Markdown, links, or code. ReactMarkdown still owns HTML
// and URL sanitization. Never derive HTML from a tag's text.
export function rehypeTaxonomyBadges() {
  return (tree: Root) => {
    function visit(parent: Root | Element): void {
      if (parent.type === 'element' && ['code', 'pre', 'script', 'style', 'textarea'].includes(parent.tagName)) return;
      for (let index = parent.children.length - 1; index >= 0; index--) {
        const child = parent.children[index];
        if (child.type === 'element') visit(child);
        if (child.type !== 'text') continue;
        const parts: Array<Text | Element> = child.value.split(TAG).filter(Boolean).map(part => {
          const meta = EXACT_TAG.test(part) ? getTaxonomyMeta(part) : null;
          return meta ? {
            type: 'element',
            tagName: 'span',
            properties: { className: [...meta.badgeClass.split(' '), 'fk-taxonomy-markdown-badge'] },
            children: [{ type: 'text', value: part }],
          } : { type: 'text', value: part };
        });
        if (parts.some(part => part.type === 'element')) parent.children.splice(index, 1, ...parts);
      }
    }
    visit(tree);
  };
}
