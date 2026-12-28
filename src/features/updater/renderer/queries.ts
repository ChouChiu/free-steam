import {
  api,
  updaterKeys,
  useAppMutation,
  useAppQuery,
} from "@shared/renderer/lib/query";
import type { AppUpdateState } from "@shared/types/index.ts";

export function useAppUpdateStateQuery() {
  return useAppQuery<AppUpdateState>(
    updaterKeys.state,
    () => api().updater.getState(),
    Number.POSITIVE_INFINITY,
    { enabled: Boolean(window.api?.updater?.getState) },
  );
}

export function useCheckAppUpdateMutation() {
  return useAppMutation({
    mutationFn: () => api().updater.check(),
    onSuccess: (state, _vars, { queryClient }) => {
      queryClient.setQueryData(updaterKeys.state, state);
    },
  });
}

export function useDownloadAppUpdateMutation() {
  return useAppMutation({
    mutationFn: () => api().updater.download(),
    onSuccess: (state, _vars, { queryClient }) => {
      queryClient.setQueryData(updaterKeys.state, state);
    },
  });
}

export function useApplyAppUpdateMutation() {
  return useAppMutation({
    mutationFn: () => api().updater.apply(),
  });
}
