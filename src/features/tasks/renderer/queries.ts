import { useShellStore } from "@features/shell/renderer";
import type { InstallGameParams } from "@shared/ipc/contract.ts";
import {
  api,
  tasksKeys,
  useAppMutation,
  useAppQuery,
} from "@shared/renderer/lib/query";
import { showToast } from "@shared/renderer/lib/utils";
import type { BatchInstallInput, TaskItem } from "@shared/types/index.ts";

export { tasksKeys };

export function upsertTaskInList(
  previous: TaskItem[] | undefined,
  updated: TaskItem,
): TaskItem[] {
  if (!Array.isArray(previous)) return [updated];
  const index = previous.findIndex((item) => item.id === updated.id);
  if (index === -1) return [updated, ...previous];
  const next = previous.slice();
  next[index] = updated;
  return next;
}

export function selectActiveTaskStats(tasks: TaskItem[]) {
  const active = tasks.filter(
    (task) => task.status === "pending" || task.status === "running",
  );
  return {
    activeTaskCount: active.length,
    activeTaskProgress: active.length
      ? Math.round(
          (active.reduce((sum, task) => sum + task.progress, 0) /
            active.length) *
            100,
        )
      : 0,
  };
}

export const useTasksQuery = () =>
  useAppQuery(
    tasksKeys.tasks,
    () => api().tasks.list(),
    Number.POSITIVE_INFINITY,
  );

export const useActiveTaskStats = () =>
  useAppQuery(
    tasksKeys.tasks,
    () => api().tasks.list(),
    Number.POSITIVE_INFINITY,
    { select: selectActiveTaskStats },
  );

export function useInstallGameMutation() {
  const setActivePage = useShellStore((state) => state.setActivePage);
  return useAppMutation({
    mutationFn: (params: InstallGameParams) =>
      api().tasks.installGame({
        ...params,
        action: params.action ?? "install",
        preferredSourceId: params.preferredSourceId ?? null,
        dlcIds: params.dlcIds ?? [],
      }),
    onSuccess: (task, _variables, { queryClient, t }) => {
      queryClient.setQueryData<TaskItem[]>(tasksKeys.tasks, (prev) =>
        upsertTaskInList(prev, task),
      );
      showToast("success", `${t.taskQueued}: ${task.game_name}`, {
        label: t.actionViewTasks,
        onClick: () => setActivePage("tasks"),
      });
    },
  });
}

export function useBatchInstallGamesMutation() {
  const setActivePage = useShellStore((state) => state.setActivePage);
  return useAppMutation({
    mutationFn: (vars: {
      items: BatchInstallInput[];
      action?: "install" | "update";
    }) =>
      api().tasks.batchInstallGames({
        items: vars.items,
        action: vars.action ?? "update",
      }),
    onSuccess: (tasks, _variables, { queryClient, t }) => {
      queryClient.setQueryData<TaskItem[]>(tasksKeys.tasks, (prev) =>
        tasks.reduce<TaskItem[]>(upsertTaskInList, prev ?? []),
      );
      showToast("success", `${t.taskQueued} (${tasks.length})`, {
        label: t.actionViewTasks,
        onClick: () => setActivePage("tasks"),
      });
    },
  });
}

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
