import { isTrustedNavigation } from './trustedNavigation';

const HTML_MIME = 'text/html';
const EXPORT_TYPE = 'FIREKEEPER_EXPORT_HTML_V1';
export const MAX_ANDROID_REPORT_MESSAGE_CHARS = 16 * 1024 * 1024;
const MAX_HTML_CHARS = 8 * 1024 * 1024;
const MAX_JSON_CHARS = 8 * 1024 * 1024;
const TRACE_JSON_MIME = 'application/json';

export function isAndroidReportExportPage(rawUrl: string): boolean {
  return isTrustedNavigation(rawUrl);
}

export function parseAndroidReportExport(sourceUrl: string, value: unknown) {
  if (!isAndroidReportExportPage(sourceUrl) || !value || typeof value !== 'object') return null;
  const { type, filename, html } = value as Record<string, unknown>;
  if (type !== EXPORT_TYPE || typeof filename !== 'string' || typeof html !== 'string'
      || html.length === 0 || html.length > MAX_HTML_CHARS) return null;

  // SAF adds the extension associated with the fixed MIME type.
  const baseName = filename.replace(/\.html$/i, '').normalize('NFC')
    .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '-').trim().slice(0, 96).trim();
  return { baseName: baseName || 'FIRE-KEEPER-Report', html };
}

export type AndroidReportExport = NonNullable<ReturnType<typeof parseAndroidReportExport>>;

type ExportStorage = {
  pickDirectory: () => Promise<string | null>;
  createFile: (directory: string, baseName: string, mime: string) => Promise<string>;
  write: (uri: string, contents: string) => Promise<void>;
  remove: (uri: string) => Promise<void>;
};

/** A distinct message and fixed MIME; the original serialized Trace is never rewritten. */
export function parseAndroidTraceJsonExport(sourceUrl: string, value: unknown) {
  if (!isAndroidReportExportPage(sourceUrl) || !value || typeof value !== 'object') return null;
  const { type, filename, json } = value as Record<string, unknown>;
  if (type !== 'FIREKEEPER_EXPORT_TRACE_JSON_V1' || typeof filename !== 'string'
      || typeof json !== 'string' || json.length === 0 || json.length > MAX_JSON_CHARS) return null;
  try {
    const envelope = JSON.parse(json);
    if (envelope?.export_schema !== 'FIRE_KEEPER_TRACE_EXPORT_V1'
        || !['RECORDED_EXECUTION_TRACE', 'RECONSTRUCTED_FROM_ANSWER'].includes(envelope.trace_origin)
        || typeof envelope.runtime_stages_present !== 'boolean'
        || !envelope.trace || typeof envelope.trace.execution_id !== 'string') return null;
    const executionId = envelope.trace.execution_id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'unknown';
    const baseName = `FIRE_KEEPER_Execution_Trace_${executionId}`;
    // SAF chooses the extension from the fixed MIME, not from an arbitrary message filename.
    if (filename !== baseName + '.json') return null;
    return { baseName, json };
  } catch {
    return null;
  }
}

export type AndroidTraceJsonExport = NonNullable<ReturnType<typeof parseAndroidTraceJsonExport>>;

async function saveExport(baseName: string, content: string, mime: string, storage: ExportStorage): Promise<boolean> {
  const directory = await storage.pickDirectory();
  if (!directory) return false;
  const uri = await storage.createFile(directory, baseName, mime);
  try {
    await storage.write(uri, content);
  } catch (error) {
    // Remove only the new empty/partial file from this attempted export.
    await storage.remove(uri).catch(() => {});
    throw error;
  }
  return true;
}

export function saveAndroidReportExport(report: AndroidReportExport, storage: ExportStorage): Promise<boolean> {
  return saveExport(report.baseName, report.html, HTML_MIME, storage);
}

export function saveAndroidTraceJsonExport(report: AndroidTraceJsonExport, storage: ExportStorage): Promise<boolean> {
  return saveExport(report.baseName, report.json, TRACE_JSON_MIME, storage);
}

/** Plain-text report contract: only allow the two fixed formats and matching names. */
export function parseAndroidTextReportExport(sourceUrl: string, value: unknown) {
  if (!isAndroidReportExportPage(sourceUrl) || !value || typeof value !== 'object') return null;
  const { type, filename, content, format } = value as Record<string, unknown>;
  if (type !== 'FIREKEEPER_EXPORT_TEXT_V1' || (format !== 'md' && format !== 'txt')
      || typeof filename !== 'string' || !filename.endsWith('.' + format)
      || typeof content !== 'string' || !content.length || content.length > MAX_HTML_CHARS) return null;
  const baseName = filename.slice(0, -(format.length + 1));
  if (!/^FIRE-KEEPER-[\p{L}\p{N}\p{M}_-]+$/u.test(baseName) || baseName.length > 96) return null;
  return { baseName, content, format, mime: format === 'md' ? 'text/markdown' : 'text/plain' };
}
export type AndroidTextReportExport = NonNullable<ReturnType<typeof parseAndroidTextReportExport>>;
export function saveAndroidTextReportExport(report: AndroidTextReportExport, storage: ExportStorage): Promise<boolean> {
  return saveExport(report.baseName + '.' + report.format, report.content, report.mime, storage);
}
