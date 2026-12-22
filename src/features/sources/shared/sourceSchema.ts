export interface SourceFormValues {
  kind: "git_hub_repo" | "http_api";
  name: string;
  url: string;
  apiKey: string;
}
export const createSourceValidator = (t: {
  sourcesValidationRequired: string;
  sourcesValidationGithub: string;
  sourcesValidationHttp: string;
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
});
