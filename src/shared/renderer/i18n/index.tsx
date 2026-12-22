import type { Language } from "@shared/types/index.ts";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
} from "react";
import enUs from "./locales/en-us.json";
import zhCn from "./locales/zh-cn.json";

export type I18nKey = keyof typeof zhCn;
export type I18nDict = Record<I18nKey, string>;

// Compile-time guard: every locale file must contain the exact same keys as zh-cn.json.
type AssertExactKeys<T extends Record<I18nKey, string>> =
  Exclude<keyof T, I18nKey> extends never ? T : never;

export const ZH_DICT: I18nDict = zhCn satisfies AssertExactKeys<typeof zhCn>;
export const EN_DICT: I18nDict = enUs satisfies AssertExactKeys<typeof enUs>;

export const LOCALES: Record<Language, I18nDict> = {
  "zh-cn": ZH_DICT,
  "en-us": EN_DICT,
};

interface I18nContextValue {
  dict: I18nDict;
  language: Language;
}

const I18nContext = createContext<I18nContextValue>({
  dict: ZH_DICT,
  language: "zh-cn",
});

export function I18nProvider({
  language,
  children,
}: {
  language: Language;
  children: ReactNode;
}) {
  useEffect(() => {
    document.documentElement.lang = language === "en-us" ? "en" : "zh-CN";
  }, [language]);

  const value = useMemo<I18nContextValue>(
    () => ({
      dict: LOCALES[language] ?? ZH_DICT,
      language,
    }),
    [language],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext).dict;
export const useLang = () => useContext(I18nContext).language;
