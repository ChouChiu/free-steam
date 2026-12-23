import * as z from "zod/mini";
import { BACKEND_IDS, LANGUAGES, SOURCE_KINDS } from "../types/index.ts";

const stringField = z.string();
const nonEmptyString = z.string().check(z.trim(), z.minLength(1));
const nullableOptionalString = z.optional(z.nullable(stringField));
const taskActionSchema = z.optional(z.enum(["install", "update"]));

export const appIdSchema = z.int().check(z.positive());
export const appIdsSchema = z.array(appIdSchema);
export const dlcIdsSchema = appIdsSchema;
export const filePathSchema = nonEmptyString;
export const taskIdSchema = nonEmptyString;
export const sourceIdSchema = nonEmptyString;
export const searchQuerySchema = z.string().check(z.maxLength(512));
export const sourceKindSchema = z.enum(SOURCE_KINDS);
export const backendIdSchema = z.enum(BACKEND_IDS);
export const languageSchema = z.enum(LANGUAGES);
export const moveSourceDeltaSchema = z.int();
export const reorderSourcesSchema = z.array(sourceIdSchema);
export const externalUrlSchema = z
  .string()
  .check(z.trim(), z.minLength(1), z.maxLength(2048));

export const installGameParamsSchema = z.object({
  appId: appIdSchema,
  gameName: stringField,
  action: taskActionSchema,
  preferredSourceId: nullableOptionalString,
  dlcIds: z.optional(dlcIdsSchema),
});

export const completeDlcsParamsSchema = z.object({
  appId: appIdSchema,
  dlcIds: z.optional(dlcIdsSchema),
});

export const batchInstallInputSchema = z.object({
  app_id: appIdSchema,
  game_name: stringField,
  preferred_source_id: nullableOptionalString,
  dlc_ids: z.optional(dlcIdsSchema),
});

export const batchInstallParamsSchema = z.object({
  items: z.array(batchInstallInputSchema).check(z.minLength(1)),
  action: taskActionSchema,
});

const headerNameSchema = z
  .string()
  .check(z.maxLength(128), z.regex(/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/));
const headerValueSchema = z
  .string()
  .check(z.maxLength(2048), z.regex(/^[^\r\n]*$/));
const sourceHeadersSchema = z.record(headerNameSchema, headerValueSchema).check(
  z.custom<Record<string, string>>((value) => {
    const entries = Object.entries(value);
    if (entries.length > 32) return false;
    let totalLength = 0;
    for (const [name, headerValue] of entries) {
      if (
        name === "__proto__" ||
        name === "constructor" ||
        name === "prototype"
      ) {
        return false;
      }
      totalLength += name.length + headerValue.length;
    }
    return totalLength <= 8192;
  }, "Invalid request headers"),
);

export const addSourceParamsSchema = z.object({
  name: nonEmptyString,
  url: nonEmptyString,
  apiKey: nullableOptionalString,
  kind: sourceKindSchema,
  headers: z.optional(sourceHeadersSchema),
});

export const updateSourceParamsSchema = z.extend(addSourceParamsSchema, {
  sourceId: sourceIdSchema,
});

export const settingsPatchSchema = z.object({
  steam_path_override: stringField,
  greenluma_dir: stringField,
  export_dir: stringField,
  proxy_url: stringField,
  github_mirror: stringField,
  github_token: stringField,
  dark_theme: z.boolean(),
  language: languageSchema,
});

export const dialogFilterSchema = z.object({
  name: stringField,
  extensions: z.array(stringField),
});

const baseDialogOptionsSchema = z.object({
  defaultPath: z.optional(stringField),
  filters: z.optional(z.array(dialogFilterSchema)),
});

export const saveDialogOptionsSchema = z.optional(baseDialogOptionsSchema);
export const openDialogOptionsSchema = z.optional(
  z.extend(baseDialogOptionsSchema, {
    multiple: z.optional(z.boolean()),
    directory: z.optional(z.boolean()),
  }),
);
