const PROXY_RE = /^(?:https?|socks5h?):\/\/.+/i;
const MIRROR_RE = /^https?:\/\/.+/i;

export interface SettingsFormValues {
  steam_path_override: string;
  greenluma_dir: string;
  export_dir: string;
  proxy_url: string;
  github_mirror: string;
  github_token: string;
}

export function createSettingsValidator(t: {
  settingsValidationProxy: string;
  settingsValidationMirror: string;
}) {
  return {
    proxy_url: (value: string): string | null => {
      const trimmed = value.trim();
      return trimmed === "" || PROXY_RE.test(trimmed)
        ? null
        : t.settingsValidationProxy;
    },
    github_mirror: (value: string): string | null => {
      const trimmed = value.trim();
      return trimmed === "" || MIRROR_RE.test(trimmed)
        ? null
        : t.settingsValidationMirror;
    },
  };
}
