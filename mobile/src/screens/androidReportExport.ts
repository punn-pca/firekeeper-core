const HTML_MIME = 'text/html';
const EXPORT_TYPE = 'FIREKEEPER_EXPORT_HTML_V1';
export const MAX_ANDROID_REPORT_MESSAGE_CHARS = 16 * 1024 * 1024;
const MAX_HTML_CHARS = 8 * 1024 * 1024;

export function isAndroidReportExportPage(rawUrl: string): boolean {
  // React Native's URL implementation does not expose a useful file: pathname.
  // Accept only the canonical bundled document or the production web origin.
  return /^file:\/\/\/android_asset\/web\/index\.html(?:[?#]|$)/.test(rawUrl)
    || /^https:\/\/firekeeper\.site(?:[/?#]|$)/.test(rawUrl);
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

export async function saveAndroidReportExport(
  report: AndroidReportExport,
  storage: {
    pickDirectory: () => Promise<string | null>;
    createFile: (directory: string, baseName: string, mime: string) => Promise<string>;
    write: (uri: string, contents: string) => Promise<void>;
    remove: (uri: string) => Promise<void>;
  },
): Promise<boolean> {
  const directory = await storage.pickDirectory();
  if (!directory) return false;
  const uri = await storage.createFile(directory, report.baseName, HTML_MIME);
  try {
    await storage.write(uri, report.html);
  } catch (error) {
    // Remove only the new empty/partial file from this attempted export.
    await storage.remove(uri).catch(() => {});
    throw error;
  }
  return true;
}
