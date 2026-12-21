import { backendsZh } from "@features/backends/renderer/i18n/zh-cn";
import { discoverZh } from "@features/discover/renderer/i18n/zh-cn";
import { inspectorZh } from "@features/inspector/renderer/i18n/zh-cn";
import { libraryZh } from "@features/library/renderer/i18n/zh-cn";
import { packagesZh } from "@features/packages/renderer/i18n/zh-cn";
import { settingsZh } from "@features/settings/renderer/i18n/zh-cn";
import { shellZh } from "@features/shell/renderer/i18n/zh-cn";
import { sourcesZh } from "@features/sources/renderer/i18n/zh-cn";
import { tasksZh } from "@features/tasks/renderer/i18n/zh-cn";

export const ZH_DICT = {
  ...shellZh,
  ...libraryZh,
  ...discoverZh,
  ...inspectorZh,
  ...tasksZh,
  ...sourcesZh,
  ...backendsZh,
  ...packagesZh,
  ...settingsZh,
};

export type AppI18nDict = typeof ZH_DICT;
