import { z } from "zod";
import { BACKEND_IDS, LANGUAGES, SOURCE_KINDS } from "../types/index.ts";

export const appIdSchema = z.number().int().positive();
export const dlcIdsSchema = z.array(appIdSchema);
const trimmedNonEmptyString = z.string().trim().min(1);
export const filePathSchema = trimmedNonEmptyString;
export const taskIdSchema = trimmedNonEmptyString;
export const sourceIdSchema = trimmedNonEmptyString;
export const searchQuerySchema = z.string().max(512);
export const sourceKindSchema = z.enum(SOURCE_KINDS);
export const backendIdSchema = z.enum(BACKEND_IDS);
export const languageSchema = z.enum(LANGUAGES);

export const installGameParamsSchema = z.object({
  appId: appIdSchema,
  gameName: z.string(),
  action: z.enum(["install", "update"]).optional(),
  preferredSourceId: z.string().nullable().optional(),
  dlcIds: dlcIdsSchema.optional(),
});

export const batchInstallInputSchema = z.object({
  app_id: appIdSchema,
  game_name: z.string(),
  preferred_source_id: z.string().nullable().optional(),
  dlc_ids: dlcIdsSchema.optional(),
});

export const batchInstallParamsSchema = z.object({
  items: z.array(batchInstallInputSchema).min(1),
  action: z.enum(["install", "update"]).optional(),
});

export const addSourceParamsSchema = z.object({
  name: z.string().trim().min(1),
  url: z.string().trim().min(1),
  apiKey: z.string().nullable().optional(),
  kind: sourceKindSchema,
});

export const updateSourceParamsSchema = z.object({
  sourceId: sourceIdSchema,
  name: z.string().trim().min(1),
  url: z.string().trim().min(1),
  apiKey: z.string().nullable().optional(),
  kind: sourceKindSchema,
});

export const moveSourceDeltaSchema = z.number().int().finite();
export const reorderSourcesSchema = z.array(sourceIdSchema);

export const settingsPatchSchema = z.object({
  steam_path_override: z.string(),
  greenluma_dir: z.string(),
  export_dir: z.string(),
  proxy_url: z.string(),
  github_mirror: z.string(),
  github_token: z.string(),
  dark_theme: z.boolean(),
  language: languageSchema,
});

export const dialogFilterSchema = z.object({
  name: z.string(),
  extensions: z.array(z.string()),
});

export const openDialogOptionsSchema = z
  .object({
    multiple: z.boolean().optional(),
    directory: z.boolean().optional(),
    defaultPath: z.string().optional(),
    filters: z.array(dialogFilterSchema).optional(),
  })
  .optional();

export const saveDialogOptionsSchema = z
  .object({
    defaultPath: z.string().optional(),
    filters: z.array(dialogFilterSchema).optional(),
  })
  .optional();

export const externalUrlSchema = z.string().trim().min(1).max(2048);

export const appIdsSchema = z.array(appIdSchema);
