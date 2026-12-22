import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  CopyActionIcon,
  EmptyState,
  PageFrame,
  Row,
  Split,
  StatFilterRow,
  StatusBadge,
  VirtualList,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import type { TaskItem, TaskStatus } from "@shared/types/index.ts";
import {
  IconAlertCircle,
  IconCheck,
  IconChecklist,
  IconClock,
  IconListDetails,
  IconPlayerPlay,
  IconRefresh,
  IconSparkles,
  IconTrash,
} from "@tabler/icons-react";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import {
  formatTaskAction,
  formatTaskDuration,
  formatTaskStage,
} from "../shared/taskFormat";
import {
  selectActiveTaskStats,
  useClearFinishedTasksMutation,
  useRetryTaskMutation,
  useTasksQuery,
} from "./queries";

const TASK_STATUS_COLORS: Record<TaskStatus, string> = {
  succeeded: "teal",
  failed: "red",
  running: "brand",
  pending: "gray",
};

type TaskFilter = "all" | "active" | "failed" | "succeeded";

const TaskCard = memo(function TaskCard({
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

          <Row className="no-shrink">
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
                  className="selectable"
                  style={{ whiteSpace: "pre-wrap" }}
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
            <M.Text
              size="xs"
              className="selectable"
              style={{ whiteSpace: "pre-wrap" }}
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

export function TasksPage() {
  const t = useI18n();
  const { data: tasks = [], isLoading } = useTasksQuery();
  const retryTask = useRetryTaskMutation();
  const clearFinished = useClearFinishedTasksMutation();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [filter, setFilter] = useState<TaskFilter>("all");

  const { activeTaskCount } = useMemo(
    () => selectActiveTaskStats(tasks),
    [tasks],
  );
  const failedCount = useMemo(
    () => tasks.filter((task) => task.status === "failed").length,
    [tasks],
  );
  const succeededCount = useMemo(
    () => tasks.filter((task) => task.status === "succeeded").length,
    [tasks],
  );

  const visibleTasks = useMemo(
    () =>
      tasks.filter((task) =>
        filter === "active"
          ? task.status === "pending" || task.status === "running"
          : filter === "all" || task.status === filter,
      ),
    [filter, tasks],
  );

  const { mutate: retryMutate } = retryTask;
  const handleRetry = useCallback(
    (taskId: string, fallback: boolean) => retryMutate({ taskId, fallback }),
    [retryMutate],
  );

  const renderTaskCard = (task: TaskItem) => (
    <TaskCard
      key={task.id}
      task={task}
      isRetrying={
        retryTask.isPending && retryTask.variables?.taskId === task.id
      }
      onRetry={handleRetry}
    />
  );

  return (
    <PageFrame
      icon={IconChecklist}
      color="violet"
      title={t.tasksTitle}
      subtitle={t.tasksSubtitle}
      scrollRef={scrollRef}
      badge={
        activeTaskCount > 0 ? (
          <M.Badge variant="outline" color="brand" aria-live="polite">
            {activeTaskCount} {t.tasksActiveSuffix}
          </M.Badge>
        ) : undefined
      }
      actions={
        <ActionButton
          secondary
          size="sm"
          icon={IconTrash}
          iconSize={14}
          loading={clearFinished.isPending}
          disabled={failedCount + succeededCount === 0}
          onClick={() => clearFinished.mutate()}
        >
          {t.tasksClearDone}
        </ActionButton>
      }
      top={
        tasks.length > 0 && (
          <StatFilterRow
            activeKey={filter}
            onSelect={setFilter}
            items={[
              {
                key: "all",
                label: t.tasksFilterAll,
                value: tasks.length,
                color: "blue",
                icon: IconListDetails,
              },
              {
                key: "active",
                label: t.tasksFilterActive,
                value: activeTaskCount,
                color: "violet",
                icon: IconPlayerPlay,
              },
              {
                key: "succeeded",
                label: t.tasksFilterSucceeded,
                value: succeededCount,
                color: "teal",
                icon: IconCheck,
              },
              {
                key: "failed",
                label: t.tasksFilterFailed,
                value: failedCount,
                color: "red",
                icon: IconAlertCircle,
              },
            ]}
          />
        )
      }
    >
      {isLoading ? (
        <M.Stack gap="xs" pb="md">
          {[0, 1, 2].map((index) => (
            <M.Skeleton key={index} height={96} radius="md" />
          ))}
        </M.Stack>
      ) : !visibleTasks.length ? (
        <EmptyState
          icon={IconChecklist}
          color="violet"
          title={t.tasksEmptyTitle}
          description={t.tasksEmptyDesc}
        />
      ) : visibleTasks.length > 40 ? (
        <VirtualList
          items={visibleTasks}
          scrollRef={scrollRef}
          estimateSize={118}
          overscan={6}
          measure
          mb="var(--mantine-spacing-md)"
          rowStyle={{ paddingBottom: "var(--mantine-spacing-xs)" }}
          getKey={(task) => task.id}
          renderItem={renderTaskCard}
        />
      ) : (
        <M.Stack gap="xs" pb="md">
          {visibleTasks.map(renderTaskCard)}
        </M.Stack>
      )}
    </PageFrame>
  );
}
