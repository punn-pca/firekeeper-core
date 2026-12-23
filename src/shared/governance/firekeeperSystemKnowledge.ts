export type FirekeeperSystemKnowledgeSection = { id: string; title: string; content: string; score: number; startLine: number; endLine: number };

function normalize(value: string): string { return String(value || '').toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim(); }

function tokenize(value: string): string[] {
  const normalized = normalize(value);
  const terms = new Set<string>();
  for (const token of normalized.split(/[^\p{L}\p{N}_]+/u)) if (token.length >= 2) terms.add(token);
  const compact = normalized.replace(/\s+/g, '');
  for (let i = 0; i < compact.length - 2; i++) terms.add(compact.slice(i, i + 3));
  return [...terms];
}

export function parseFirekeeperKnowledge(markdown: string): FirekeeperSystemKnowledgeSection[] {
  if (!markdown) return [];
  const matches = [...markdown.matchAll(/^##\s+(.+)$/gm)];
  const sections: FirekeeperSystemKnowledgeSection[] = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index || 0;
    const end = i + 1 < matches.length ? (matches[i + 1].index || markdown.length) : markdown.length;
    const content = markdown.slice(start, end).trim();
    const startLine = markdown.slice(0, start).split('\n').length;
    sections.push({ id: 'FK-SYS-' + (i + 1), title: matches[i][1].trim(), content, score: 0,
      startLine, endLine: startLine + content.split('\n').length - 1 });
  }
  return sections;
}

const SYSTEM_MARKERS = ['firekeeper', 'fire keeper', 'ไฟร์คีปเปอร์', 'ระบบนี้', 'ระบบ firekeeper', 'pca', 'punn predictive cognitive architecture', '12 stage', '12 ขั้นตอน', 'governance', 'human approval', 'decision gap', 'evidence before confidence', 'human agency', 'ai assists', 'humans decide'];

export function hasFirekeeperSystemIntent(query: string): boolean {
  const q = normalize(query);
  if (!q) return false;
  const hasIdentity = SYSTEM_MARKERS.some(marker => q.includes(normalize(marker)));
  if (!hasIdentity) return false;
  if (/fire\s*keeper|ไฟร์คีปเปอร์|pca|punn predictive cognitive architecture/i.test(q)) return true;
  return /(ระบบนี้|ระบบ firekeeper|firekeeper.*(?:คือ|ทำอะไร|ทำงาน|มีกี่|ต่าง|อย่างไร|ยังไง)|(?:คืออะไร|ทำอะไร|ทำงานอย่างไร|ทำงานยังไง|มีกี่ขั้น|มีอะไรบ้าง).*(firekeeper|ระบบนี้))/i.test(q);
}

export function rankFirekeeperSystemKnowledge(query: string, corpus: FirekeeperSystemKnowledgeSection[], limit = 4): { intent: boolean; sections: FirekeeperSystemKnowledgeSection[] } {
  const intent = hasFirekeeperSystemIntent(query);
  if (!intent) return { intent: false, sections: [] };
  const queryTerms = tokenize(query);
  const ranked = corpus.map(section => {
    const haystack = normalize(section.title + ' ' + section.content);
    let score = 0;
    for (const term of queryTerms) if (haystack.includes(term)) score += term.length >= 5 ? 2 : 0.5;
    const title = normalize(section.title);
    for (const marker of SYSTEM_MARKERS) if (qContains(query, marker) && title.includes(normalize(marker))) score += 8;
    if (/fire\s*keeper|ไฟร์คีปเปอร์/i.test(query) && /identity|firekeeper|core|system knowledge|pca/i.test(title)) score += 10;
    return { ...section, score };
  }).filter(section => section.score > 0).sort((a, b) => b.score - a.score);
  return { intent: true, sections: ranked.slice(0, Math.max(1, limit)) };
}

function qContains(query: string, marker: string): boolean { return normalize(query).includes(normalize(marker)); }

export function formatFirekeeperSystemKnowledge(sections: FirekeeperSystemKnowledgeSection[]): string {
  if (!sections.length) return '';
  return sections.map(section => '[' + section.id + '] ' + section.title + '\n' + section.content).join('\n\n---\n\n');
}

