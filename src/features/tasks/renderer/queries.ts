import { useShellStore } from "@features/shell/renderer";
import { useI18n } from "@shared/renderer/i18n";
import { tasksKeys } from "@shared/renderer/lib/queryKeys";
import { showErrorToast, showToast } from "@shared/renderer/lib/toast";
import type { BatchInstallInput, TaskItem } from "@shared/types/index.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export { tasksKeys };

export function upsertTaskInList(
  prev: TaskItem[] | undefined,
  updated: TaskItem,
): TaskItem[] {
  if (!Array.isArray(prev)) return [updated];
  const idx = prev.findIndex((item) => item.id === updated.id);
  if (idx === -1) return [updated, ...prev];
  const next = prev.slice();
  next[idx] = updated;
  return next;
}

export function selectActiveTaskStats(tasks: TaskItem[]) {
  let activeTaskCount = 0;
  let progressSum = 0;
  for (const task of tasks) {
    if (task.status === "pending" || task.status === "running") {
      activeTaskCount += 1;
      progressSum += task.progress;
    }
  }
  return {
    activeTaskCount,
    activeTaskProgress:
      activeTaskCount > 0
        ? Math.round((progressSum / activeTaskCount) * 100)
        : 0,
  };
}

export function useTasksQuery() {
  return useQuery({
    queryKey: tasksKeys.tasks,
    queryFn: () => window.api.tasks.list(),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useActiveTaskStats() {
  return useQuery({
    queryKey: tasksKeys.tasks,
    queryFn: () => window.api.tasks.list(),
    staleTime: Number.POSITIVE_INFINITY,
    select: selectActiveTaskStats,
  });
}

export function useInstallGameMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  const setActivePage = useShellStore((s) => s.setActivePage);
  return useMutation({
    mutationFn: (params: {
      appId: number;
      gameName: string;
      action?: "install" | "update";
      preferredSourceId?: string | null;
      dlcIds?: number[];
    }) =>
      window.api.tasks.installGame({
        appId: params.appId,
        gameName: params.gameName,
        action: params.action ?? "install",
        preferredSourceId: params.preferredSourceId ?? null,
        dlcIds: params.dlcIds ?? [],
      }),
    onSuccess: (task) => {
      qc.setQueryData<TaskItem[]>(tasksKeys.tasks, (prev) =>
        upsertTaskInList(prev, task),
      );
      showToast("success", `${t.taskQueued}: ${task.game_name}`, {
        label: t.actionViewTasks,
        onClick: () => setActivePage("tasks"),
      });
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useBatchInstallGamesMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  const setActivePage = useShellStore((s) => s.setActivePage);
  return useMutation({
    mutationFn: ({
      items,
      action = "update",
    }: {
      items: BatchInstallInput[];
      action?: "install" | "update";
    }) => window.api.tasks.batchInstallGames({ items, action }),
    onSuccess: (created) => {
      qc.setQueryData<TaskItem[]>(tasksKeys.tasks, (prev) => {
        let next = prev;
        for (const task of created) next = upsertTaskInList(next, task);
        return next ?? created;
      });
      showToast("success", `${t.taskQueued} (${created.length})`, {
        label: t.actionViewTasks,
        onClick: () => setActivePage("tasks"),
      });
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useRetryTaskMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn: ({
      taskId,
      fallback,
    }: {
      taskId: string;
      fallback: boolean;
    }) =>
      fallback
        ? window.api.tasks.retryFallback(taskId)
        : window.api.tasks.retry(taskId),
    onSuccess: (task) => {
      qc.setQueryData<TaskItem[]>(tasksKeys.tasks, (prev) =>
        upsertTaskInList(prev, task),
      );
      showToast("info", `${t.taskQueued}: ${task.game_name}`);
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useClearFinishedTasksMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn: () => window.api.tasks.clearFinished(),
    onSuccess: (remaining) => {
      qc.setQueryData(tasksKeys.tasks, remaining);
      showToast("success", t.tasksCleared);
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}
