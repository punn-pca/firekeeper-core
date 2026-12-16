import type { WorkerAppEnv } from '../types';

export async function retrieveRelevantDocumentChunks(
  db: WorkerAppEnv['Bindings']['DB'],
  userId: string,
  question: string,
): Promise<Array<{ docName: string; content: string }>> {
  const terms = question
    .toLowerCase()
    .split(/[\s,.;:!?()[\]{}"'`]+/)
    .filter((t) => t.length >= 3)
    .slice(0, 6);

  if (terms.length === 0) return [];

  const { results } = await db
    .prepare(
      `SELECT d.name AS docName, c.content AS content
       FROM document_chunks c
       JOIN document_resources d ON d.id = c.document_id
       WHERE c.user_id = ?
       ORDER BY d.created_at DESC, c.chunk_index ASC
       LIMIT 60`,
    )
    .bind(userId)
    .all<{ docName: string; content: string }>();

  const rows = results || [];
  return rows
    .map((row) => {
      const hay = `${row.docName} ${row.content}`.toLowerCase();
      const score = terms.reduce((acc, term) => acc + (hay.includes(term) ? 1 : 0), 0);
      return { ...row, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ docName, content }) => ({ docName, content }));
}

