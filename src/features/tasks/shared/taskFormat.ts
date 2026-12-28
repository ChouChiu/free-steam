import type { TaskStage } from "@shared/types/index.ts";

export type TaskDict = Record<string, string>;
const SK: Record<TaskStage, string> = {
  queued: "taskStageQueued",
  fetching_manifest: "taskStageFetching",
  writing_backend: "taskStageWriting",
  completed: "taskStageCompleted",
  failed: "taskStageFailed",
};
export const formatTaskStage = (s: TaskStage, t: TaskDict) => t[SK[s]] ?? s;
export const formatTaskAction = (a: string, t: TaskDict) =>
  a === "update" ? t.taskActionUpdate : t.taskActionInstall;
export const formatTaskDuration = (a: number, b: number | null, u: string) =>
  b && b >= a ? `${Math.max(0, b - a)}${u}` : null;
