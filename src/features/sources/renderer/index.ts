import type {
  AddSourceParams,
  UpdateSourceParams,
} from "@shared/ipc/contract.ts";
import {
  api,
  settingsKeys,
  sourcesKeys,
  useAppMutation,
  useAppQuery,
} from "@shared/renderer/lib/query";
import { showToast } from "@shared/renderer/lib/utils";
import type { ProbeResult, SourceConfig } from "@shared/types/index.ts";
import { create } from "zustand";

export { sourcesKeys };

export const useSourcesStore = create<{
  pings: Record<string, ProbeResult>;
  pingingAll: boolean;
  setPing: (sourceId: string, result: ProbeResult) => void;
  setPings: (results: ProbeResult[]) => void;
  setPingingAll: (pinging: boolean) => void;
}>((set) => ({
  pings: {},
  pingingAll: false,
  setPing: (sourceId, result) =>
    set((state) => ({ pings: { ...state.pings, [sourceId]: result } })),
  setPings: (results) =>
    set((state) => ({
      pings: {
        ...state.pings,
        ...Object.fromEntries(
          results.map((result) => [result.source_id, result]),
        ),
      },
    })),
  setPingingAll: (pingingAll) => set({ pingingAll }),
}));

export const useSourcesQuery = () =>
  useAppQuery(sourcesKeys.sources, () => api().sources.list());

export const useSourceHealthQuery = () =>
  useAppQuery(sourcesKeys.health, () => api().sources.getHealth(), 15_000);

function useSyncSourcesMutation<TVariables = void>(
  mutationFn: (variables: TVariables) => Promise<SourceConfig[]>,
  toastKey?: "sourcesSaved" | "sourcesRemoved" | "sourcesResetDone",
) {
  return useAppMutation({
    mutationFn,
    invalidate: [settingsKeys.healthReport, sourcesKeys.health],
    onSuccess: (updatedSources, _variables, { queryClient, t }) => {
      queryClient.setQueryData(sourcesKeys.sources, updatedSources);
      if (toastKey) showToast("success", t[toastKey]);
    },
  });
}

export const useAddSourceMutation = () =>
  useSyncSourcesMutation(
    (params: AddSourceParams) => api().sources.add(params),
    "sourcesSaved",
  );

export const useUpdateSourceMutation = () =>
  useSyncSourcesMutation(
    (params: UpdateSourceParams) => api().sources.update(params),
    "sourcesSaved",
  );

export const useRemoveSourceMutation = () =>
  useSyncSourcesMutation(
    (sourceId: string) => api().sources.remove(sourceId),
    "sourcesRemoved",
  );

export const useToggleSourceMutation = () =>
  useSyncSourcesMutation((vars: { id: string; enabled: boolean }) =>
    api().sources.toggle(vars.id, vars.enabled),
  );

export const useMoveSourceMutation = () =>
  useSyncSourcesMutation((vars: { id: string; delta: number }) =>
    api().sources.move(vars.id, vars.delta),
  );

export const useReorderSourcesMutation = () =>
  useSyncSourcesMutation((sourceIds: string[]) =>
    api().sources.reorder(sourceIds),
  );

export const useAutoSortSourcesMutation = () =>
  useSyncSourcesMutation(
    () => api().sources.autoSortByHealth(),
    "sourcesSaved",
  );

export const useResetSourcesMutation = () =>
  useSyncSourcesMutation(
    () => api().sources.resetDefaults(),
    "sourcesResetDone",
  );

export function usePingSourceMutation() {
  const setPing = useSourcesStore((state) => state.setPing);
  return useAppMutation({
    mutationFn: (sourceId: string) => api().sources.ping(sourceId),
    invalidate: [sourcesKeys.health],
    onSuccess: (result) => setPing(result.source_id, result),
  });
}

export function usePingAllSourcesMutation() {
  const { setPings, setPingingAll } = useSourcesStore();
  return useAppMutation({
    mutationFn: async () => {
      setPingingAll(true);
      try {
        return await api().sources.pingAll();
      } finally {
        setPingingAll(false);
      }
    },
    invalidate: [sourcesKeys.health],
    onSuccess: (results, _variables, { t }) => {
      setPings(results);
      const okCount = results.filter((result) => result.ok).length;
      showToast("info", `${t.sourcesPingAll}: ${okCount}/${results.length}`);
    },
  });
}
