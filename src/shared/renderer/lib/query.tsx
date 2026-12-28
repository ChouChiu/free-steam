import { Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { type I18nDict, useI18n } from "@shared/renderer/i18n";
import { showErrorToast } from "@shared/renderer/lib/utils";
import type { Language } from "@shared/types/index.ts";
import {
  type QueryClient,
  type QueryKey,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback } from "react";

export const api = () => window.api;

export const libraryKeys = { library: ["library"] as const };

export const discoverKeys = {
  gameDetail: (appId: number) => ["discover", "detail", appId] as const,
  featuredFeed: (language: Language) =>
    ["discover", "featured", language] as const,
  storeSearch: (query: string, language: Language) =>
    ["discover", "search", language, query] as const,
  searchHistory: ["discover", "searchHistory"] as const,
};

export const tasksKeys = { tasks: ["tasks"] as const };

export const sourcesKeys = {
  sources: ["sources"] as const,
  health: ["sources", "health"] as const,
};

export const backendsKeys = {
  backends: ["backends"] as const,
  steamEnv: ["steamEnv"] as const,
};

export const settingsKeys = {
  settings: ["settings"] as const,
  healthReport: ["healthReport"] as const,
};

export const updaterKeys = {
  state: ["updater", "state"] as const,
};

const ALL_REFRESH_QUERY_KEYS: QueryKey[] = [
  settingsKeys.settings,
  sourcesKeys.sources,
  tasksKeys.tasks,
  libraryKeys.library,
  backendsKeys.backends,
  backendsKeys.steamEnv,
  settingsKeys.healthReport,
];

export function useAppQuery<TData, TSelected = TData>(
  queryKey: QueryKey,
  queryFn: () => Promise<TData>,
  staleTime = 60_000,
  options?: { enabled?: boolean; select?: (data: TData) => TSelected },
) {
  return useQuery({ queryKey, queryFn, staleTime, ...options });
}

export function useRefreshAll() {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      Promise.all(
        ALL_REFRESH_QUERY_KEYS.map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
    [queryClient],
  );
}

export function useAppMutation<TData, TVariables = void>(options: {
  mutationFn: (variables: TVariables) => Promise<TData>;
  invalidate?: QueryKey[];
  onSuccess?: (
    data: TData,
    variables: TVariables,
    context: { queryClient: QueryClient; t: I18nDict },
  ) => unknown;
}) {
  const queryClient = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn: options.mutationFn,
    onSuccess: (data, variables) => {
      if (options.invalidate) {
        for (const queryKey of options.invalidate) {
          void queryClient.invalidateQueries({ queryKey });
        }
      }
      return options.onSuccess?.(data, variables, { queryClient, t });
    },
    onError: (error) => showErrorToast(t.errPrefix, error),
  });
}

export interface ConfirmModalOptions {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  confirmColor?: string;
}

export function openConfirmModal({
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  confirmColor,
}: ConfirmModalOptions): void {
  modals.openConfirmModal({
    title,
    centered: true,
    children: <Text size="sm">{message}</Text>,
    labels: { confirm: confirmLabel, cancel: cancelLabel },
    closeButtonProps: { "aria-label": cancelLabel },
    confirmProps: confirmColor ? { color: confirmColor } : undefined,
    onConfirm,
  });
}
