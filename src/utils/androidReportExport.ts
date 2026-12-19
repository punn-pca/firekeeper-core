type AndroidReportBridge = {
  __FIREKEEPER_ANDROID_EXPORT_V1__?: boolean;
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
