export type RecordedSystemKnowledge = {
  route: 'INTERNAL_ONLY' | 'MIXED_EXTERNAL';
  count: number;
  ids: string[];
  revision: string;
  sha256: string;
};

/** Only project safe, request-scoped RAG metadata from an actual recorded stage. */
export function readRecordedSystemKnowledge(stage: unknown): RecordedSystemKnowledge | undefined {
  if (!stage || typeof stage !== 'object') return;
  const s = stage as { stage?: unknown; status?: unknown; output?: Record<string, unknown> };
  if (s.stage !== 'context_hydration' || s.status !== 'COMPLETED' || !s.output) return;
  const o = s.output;
  const route = o.system_knowledge_route;
  const revision = o.system_knowledge_revision;
  const sha256 = o.system_knowledge_sha256;
  if ((route !== 'INTERNAL_ONLY' && route !== 'MIXED_EXTERNAL') ||
      typeof revision !== 'string' || !/^[a-f0-9]{40}$/.test(revision) ||
      typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256) ||
      typeof o.system_knowledge_source_ids !== 'string' || o.system_knowledge_source_ids.length > 512 ||
      o.system_knowledge_runtime_status_verified !== false) return;
  const ids = o.system_knowledge_source_ids.split(',');
  if (ids.length !== o.system_knowledge_count || ids.length > 20 ||
      new Set(ids).size !== ids.length || !ids.every(id => /^FK-SYS-\d{1,2}-\d{1,2}$/.test(id))) return;
  return { route, count: ids.length, ids, revision, sha256 };
}

export function projectSystemKnowledgeTraceOutput(stage: unknown) {
  const knowledge = readRecordedSystemKnowledge(stage);
  return knowledge ? {
    system_knowledge_route: knowledge.route,
    system_knowledge_count: knowledge.count,
    system_knowledge_source_ids: knowledge.ids.join(','),
    system_knowledge_revision: knowledge.revision,
    system_knowledge_sha256: knowledge.sha256,
    system_knowledge_runtime_status_verified: false,
  } : {};
}
