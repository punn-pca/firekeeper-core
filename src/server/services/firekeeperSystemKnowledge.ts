import fs from 'fs';
import path from 'path';

import { parseFirekeeperKnowledge, rankFirekeeperSystemKnowledge, type FirekeeperSystemKnowledgeSection } from '../../shared/governance/firekeeperSystemKnowledge';
export { hasFirekeeperSystemIntent, formatFirekeeperSystemKnowledge } from '../../shared/governance/firekeeperSystemKnowledge';
export type { FirekeeperSystemKnowledgeSection } from '../../shared/governance/firekeeperSystemKnowledge';

let cache: string | null = null;
let sectionsCache: FirekeeperSystemKnowledgeSection[] | null = null;

function knowledgePath(): string { return path.join(process.cwd(), 'docs', 'FIREKEEPER_KNOWLEDGE_BASE.md'); }

function loadKnowledge(): string {
  if (cache !== null) return cache;
  try { cache = fs.readFileSync(knowledgePath(), 'utf8'); }
  catch (error) { console.warn('[Firekeeper System Knowledge] Could not load canonical knowledge base:', error); cache = ''; }
  return cache;
}

export function retrieveFirekeeperSystemKnowledge(query: string, limit = 4) {
  if (!sectionsCache) sectionsCache = parseFirekeeperKnowledge(loadKnowledge());
  return rankFirekeeperSystemKnowledge(query, sectionsCache, limit);
}

export function getFirekeeperSystemKnowledgePath(): string { return knowledgePath(); }