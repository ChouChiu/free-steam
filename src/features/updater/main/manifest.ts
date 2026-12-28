import * as z from "zod/mini";

export const UPDATE_REPO_OWNER = "ChouChiu";
export const UPDATE_REPO_NAME = "free-steam";
export const UPDATE_REPO_SLUG = `${UPDATE_REPO_OWNER}/${UPDATE_REPO_NAME}`;

const safeFilenameSchema = z
  .string()
  .check(
    z.trim(),
    z.minLength(1),
    z.maxLength(256),
    z.regex(/^[A-Za-z0-9._-]+$/),
  );

const positiveSafeIntSchema = z
  .int()
  .check(z.positive(), z.maximum(128 * 1024 * 1024));

export const appUpdateManifestSchema = z.object({
  schemaVersion: z.literal(1),
  version: z.string().check(z.trim(), z.minLength(1), z.maxLength(64)),
  electronVersion: z.string().check(z.trim(), z.minLength(1), z.maxLength(64)),
  asar: z.object({
    file: safeFilenameSchema,
    compression: z.literal("gzip"),
    size: positiveSafeIntSchema,
    sha512: z.string().check(z.trim(), z.minLength(32), z.maxLength(256)),
    uncompressedSize: positiveSafeIntSchema,
    uncompressedSha512: z
      .string()
      .check(z.trim(), z.minLength(32), z.maxLength(256)),
  }),
});

export type AppUpdateManifest = z.infer<typeof appUpdateManifestSchema>;

export function parseAppUpdateManifest(raw: unknown): AppUpdateManifest {
  return appUpdateManifestSchema.parse(raw);
}

export function normalizeTagVersion(raw: string): string {
  return raw.trim().replace(/^v/i, "");
}

export function getLatestManifestUrl(): string {
  return `https://github.com/${UPDATE_REPO_SLUG}/releases/latest/download/app-update.json`;
}

export function getLatestReleaseApiUrl(): string {
  return `https://api.github.com/repos/${UPDATE_REPO_SLUG}/releases/latest`;
}

export function getReleasePageUrl(version: string): string {
  const clean = normalizeTagVersion(version);
  return `https://github.com/${UPDATE_REPO_SLUG}/releases/tag/v${clean}`;
}

export function getAsarDownloadUrl(version: string, file: string): string {
  const clean = normalizeTagVersion(version);
  return `https://github.com/${UPDATE_REPO_SLUG}/releases/download/v${clean}/${encodeURIComponent(file)}`;
}
