import { backendsEn } from "@features/backends/renderer/i18n/en-us";
import { discoverEn } from "@features/discover/renderer/i18n/en-us";
import { inspectorEn } from "@features/inspector/renderer/i18n/en-us";
import { libraryEn } from "@features/library/renderer/i18n/en-us";
import { packagesEn } from "@features/packages/renderer/i18n/en-us";
import { settingsEn } from "@features/settings/renderer/i18n/en-us";
import { shellEn } from "@features/shell/renderer/i18n/en-us";
import { sourcesEn } from "@features/sources/renderer/i18n/en-us";
import { tasksEn } from "@features/tasks/renderer/i18n/en-us";
import type { AppI18nDict } from "./zh-cn";

export const EN_DICT: AppI18nDict = {
  ...shellEn,
  ...libraryEn,
  ...discoverEn,
  ...inspectorEn,
  ...tasksEn,
  ...sourcesEn,
  ...backendsEn,
  ...packagesEn,
  ...settingsEn,
};
