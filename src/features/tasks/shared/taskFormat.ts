import type { TaskStage } from "@shared/types/index.ts";

export type TaskDict = Record<string, string>;

export function formatTaskStage(stage: TaskStage, t: TaskDict): string {
  switch (stage) {
    case "queued":
      return t.taskStageQueued;
    case "fetching_manifest":
      return t.taskStageFetching;
    case "writing_backend":
      return t.taskStageWriting;
    case "completed":
      return t.taskStageCompleted;
    case "failed":
      return t.taskStageFailed;
  }
}

export function formatTaskAction(action: string, t: TaskDict): string {
  if (action === "update") return t.taskActionUpdate;
  return t.taskActionInstall;
}

export function formatTaskDuration(
  createdAt: number,
  finishedAt: number | null,
  unit: string,
): string | null {
  if (!finishedAt || finishedAt < createdAt) return null;
  const sec = Math.max(0, finishedAt - createdAt);
  return `${sec}${unit}`;
}
