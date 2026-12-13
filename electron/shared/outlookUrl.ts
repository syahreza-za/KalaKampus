/**
 * Checks whether a URL is an authenticated Outlook Web Mail / OWA page
 * (excluding Microsoft Entra / SSO login redirect pages).
 */
export function isOutlookMailUrl(url: string): boolean {
  if (!url) return false;
  if (/login\.microsoftonline\.com|login\.live\.com|login\.microsoft\.com|\/adfs\/|\/saml/i.test(url)) {
    return false;
  }
  return (
    /^https:\/\/(?:outlook\.(?:office|office365|live)\.com|outlook\.cloud\.microsoft)(?:\/|$)/i.test(url) ||
    /^https:\/\/[^/]+\/owa(?:\/|$)/i.test(url)
  );
}
