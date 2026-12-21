import { useShellPreferencesQuery } from "@features/settings/renderer";
import { useDesktopEvents } from "@features/shell/renderer";
import { MantineProvider } from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { Notifications } from "@mantine/notifications";
import { ErrorFallback } from "@shared/renderer/components/ErrorFallback";
import { configureI18n, I18nProvider } from "@shared/renderer/i18n";
import { useSystemAccentStore } from "@shared/renderer/lib/systemAccent";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { ZH_DICT } from "./i18n/zh-cn";
import { createAppTheme, cssVariablesResolver } from "./theme";

configureI18n({
  zhDict: ZH_DICT,
  loadEnDict: () => import("./i18n/en-us").then((m) => m.EN_DICT),
});

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        retry: 1,
        gcTime: 2 * 60_000,
      },
    },
  });
}

function DesktopEventBridge() {
  useDesktopEvents();
  return null;
}

function useSystemAccentColor(): string | null {
  const accentHex = useSystemAccentStore((s) => s.accentHex);
  const setAccentHex = useSystemAccentStore((s) => s.setAccentHex);

  useEffect(() => {
    let cancelled = false;
    const api = window.api;
    if (!api?.system?.getAccentColor) return;

    void api.system
      .getAccentColor()
      .then((hex) => {
        if (!cancelled) setAccentHex(hex);
      })
      .catch(() => {});

    const unsubscribe = api.events?.onAccentColorChanged?.((hex) => {
      if (!cancelled) setAccentHex(hex);
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [setAccentHex]);

  return accentHex;
}

function ThemedShell({ children }: { children: ReactNode }) {
  const { data: prefs } = useShellPreferencesQuery();
  const colorScheme = prefs?.dark_theme === false ? "light" : "dark";
  const language = prefs?.language ?? "zh-cn";
  const accentHex = useSystemAccentColor();
  const dynamicTheme = useMemo(() => createAppTheme(accentHex), [accentHex]);

  return (
    <MantineProvider
      theme={dynamicTheme}
      cssVariablesResolver={cssVariablesResolver}
      forceColorScheme={colorScheme}
    >
      <I18nProvider language={language}>
        <ModalsProvider>
          <Notifications
            position="bottom-right"
            containerWidth={360}
            autoClose={3500}
            limit={4}
          />
          <ErrorBoundary FallbackComponent={ErrorFallback}>
            {children}
          </ErrorBoundary>
        </ModalsProvider>
      </I18nProvider>
    </MantineProvider>
  );
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      <DesktopEventBridge />
      <ThemedShell>{children}</ThemedShell>
    </QueryClientProvider>
  );
}
