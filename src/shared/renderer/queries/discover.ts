import { api, discoverKeys, useAppQuery } from "@shared/renderer/lib/query";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";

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
