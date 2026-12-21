/**
 * Resolves a game cover URL to Electron's disk-cached `cover://` custom protocol.
 */
export function resolveCoverUrl(
  appId: number | undefined,
  fallbackUrl: string,
): string {
  if (appId && appId > 0) {
    return `cover://localhost/${appId}`;
  }
  return fallbackUrl;
}
