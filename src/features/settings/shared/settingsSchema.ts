export interface SettingsFormValues {
  steam_path_override: string;
  greenluma_dir: string;
  export_dir: string;
  proxy_url: string;
  github_mirror: string;
  github_token: string;
}
const re = (r: RegExp, m: string) => (v: string) =>
  !v.trim() || r.test(v.trim()) ? null : m;
export const createSettingsValidator = (t: {
  settingsValidationProxy: string;
  settingsValidationMirror: string;
}) => ({
  proxy_url: re(/^(?:https?|socks5h?):\/\/.+/i, t.settingsValidationProxy),
  github_mirror: re(/^https?:\/\/.+/i, t.settingsValidationMirror),
});
