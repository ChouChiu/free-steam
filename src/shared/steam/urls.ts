const STEAM_HEADER_CDN = "https://shared.cloudflare.steamstatic.com";

export function steamHeaderUrl(appId: number): string {
  return `${STEAM_HEADER_CDN}/store_item_assets/steam/apps/${appId}/header.jpg`;
}
