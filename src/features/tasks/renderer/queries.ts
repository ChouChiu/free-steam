import { api, tasksKeys, useAppMutation } from "@shared/renderer/lib/query";
import { showToast } from "@shared/renderer/lib/utils";
import { upsertTaskInList } from "@shared/renderer/queries";
import type { TaskItem } from "@shared/types/index.ts";

export {
  selectActiveTaskStats,
  upsertTaskInList,
  useActiveTaskStats,
  useBatchInstallGamesMutation,
  useInstallGameMutation,
  useTasksQuery,
} from "@shared/renderer/queries";
export { tasksKeys };

export const useRetryTaskMutation = () =>
  useAppMutation({
    mutationFn: (vars: { taskId: string; fallback: boolean }) =>
      vars.fallback
        ? api().tasks.retryFallback(vars.taskId)
        : api().tasks.retry(vars.taskId),
    onSuccess: (task, _variables, { queryClient, t }) => {
      queryClient.setQueryData<TaskItem[]>(tasksKeys.tasks, (prev) =>
        upsertTaskInList(prev, task),
      );
      showToast("info", `${t.taskQueued}: ${task.game_name}`);
    },
  });

export const useClearFinishedTasksMutation = () =>
  useAppMutation({
    mutationFn: () => api().tasks.clearFinished(),
    onSuccess: (remaining, _variables, { queryClient, t }) => {
      queryClient.setQueryData(tasksKeys.tasks, remaining);
      showToast("success", t.tasksCleared);
    },
  });
