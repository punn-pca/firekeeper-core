/** The privileged WebView uses only the canonical hosted FIRE KEEPER origin. */
export function isTrustedNavigation(rawUrl: string): boolean {
  // The exact-origin prefix avoids file URLs, userinfo, suffix hosts, and custom ports.
  // React Native's URL implementation is not complete for all schemes.
  return /^https:\/\/firekeeper\.site(?:[/?#]|$)/.test(rawUrl);
}
