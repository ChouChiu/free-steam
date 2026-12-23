const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export interface SourceFormValues {
  kind: "git_hub_repo" | "http_api";
  name: string;
  url: string;
  apiKey: string;
  headersText: string;
}

export function parseSourceHeadersText(
  raw: string,
): Record<string, string> | null {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const entries = Object.entries(parsed);
    if (entries.length > 32) return null;
    const headers: Record<string, string> = {};
    let totalLength = 0;
    for (const [name, value] of entries) {
      if (
        !HEADER_NAME_RE.test(name) ||
        name.length > 128 ||
        typeof value !== "string" ||
        value.length > 2048 ||
        /[\r\n]/.test(value)
      ) {
        return null;
      }
      if (
        name === "__proto__" ||
        name === "constructor" ||
        name === "prototype"
      ) {
        return null;
      }
      totalLength += name.length + value.length;
      headers[name] = value;
    }
    return totalLength <= 8192 ? headers : null;
  } catch {
    return null;
  }
}

export const createSourceValidator = (t: {
  sourcesValidationRequired: string;
  sourcesValidationGithub: string;
  sourcesValidationHttp: string;
  sourcesValidationHeaders: string;
}) => ({
  name: (v: string) => (v.trim() ? null : t.sourcesValidationRequired),
  url: (v: string, f: SourceFormValues) => {
    const s = v.trim();
    if (!s) return t.sourcesValidationRequired;
    return f.kind === "git_hub_repo"
      ? /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s)
        ? null
        : t.sourcesValidationGithub
      : /^https?:\/\/.+/i.test(s)
        ? null
        : t.sourcesValidationHttp;
  },
  headersText: (v: string, f: SourceFormValues) => {
    if (f.kind !== "http_api") return null;
    return parseSourceHeadersText(v) === null
      ? t.sourcesValidationHeaders
      : null;
  },
});
