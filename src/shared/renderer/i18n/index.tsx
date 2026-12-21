import type { Language } from "@shared/types/index.ts";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

// Generic dictionary shape defined structurally without importing any feature slice
export type I18nDict = Record<string, string>;

let defaultDict: I18nDict = {};
let cachedEn: I18nDict | null = null;
let enLoader: (() => Promise<I18nDict>) | null = null;

export function configureI18n(options: {
  zhDict: I18nDict;
  loadEnDict: () => Promise<I18nDict>;
}): void {
  defaultDict = options.zhDict;
  enLoader = options.loadEnDict;
}

export function getI18nDict(language: Language): I18nDict {
  if (language === "en-us" && cachedEn) {
    return cachedEn;
  }
  return defaultDict;
}

export async function loadI18nDict(language: Language): Promise<I18nDict> {
  if (language === "en-us" && enLoader) {
    if (!cachedEn) {
      cachedEn = await enLoader();
    }
    return cachedEn;
  }
  return defaultDict;
}

interface I18nContextValue {
  dict: I18nDict;
  lang: Language;
}

const I18nContext = createContext<I18nContextValue>({
  dict: defaultDict,
  lang: "zh-cn",
});

export function I18nProvider({
  language,
  children,
}: {
  language: Language;
  children: ReactNode;
}) {
  const [dict, setDict] = useState<I18nDict>(() => getI18nDict(language));

  useEffect(() => {
    document.documentElement.lang = language === "en-us" ? "en" : "zh-CN";
    let cancelled = false;
    void loadI18nDict(language).then((loaded) => {
      if (!cancelled) {
        setDict(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  const contextValue = useMemo(
    () => ({ dict, lang: language }),
    [dict, language],
  );

  return (
    <I18nContext.Provider value={contextValue}>{children}</I18nContext.Provider>
  );
}

export function useI18n<T extends I18nDict = I18nDict>(): T {
  return useContext(I18nContext).dict as T;
}

export function useLang(): Language {
  return useContext(I18nContext).lang;
}
