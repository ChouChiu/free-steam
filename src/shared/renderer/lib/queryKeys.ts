import type { Language } from "@shared/types/index.ts";

export const libraryKeys = {
  library: ["library"] as const,
};

export const discoverKeys = {
  gameDetail: (appId: number) => ["discover", "detail", appId] as const,
  featuredFeed: (lang: Language) => ["discover", "featured", lang] as const,
  storeSearch: (query: string, lang: Language) =>
    ["discover", "search", lang, query] as const,
  searchHistory: ["discover", "searchHistory"] as const,
};

export const tasksKeys = {
  tasks: ["tasks"] as const,
};

export const sourcesKeys = {
  sources: ["sources"] as const,
  health: ["sources", "health"] as const,
};

export const backendsKeys = {
  backends: ["backends"] as const,
  steamEnv: ["steamEnv"] as const,
};

export const settingsKeys = {
  settings: ["settings"] as const,
  healthReport: ["healthReport"] as const,
};
