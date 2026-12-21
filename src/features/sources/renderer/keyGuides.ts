export interface SourceKeyGuide {
  url: string;
  label: string;
  hintZh: string;
  hintEn: string;
}

const KEY_GUIDES: Array<{
  match: (id: string, lowerUrl: string) => boolean;
  guide: SourceKeyGuide;
}> = [
  {
    match: (id, url) => id === "api-ryuu" || url.includes("ryuu.lol"),
    guide: {
      url: "https://generator.ryuu.lol/api",
      label: "Ryuu's Manifests API",
      hintZh: "前往 Ryuu's Manifests API 页面（或其 Discord）获取 Auth Key",
      hintEn: "Get your Auth Key on Ryuu's Manifests API page (or Discord)",
    },
  },
  {
    match: (id, url) =>
      id === "api-hubcap" || url.includes("hubcapmanifest.com"),
    guide: {
      url: "https://hubcapmanifest.com/",
      label: "HubcapDB",
      hintZh: "登录 HubcapDB 后在个人页生成 smm_ 开头的 API Key",
      hintEn: "Sign in to HubcapDB to generate an smm_ API key",
    },
  },
  {
    match: (id, url) =>
      id === "api-manifestdex" || url.includes("manifestdex.com"),
    guide: {
      url: "https://manifestdex.com/",
      label: "ManifestDeX",
      hintZh: "登录 ManifestDeX 后在账户设置中获取 CLI API Key",
      hintEn: "Sign in to ManifestDeX to get your CLI API key",
    },
  },
  {
    match: (id, url) =>
      id === "api-steamtools-games" || url.includes("steamtools.games"),
    guide: {
      url: "https://steamtools.games/developers",
      label: "SteamTools.games Docs",
      hintZh: "查看 SteamTools.games 开发者文档获取 API Key",
      hintEn: "Check SteamTools.games developer docs for API key details",
    },
  },
  {
    match: (id, url) =>
      id === "api-manifesthub-depot" ||
      url.includes("manifesthub2.filegear-sg.me"),
    guide: {
      url: "https://github.com/SteamAutoCracks/ManifestHub",
      label: "ManifestHub README",
      hintZh:
        "查看 SteamAutoCracks/ManifestHub 说明了解 ManifestHub API Key 获取方式",
      hintEn:
        "See SteamAutoCracks/ManifestHub README for ManifestHub API key instructions",
    },
  },
];

export function getSourceKeyGuide(source: {
  id?: string;
  repo_or_url: string;
}): SourceKeyGuide | null {
  const id = source.id ?? "";
  const lowerUrl = source.repo_or_url.trim().toLowerCase();
  const matched = KEY_GUIDES.find((item) => item.match(id, lowerUrl));
  return matched ? matched.guide : null;
}
