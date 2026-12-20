import { Hono } from 'hono';
import JSZip from 'jszip';
import { isoNow } from '../lib/db';
import { requireAuth } from '../middleware/auth';
import type { WorkerAppEnv } from '../types';

const CHUNK_SIZE = 1600;
const CHUNK_OVERLAP = 200;
const MAX_CHUNKS_PER_DOC = 120;

function splitTextIntoChunks(rawText: string): string[] {
  const clean = rawText.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length && chunks.length < MAX_CHUNKS_PER_DOC) {
    const end = Math.min(clean.length, start + CHUNK_SIZE);
    chunks.push(clean.slice(start, end));
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - CHUNK_OVERLAP);
  }
  return chunks;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 3.5));
}

function decodeBase64ToBytes(raw: string): Uint8Array {
  const clean = raw.includes(',') ? raw.split(',')[1] : raw;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function extractTextFromBytes(bytes: Uint8Array, mimeType: string, filename: string): Promise<string> {
  const lower = filename.toLowerCase();
  if (mimeType.includes('wordprocessingml') || lower.endsWith('.docx')) {
    try {
      const zip = await JSZip.loadAsync(bytes);
      const xml = await zip.file('word/document.xml')?.async('string');
      if (xml) {
        return xml
          .replace(/<w:p[^>]*>/g, '\n')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      }
    } catch {}
    return '';
  }

  if (
    mimeType.startsWith('text/') ||
    mimeType.includes('json') ||
    mimeType.includes('csv') ||
    mimeType.includes('markdown') ||
    /\.(txt|md|markdown|json|csv|yaml|yml|log)$/.test(lower)
  ) {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }

  return '';
}

export const documentRoutes = new Hono<WorkerAppEnv>();

documentRoutes.get('/api/document-resources', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const { results } = await c.env.DB.prepare(
    `SELECT id, name, mime_type AS mimeType, size_bytes AS sizeBytes, chunk_count AS chunkCount,
            metadata_json AS metadataJson, created_at AS createdAt, updated_at AS updatedAt
     FROM document_resources
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT 100`,
  )
    .bind(user.userId)
    .all();

  const resources = (results || []).map((row: any) => {
    let metadata: Record<string, unknown> = {};
    if (row.metadataJson) {
      try {
        metadata = JSON.parse(row.metadataJson);
      } catch {}
    }
    return {
      id: row.id,
      filename: row.name,
      name: row.name,
      title: row.name,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      chunkCount: row.chunkCount,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      kind: metadata.kind || 'document',
      authorityScore: typeof metadata.authorityScore === 'number' ? metadata.authorityScore : 0.8,
      ...metadata,
    };
  });

  return c.json({ resources });
});

documentRoutes.post('/api/document-resources', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const body = await c.req.json<{
    attachment?: { name?: string; type?: string; size?: number; base64?: string; textContent?: string };
    name?: string;
    filename?: string;
    title?: string;
    mimeType?: string;
    type?: string;
    content?: string;
    textContent?: string;
    dataBase64?: string;
    kind?: string;
    category?: string;
    authorityScore?: number;
  }>().catch(() => null);

  if (!body) {
    return c.json({ error: 'INVALID_REQUEST_BODY' }, 400);
  }

  const att = body.attachment;
  const name = String(att?.name || body.filename || body.name || body.title || 'Untitled Document')
    .trim()
    .slice(0, 200);
  const mimeType = String(att?.type || body.mimeType || body.type || 'text/plain')
    .trim()
    .slice(0, 128);
  const kind = String(body.kind || body.category || 'internal_document').slice(0, 64);
  const authorityScore =
    typeof body.authorityScore === 'number' && Number.isFinite(body.authorityScore)
      ? Math.max(0, Math.min(1, body.authorityScore))
      : 0.8;

  const docId = `doc_${crypto.randomUUID().replace(/-/g, '')}`;
  const r2Key = `uploads/${user.userId}/${docId}`;
  const now = isoNow();

  const rawBase64 = att?.base64 || body.dataBase64;
  let extractedText = String(att?.textContent || body.textContent || body.content || '').trim();
  const extractionSource = extractedText ? 'CLIENT_SUPPLIED' : 'SERVER_EXTRACTED';
  let sizeBytes = 0;
  let originalBytes: Uint8Array;

  if (rawBase64 && typeof rawBase64 === 'string') {
    const bytes = decodeBase64ToBytes(rawBase64);
    sizeBytes = bytes.byteLength;
    originalBytes = bytes;
    if (!extractedText) {
      extractedText = await extractTextFromBytes(bytes, mimeType, name);
    }
  } else {
    const encoded = new TextEncoder().encode(extractedText);
    sizeBytes = encoded.byteLength;
    originalBytes = encoded;
  }

  const chunks = splitTextIntoChunks(extractedText);
  if (chunks.length === 0) {
    return c.json({ error: 'DOCUMENT_TEXT_UNAVAILABLE', message: 'ไม่พบข้อความที่สามารถจัดทำดัชนีได้ กรุณาใช้ DOCX, TXT หรือ Markdown ที่มีข้อความ' }, 422);
  }
  if (c.env.BUCKET) {
    await c.env.BUCKET.put(r2Key, originalBytes, {
      httpMetadata: { contentType: mimeType },
      customMetadata: { userId: user.userId, name, kind },
    });
  }
  const metadataJson = JSON.stringify({
    kind,
    category: kind,
    authorityScore,
    extractionSource,
    verificationStatus: 'UNVERIFIED',
    storage: c.env.BUCKET ? 'cloudflare-r2' : 'cloudflare-d1',
  });

  const statements = [
    c.env.DB.prepare(
      `INSERT INTO document_resources (id, user_id, name, mime_type, size_bytes, r2_key, chunk_count, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(docId, user.userId, name, mimeType, sizeBytes, r2Key, chunks.length, metadataJson, now, now),
    ...chunks.map((chunk, idx) =>
      c.env.DB.prepare(
        `INSERT INTO document_chunks (id, document_id, user_id, chunk_index, content, tokens, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(`${docId}_c${idx}`, docId, user.userId, idx, chunk, estimateTokens(chunk), now),
    ),
  ];

  await c.env.DB.batch(statements);

  return c.json(
    {
      success: true,
      resource: {
        id: docId,
        filename: name,
        name,
        title: name,
        mimeType,
        sizeBytes,
        chunkCount: chunks.length,
        kind,
        authorityScore,
        extractionSource,
        verificationStatus: 'UNVERIFIED',
        createdAt: now,
        updatedAt: now,
      },
    },
    201,
  );
});

documentRoutes.delete('/api/document-resources/:documentId', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const documentId = c.req.param('documentId');

  const existing = await c.env.DB.prepare(
    'SELECT id, user_id, r2_key FROM document_resources WHERE id = ? LIMIT 1',
  )
    .bind(documentId)
    .first<{ id: string; user_id: string; r2_key: string }>();

  if (!existing) {
    return c.json({ error: 'Not Found' }, 404);
  }
  if (existing.user_id !== user.userId) {
    return c.json({ error: 'Forbidden' }, 403);
  }

  if (c.env.BUCKET && existing.r2_key) {
    await c.env.BUCKET.delete(existing.r2_key);
  }
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM document_chunks WHERE document_id = ? AND user_id = ?').bind(documentId, user.userId),
    c.env.DB.prepare('DELETE FROM document_resources WHERE id = ? AND user_id = ?').bind(documentId, user.userId),
  ]);

  return c.json({ success: true });
});
