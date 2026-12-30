type AndroidReportBridge = {
  __FIREKEEPER_ANDROID_EXPORT_V1__?: boolean;
  __FIREKEEPER_ANDROID_TEXT_EXPORT_V1__?: boolean;
  ReactNativeWebView?: { postMessage?: (message: string) => void };
};

export function requestAndroidReportExport(
  filename: string,
  html: string,
  bridge: AndroidReportBridge | undefined = typeof window === 'undefined' ? undefined : window as Window & AndroidReportBridge,
): boolean {
  if (bridge?.__FIREKEEPER_ANDROID_EXPORT_V1__ !== true
      || typeof bridge.ReactNativeWebView?.postMessage !== 'function') return false;

  try {
    bridge.ReactNativeWebView.postMessage(JSON.stringify({ type: 'FIREKEEPER_EXPORT_HTML_V1', filename, html }));
    return true;
  } catch {
    return false;
  }
}

/** Older APKs only understand the established HTML/JSON contracts. */
export class AndroidTextReportUnavailable extends Error {}
export function requestAndroidTextReportExport(
  filename: string, content: string, format: 'md' | 'txt',
  bridge: AndroidReportBridge | undefined = typeof window === 'undefined' ? undefined : window as Window & AndroidReportBridge,
): boolean {
  if (bridge?.__FIREKEEPER_ANDROID_TEXT_EXPORT_V1__ !== true) {
    if (bridge?.__FIREKEEPER_ANDROID_EXPORT_V1__ === true || bridge?.ReactNativeWebView) throw new AndroidTextReportUnavailable();
    return false;
  }
  if (typeof bridge.ReactNativeWebView?.postMessage !== 'function') throw new AndroidTextReportUnavailable();
  try {
    bridge.ReactNativeWebView.postMessage(JSON.stringify({ type: 'FIREKEEPER_EXPORT_TEXT_V1', filename, content, format }));
    return true;
  } catch { throw new AndroidTextReportUnavailable(); }
}
