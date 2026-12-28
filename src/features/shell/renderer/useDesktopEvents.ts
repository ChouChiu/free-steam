import {
  backendsKeys,
  libraryKeys,
  settingsKeys,
  tasksKeys,
  updaterKeys,
} from "@shared/renderer/lib/query";
import { upsertTaskInList } from "@shared/renderer/queries";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

const LIBRARY_INVALIDATION_KEYS = [
  libraryKeys.library,
  backendsKeys.backends,
  backendsKeys.steamEnv,
  settingsKeys.healthReport,
];

export function useDesktopEvents(): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const events = window.api.events;
    const unsubscribers = [
      events.onTaskUpdated((updatedTask) =>
        queryClient.setQueryData(
          tasksKeys.tasks,
          (prev: (typeof updatedTask)[] | undefined) =>
            upsertTaskInList(prev, updatedTask),
        ),
      ),
      events.onTasksCleared((remaining) =>
        queryClient.setQueryData(tasksKeys.tasks, remaining),
      ),
      events.onLibraryUpdated(() => {
        for (const queryKey of LIBRARY_INVALIDATION_KEYS) {
          void queryClient.invalidateQueries({ queryKey });
        }
      }),
      events.onMemoryTrim?.(() => {
        queryClient.removeQueries({ type: "inactive" });
      }),
      events.onAppUpdateState?.((updateState) => {
        queryClient.setQueryData(updaterKeys.state, updateState);
      }),
    ];

    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe?.();
    };
  }, [queryClient]);
}
