import { backendsKeys } from "@features/backends/renderer";
import { libraryKeys } from "@features/library/renderer";
import { settingsKeys } from "@features/settings/renderer";
import { tasksKeys, upsertTaskInList } from "@features/tasks/renderer";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

/**
 * Bridges Electron main-process incremental events into TanStack Query cache.
 */
export function useDesktopEvents() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const unlisteners = [
      window.api.events.onTaskUpdated((task) => {
        queryClient.setQueryData(
          tasksKeys.tasks,
          (prev: (typeof task)[] | undefined) => upsertTaskInList(prev, task),
        );
      }),
      window.api.events.onTasksCleared((remaining) => {
        queryClient.setQueryData(tasksKeys.tasks, remaining);
      }),
      window.api.events.onLibraryUpdated(() => {
        void queryClient.invalidateQueries({ queryKey: libraryKeys.library });
        void queryClient.invalidateQueries({ queryKey: backendsKeys.backends });
        void queryClient.invalidateQueries({ queryKey: backendsKeys.steamEnv });
        void queryClient.invalidateQueries({
          queryKey: settingsKeys.healthReport,
        });
      }),
    ];

    const unsubTrim = window.api.events.onMemoryTrim?.(() => {
      queryClient.removeQueries({ type: "inactive" });
    });
    if (unsubTrim) unlisteners.push(unsubTrim);

    return () => {
      for (const fn of unlisteners) fn();
    };
  }, [queryClient]);
}
