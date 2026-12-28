import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  CopyActionIcon,
  Row,
  SECONDARY_TEXT,
  Split,
  StatusBadge,
  type TablerIcon,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import type { TaskItem, TaskStatus } from "@shared/types/index.ts";
import {
  IconAlertCircle,
  IconCheck,
  IconClock,
  IconPlayerPlay,
  IconRefresh,
  IconSparkles,
} from "@tabler/icons-react";
import { memo } from "react";
import {
  formatTaskAction,
  formatTaskDuration,
  formatTaskStage,
} from "../shared/taskFormat";
import classes from "./TasksPage.module.css";

const TASK_STATUS_META: Record<
  TaskStatus,
  { color: string; icon: TablerIcon }
> = {
  succeeded: { color: "teal", icon: IconCheck },
  failed: { color: "red", icon: IconAlertCircle },
  running: { color: "brand", icon: IconPlayerPlay },
  pending: { color: "gray", icon: IconClock },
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
  const statusMeta = TASK_STATUS_META[task.status];
  const metaParts = [
    String(task.app_id),
    formatTaskAction(task.action, t),
    task.source_used ? `${t.taskSourceMeta}: ${task.source_used}` : null,
    task.depot_count !== null
      ? `${t.taskDepotMeta}: ${task.depot_count}`
      : null,
  ].filter(Boolean);

  return (
    <M.Paper withBorder p="md">
      <M.Stack gap="sm">
        <M.Group justify="space-between" align="flex-start" gap="sm">
          <M.Stack gap={4} miw={0} flex={1}>
            <M.Text fw={600} size="sm" c={BRIGHT_TEXT} lineClamp={1}>
              {task.game_name}
            </M.Text>
            <M.Text size="xs" ff="monospace" c={SECONDARY_TEXT} lineClamp={1}>
              {metaParts.join(" · ")}
            </M.Text>
          </M.Stack>

          <Row gap="xs" className={classes.noShrink}>
            {durationLabel && (
              <Row gap={4}>
                <span className={classes.mutedIcon}>
                  <AppIcon icon={IconClock} size={12} />
                </span>
                <M.Text size="xs" ff="monospace" c={SECONDARY_TEXT}>
                  {durationLabel}
                </M.Text>
              </Row>
            )}
            <StatusBadge
              size="sm"
              variant={task.status === "pending" ? "default" : "outline"}
              color={task.status === "pending" ? undefined : statusMeta.color}
              leftSection={<AppIcon icon={statusMeta.icon} size={12} />}
            >
              {formatTaskStage(task.stage, t)}
            </StatusBadge>
          </Row>
        </M.Group>

        <Row gap="sm">
          <M.Progress
            flex={1}
            value={progressPct}
            color={statusMeta.color}
            animated={task.status === "running"}
            size="sm"
            aria-label={`${task.game_name} ${t.ariaTaskProgress}`}
          />
          <M.Text
            size="xs"
            ff="monospace"
            fw={500}
            c={BRIGHT_TEXT}
            w={36}
            ta="right"
          >
            {progressPct}%
          </M.Text>
        </Row>

        {task.message &&
          (task.status === "failed" ? (
            <div className={classes.errorStrip} role="alert">
              <Split align="flex-start" gap="xs">
                <M.Text
                  size="xs"
                  ff="monospace"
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
            </div>
          ) : (
            <M.Text
              size="xs"
              c={SECONDARY_TEXT}
              className={`selectable ${classes.preWrap}`}
            >
              {task.message}
            </M.Text>
          ))}

        {task.status === "failed" && (
          <M.Group gap="xs" justify="flex-end">
            <ActionButton
              secondary
              size="xs"
              icon={IconRefresh}
              iconSize={14}
              loading={isRetrying}
              onClick={() => onRetry(task.id, false)}
            >
              {t.tasksRetry}
            </ActionButton>
            <ActionButton
              size="xs"
              icon={IconSparkles}
              iconSize={14}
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
