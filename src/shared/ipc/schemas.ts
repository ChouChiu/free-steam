import { z } from "zod";
import { BACKEND_IDS, LANGUAGES, SOURCE_KINDS } from "../types/index.ts";

const stringField = z.string();
const nonEmptyString = stringField.trim().min(1);
const nullableOptionalString = stringField.nullable().optional();
const taskActionSchema = z.enum(["install", "update"]).optional();

export const appIdSchema = z.number().int().positive();
export const appIdsSchema = z.array(appIdSchema);
export const dlcIdsSchema = appIdsSchema;
export const filePathSchema = nonEmptyString;
export const taskIdSchema = nonEmptyString;
export const sourceIdSchema = nonEmptyString;
export const searchQuerySchema = stringField.max(512);
export const sourceKindSchema = z.enum(SOURCE_KINDS);
export const backendIdSchema = z.enum(BACKEND_IDS);
export const languageSchema = z.enum(LANGUAGES);
export const moveSourceDeltaSchema = z.number().int().finite();
export const reorderSourcesSchema = z.array(sourceIdSchema);
export const externalUrlSchema = nonEmptyString.max(2048);

export const installGameParamsSchema = z.object({
  appId: appIdSchema,
  gameName: stringField,
  action: taskActionSchema,
  preferredSourceId: nullableOptionalString,
  dlcIds: dlcIdsSchema.optional(),
});

export const batchInstallInputSchema = z.object({
  app_id: appIdSchema,
  game_name: stringField,
  preferred_source_id: nullableOptionalString,
  dlc_ids: dlcIdsSchema.optional(),
});

export const batchInstallParamsSchema = z.object({
  items: z.array(batchInstallInputSchema).min(1),
  action: taskActionSchema,
});

export const addSourceParamsSchema = z.object({
  name: nonEmptyString,
  url: nonEmptyString,
  apiKey: nullableOptionalString,
  kind: sourceKindSchema,
});

export const updateSourceParamsSchema = addSourceParamsSchema.extend({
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
  defaultPath: stringField.optional(),
  filters: z.array(dialogFilterSchema).optional(),
});

export const saveDialogOptionsSchema = baseDialogOptionsSchema.optional();
export const openDialogOptionsSchema = baseDialogOptionsSchema
  .extend({
    multiple: z.boolean().optional(),
    directory: z.boolean().optional(),
  })
  .optional();
