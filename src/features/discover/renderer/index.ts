import { api, discoverKeys, useAppQuery } from "@shared/renderer/lib/query";
import type { Language } from "@shared/types/index.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";

export { discoverKeys };

export const useGameDetailQuery = (appId: number | null) =>
  useAppQuery(
    discoverKeys.gameDetail(appId ?? 0),
    () => api().discover.getGameDetail(appId ?? 0, false),
    600_000,
    { enabled: Boolean(appId && appId > 0) },
  );

export function usePrefetchGameDetail() {
  const queryClient = useQueryClient();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  return useCallback(
    (appId: number) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (appId <= 0) return;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void queryClient.prefetchQuery({
          queryKey: discoverKeys.gameDetail(appId),
          queryFn: () => api().discover.getGameDetail(appId, false),
          staleTime: 600_000,
        });
      }, 180);
    },
    [queryClient],
  );
}

export const useFeaturedFeedQuery = (language: Language) =>
  useAppQuery(
    discoverKeys.featuredFeed(language),
    () => api().discover.getFeaturedFeed(),
    1_800_000,
  );

export const useStoreSearchQuery = (keyword: string, language: Language) => {
  const query = keyword.trim();
  return useAppQuery(
    discoverKeys.storeSearch(query, language),
    () => api().discover.searchStore(query),
    300_000,
    { enabled: query.length > 0 },
  );
};

export const useSearchHistoryQuery = () =>
  useAppQuery(discoverKeys.searchHistory, () =>
    api().discover.listSearchHistory(),
  );

function useHistoryMutation<TVariables = void>(
  mutationFn: (variables: TVariables) => Promise<string[]>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (history) =>
      queryClient.setQueryData(discoverKeys.searchHistory, history),
  });
}

export const useAddSearchHistoryMutation = () =>
  useHistoryMutation((query: string) => api().discover.addSearchHistory(query));

export const useClearSearchHistoryMutation = () =>
  useHistoryMutation(() => api().discover.clearSearchHistory());
