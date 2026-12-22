import { discoverKeys } from "@shared/renderer/lib/queryKeys";
import type { Language } from "@shared/types/index.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";

export { discoverKeys };

export function useGameDetailQuery(appId: number | null) {
  return useQuery({
    queryKey: discoverKeys.gameDetail(appId ?? 0),
    queryFn: () => window.api.discover.getGameDetail(appId ?? 0, false),
    enabled: appId !== null && appId > 0,
    staleTime: 10 * 60_000,
  });
}

const PREFETCH_DEBOUNCE_MS = 180;

export function usePrefetchGameDetail() {
  const qc = useQueryClient();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return useCallback(
    (appId: number) => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (appId <= 0) return;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void qc.prefetchQuery({
          queryKey: discoverKeys.gameDetail(appId),
          queryFn: () => window.api.discover.getGameDetail(appId, false),
          staleTime: 10 * 60_000,
        });
      }, PREFETCH_DEBOUNCE_MS);
    },
    [qc],
  );
}

export function useFeaturedFeedQuery(lang: Language) {
  return useQuery({
    queryKey: discoverKeys.featuredFeed(lang),
    queryFn: () => window.api.discover.getFeaturedFeed(),
    staleTime: 30 * 60_000,
  });
}

export function useStoreSearchQuery(keyword: string, lang: Language) {
  const trimmed = keyword.trim();
  return useQuery({
    queryKey: discoverKeys.storeSearch(trimmed, lang),
    queryFn: () => window.api.discover.searchStore(trimmed),
    enabled: trimmed.length > 0,
    staleTime: 5 * 60_000,
  });
}

export function useSearchHistoryQuery() {
  return useQuery({
    queryKey: discoverKeys.searchHistory,
    queryFn: () => window.api.discover.listSearchHistory(),
    staleTime: 60_000,
  });
}

export function useAddSearchHistoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (query: string) => window.api.discover.addSearchHistory(query),
    onSuccess: (history) => {
      qc.setQueryData(discoverKeys.searchHistory, history);
    },
  });
}

export function useClearSearchHistoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => window.api.discover.clearSearchHistory(),
    onSuccess: (history) => {
      qc.setQueryData(discoverKeys.searchHistory, history);
    },
  });
}
