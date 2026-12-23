import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  CopyActionIcon,
  Row,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import type { TaskItem, TaskStatus } from "@shared/types/index.ts";
import { IconClock, IconRefresh, IconSparkles } from "@tabler/icons-react";
import { memo } from "react";
import {
  formatTaskAction,
  formatTaskDuration,
  formatTaskStage,
} from "../shared/taskFormat";
import classes from "./TasksPage.module.css";

const TASK_STATUS_COLORS: Record<TaskStatus, string> = {
  succeeded: "teal",
  failed: "red",
  running: "brand",
  pending: "gray",
};

export const TaskCard = memo(function TaskCard({
  task,
  isRetrying,
  onRetry,
}: {
  task: TaskItem;
  isRetrying: boolean;
  onRetry: (taskId: string, fallback: boolean) => void;
}) {
  const t = useI18n();
  const progressPct = Math.round(task.progress * 100);
  const durationLabel = formatTaskDuration(
    task.created_at,
    task.finished_at,
    t.taskDurationSec,
  );
  const statusColor = TASK_STATUS_COLORS[task.status];

  return (
    <M.Paper withBorder p="sm">
      <M.Stack gap="xs">
        <M.Group justify="space-between" gap="xs">
          <M.Group gap="xs" miw={0}>
            <M.Text fw={600} size="sm" c={BRIGHT_TEXT} lineClamp={1}>
              {task.game_name}
            </M.Text>
            <StatusBadge variant="default">{task.app_id}</StatusBadge>
            <StatusBadge variant="default">
              {formatTaskAction(task.action, t)}
            </StatusBadge>
            {task.source_used && (
              <StatusBadge color="brand">
                {t.taskSourceMeta}: {task.source_used}
              </StatusBadge>
            )}
            {task.depot_count !== null && (
              <StatusBadge variant="default">
                {t.taskDepotMeta}: {task.depot_count}
              </StatusBadge>
            )}
          </M.Group>

          <Row className={classes.noShrink}>
            {durationLabel && (
              <Row gap={4}>
                <AppIcon icon={IconClock} size={12} />
                <M.Text size="xs" ff="monospace">
                  {durationLabel}
                </M.Text>
              </Row>
            )}
            <StatusBadge size="sm" color={statusColor}>
              {formatTaskStage(task.stage, t)}
            </StatusBadge>
          </Row>
        </M.Group>

        <Row>
          <M.Progress
            flex={1}
            value={progressPct}
            color={statusColor}
            animated={task.status === "running"}
            size="sm"
            aria-label={`${task.game_name} ${t.ariaTaskProgress}`}
          />
          <M.Text size="xs" ff="monospace" w={36} ta="right">
            {progressPct}%
          </M.Text>
        </Row>

        {task.message &&
          (task.status === "failed" ? (
            <M.Alert color="red" variant="outline" p="xs">
              <Split align="flex-start">
                <M.Text
                  size="xs"
                  className={`selectable ${classes.preWrap}`}
                  flex={1}
                >
                  {task.message}
                </M.Text>
                <CopyActionIcon
                  value={task.message}
                  label={t.tasksCopyError}
                  copiedLabel={t.tasksErrorCopied}
                />
              </Split>
            </M.Alert>
          ) : (
            <M.Text size="xs" className={`selectable ${classes.preWrap}`}>
              {task.message}
            </M.Text>
          ))}

        {task.status === "failed" && (
          <M.Group gap="xs" justify="flex-end">
            <ActionButton
              secondary
              size="xs"
              icon={IconRefresh}
              iconSize={13}
              loading={isRetrying}
              onClick={() => onRetry(task.id, false)}
            >
              {t.tasksRetry}
            </ActionButton>
            <ActionButton
              size="xs"
              icon={IconSparkles}
              iconSize={13}
              loading={isRetrying}
              onClick={() => onRetry(task.id, true)}
            >
              {t.tasksRetryFallback}
            </ActionButton>
          </M.Group>
        )}
      </M.Stack>
    </M.Paper>
  );
});
