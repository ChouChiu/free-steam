import { useI18n } from "@shared/renderer/i18n";
import { settingsKeys, sourcesKeys } from "@shared/renderer/lib/queryKeys";
import { showErrorToast, showToast } from "@shared/renderer/lib/toast";
import type { SourceConfig, SourceKind } from "@shared/types/index.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSourcesStore } from "./store";

export { sourcesKeys };

export function useSourcesQuery() {
  return useQuery({
    queryKey: sourcesKeys.sources,
    queryFn: () => window.api.sources.list(),
    staleTime: 60_000,
  });
}

export function useSourceHealthQuery() {
  return useQuery({
    queryKey: sourcesKeys.health,
    queryFn: () => window.api.sources.getHealth(),
    staleTime: 15_000,
  });
}

function useSourceSyncMutation<TVars>(
  mutationFn: (vars: TVars) => Promise<SourceConfig[]>,
  toastKey?: "sourcesSaved" | "sourcesRemoved" | "sourcesResetDone",
) {
  const qc = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn,
    onSuccess: (updated) => {
      qc.setQueryData(sourcesKeys.sources, updated);
      void qc.invalidateQueries({ queryKey: settingsKeys.healthReport });
      void qc.invalidateQueries({ queryKey: sourcesKeys.health });
      if (toastKey) showToast("success", t[toastKey]);
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useAddSourceMutation() {
  return useSourceSyncMutation(
    (params: {
      name: string;
      url: string;
      apiKey?: string | null;
      kind: SourceKind;
    }) => window.api.sources.add(params),
    "sourcesSaved",
  );
}

export function useUpdateSourceMutation() {
  return useSourceSyncMutation(
    (params: {
      sourceId: string;
      name: string;
      url: string;
      apiKey?: string | null;
      kind: SourceKind;
    }) => window.api.sources.update(params),
    "sourcesSaved",
  );
}

export function useRemoveSourceMutation() {
  return useSourceSyncMutation(
    (sourceId: string) => window.api.sources.remove(sourceId),
    "sourcesRemoved",
  );
}

export function useToggleSourceMutation() {
  return useSourceSyncMutation(
    ({ id, enabled }: { id: string; enabled: boolean }) =>
      window.api.sources.toggle(id, enabled),
  );
}

export function useMoveSourceMutation() {
  return useSourceSyncMutation(({ id, delta }: { id: string; delta: number }) =>
    window.api.sources.move(id, delta),
  );
}

export function useReorderSourcesMutation() {
  return useSourceSyncMutation((orderedIds: string[]) =>
    window.api.sources.reorder(orderedIds),
  );
}

export function useAutoSortSourcesMutation() {
  return useSourceSyncMutation(
    () => window.api.sources.autoSortByHealth(),
    "sourcesSaved",
  );
}

export function useResetSourcesMutation() {
  return useSourceSyncMutation(
    () => window.api.sources.resetDefaults(),
    "sourcesResetDone",
  );
}

export function usePingSourceMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  const setPing = useSourcesStore((s) => s.setPing);
  return useMutation({
    mutationFn: (id: string) => window.api.sources.ping(id),
    onSuccess: (res) => {
      setPing(res.source_id, res);
      void qc.invalidateQueries({ queryKey: sourcesKeys.health });
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function usePingAllSourcesMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  const setPings = useSourcesStore((s) => s.setPings);
  const setPingingAll = useSourcesStore((s) => s.setPingingAll);
  return useMutation({
    mutationFn: async () => {
      setPingingAll(true);
      try {
        return await window.api.sources.pingAll();
      } finally {
        setPingingAll(false);
      }
    },
    onSuccess: (results) => {
      setPings(results);
      void qc.invalidateQueries({ queryKey: sourcesKeys.health });
      const okCount = results.filter((r) => r.ok).length;
      showToast("info", `${t.sourcesPingAll}: ${okCount}/${results.length}`);
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}
