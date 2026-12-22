import { defaultExportDir } from "@shared/main/paths.ts";
import type { SqliteConnection } from "@shared/main/sqlite.ts";
import {
  type AppConfig,
  BACKEND_IDS,
  type BackendId,
  LANGUAGES,
  type Language,
  type SettingsPatch,
  type SettingsStrKey,
  type SourceConfig,
} from "@shared/types/index.ts";

const SETTINGS_STRING_KEYS: readonly SettingsStrKey[] = [
  "steam_path_override",
  "greenluma_dir",
  "export_dir",
  "proxy_url",
  "github_mirror",
  "github_token",
];

function defaultBackendForPlatform(): BackendId {
  if (process.platform === "linux") return "slsteam_moon";
  if (process.platform === "win32") return "lua_plugin";
  return "manual_export";
}

export class SettingsRepo {
  private readonly conn: SqliteConnection;

  constructor(conn: SqliteConnection) {
    this.conn = conn;
    conn.exec(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL
      );
    `);
  }

  private setSetting(key: string, value: unknown): void {
    this.conn.run(
      "INSERT OR REPLACE INTO app_settings (key, value_json) VALUES (?, ?)",
      key,
      JSON.stringify(value),
    );
  }

  loadConfig(sources: SourceConfig[]): AppConfig {
    const settings = new Map<string, unknown>(
      this.conn
        .all<{ key: string; value_json: string }>(
          "SELECT key, value_json FROM app_settings",
        )
        .map((row) => [row.key, JSON.parse(row.value_json)]),
    );
    const readString = (key: string, fallback: string | null = null) => {
      const value = settings.get(key);
      return typeof value === "string" ? value : fallback;
    };
    const rawBackend = settings.get("active_backend");
    const rawLanguage = settings.get("language");
    const rawDarkTheme = settings.get("dark_theme");

    return {
      active_backend:
        typeof rawBackend === "string" &&
        (BACKEND_IDS as readonly string[]).includes(rawBackend)
          ? (rawBackend as BackendId)
          : defaultBackendForPlatform(),
      steam_path_override: readString("steam_path_override"),
      greenluma_dir: readString("greenluma_dir"),
      export_dir: readString("export_dir", defaultExportDir()),
      proxy_url: readString("proxy_url"),
      github_mirror: readString("github_mirror"),
      github_token: readString("github_token"),
      language:
        typeof rawLanguage === "string" &&
        (LANGUAGES as readonly string[]).includes(rawLanguage)
          ? (rawLanguage as Language)
          : "zh-cn",
      dark_theme: typeof rawDarkTheme === "boolean" ? rawDarkTheme : true,
      sources,
    };
  }

  saveSettingsPatch(patch: SettingsPatch): void {
    this.conn.transaction(() => {
      for (const key of SETTINGS_STRING_KEYS) {
        this.setSetting(key, patch[key].trim() || null);
      }
      this.setSetting("dark_theme", patch.dark_theme);
      this.setSetting("language", patch.language);
    });
  }

  setActiveBackend(backendId: BackendId): void {
    this.setSetting("active_backend", backendId);
  }
}
