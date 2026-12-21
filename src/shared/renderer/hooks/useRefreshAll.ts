import {
  backendsKeys,
  libraryKeys,
  settingsKeys,
  sourcesKeys,
  tasksKeys,
} from "@shared/renderer/lib/queryKeys";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

export function useRefreshAll() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: settingsKeys.settings }),
      queryClient.invalidateQueries({ queryKey: sourcesKeys.sources }),
      queryClient.invalidateQueries({ queryKey: tasksKeys.tasks }),
      queryClient.invalidateQueries({ queryKey: libraryKeys.library }),
      queryClient.invalidateQueries({ queryKey: backendsKeys.backends }),
      queryClient.invalidateQueries({ queryKey: backendsKeys.steamEnv }),
      queryClient.invalidateQueries({ queryKey: settingsKeys.healthReport }),
    ]);
  }, [queryClient]);
}
