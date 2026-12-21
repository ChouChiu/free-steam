const GITHUB_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const HTTP_URL_RE = /^https?:\/\/.+/i;

export interface SourceFormValues {
  kind: "git_hub_repo" | "http_api";
  name: string;
  url: string;
  apiKey: string;
}

export function createSourceValidator(t: {
  sourcesValidationRequired: string;
  sourcesValidationGithub: string;
  sourcesValidationHttp: string;
}) {
  return {
    name: (value: string): string | null =>
      value.trim().length > 0 ? null : t.sourcesValidationRequired,
    url: (value: string, values: SourceFormValues): string | null => {
      const trimmed = value.trim();
      if (trimmed.length === 0) return t.sourcesValidationRequired;
      if (values.kind === "git_hub_repo") {
        return GITHUB_REPO_RE.test(trimmed) ? null : t.sourcesValidationGithub;
      }
      return HTTP_URL_RE.test(trimmed) ? null : t.sourcesValidationHttp;
    },
  };
}
