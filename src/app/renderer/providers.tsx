import { useDesktopEvents } from "@features/shell/renderer";
import { MantineProvider } from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { Notifications } from "@mantine/notifications";
import { ErrorBoundary, ErrorFallback } from "@shared/renderer/components/ui";
import { I18nProvider, LOCALES } from "@shared/renderer/i18n";
import { useSystemAccentStore } from "@shared/renderer/lib/utils";
import { useShellPreferencesQuery } from "@shared/renderer/queries";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { createAppTheme, cssVariablesResolver } from "./theme";

function AppShellProviders({ children }: { children: ReactNode }) {
  useDesktopEvents();
  const { data: preferences } = useShellPreferencesQuery();
  const accentHex = useSystemAccentStore((state) => state.accentHex);
  const setAccentHex = useSystemAccentStore((state) => state.setAccentHex);

  useEffect(() => {
    let disposed = false;
    const desktopApi = window.api;
    if (!desktopApi?.system?.getAccentColor) return;
    void desktopApi.system
      .getAccentColor()
      .then((hex) => {
        if (!disposed) setAccentHex(hex);
      })
      .catch(() => {});
    const unsubscribe = desktopApi.events?.onAccentColorChanged?.((hex) => {
      if (!disposed) setAccentHex(hex);
    });
    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, [setAccentHex]);

  const language = preferences?.language ?? "zh-cn";
  const appTheme = useMemo(() => {
    const base = createAppTheme(accentHex);
    const notification = base.components?.Notification;
    return {
      ...base,
      components: {
        ...base.components,
        Notification: {
          ...notification,
          defaultProps: {
            ...notification?.defaultProps,
            closeButtonProps: { "aria-label": LOCALES[language].pkgClose },
          },
        },
      },
    };
  }, [accentHex, language]);

  return (
    <MantineProvider
      theme={appTheme}
      cssVariablesResolver={cssVariablesResolver}
      forceColorScheme={preferences?.dark_theme === false ? "light" : "dark"}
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
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { refetchOnWindowFocus: false, retry: 1, gcTime: 60_000 },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AppShellProviders>{children}</AppShellProviders>
    </QueryClientProvider>
  );
}
