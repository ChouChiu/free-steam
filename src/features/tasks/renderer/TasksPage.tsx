import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  CopyButton,
  Group,
  Paper,
  Progress,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { EmptyState } from "@shared/renderer/components/EmptyState";
import { PageHeader } from "@shared/renderer/components/PageHeader";
import { SmoothScrollArea } from "@shared/renderer/components/SmoothScrollArea";
import { StatFilterCard } from "@shared/renderer/components/StatFilterCard";
import { useI18n } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
import type { TaskItem, TaskStatus } from "@shared/types/index.ts";
import {
  IconAlertCircle,
  IconCheck,
  IconChecklist,
  IconClock,
  IconCopy,
  IconListDetails,
  IconPlayerPlay,
  IconRefresh,
  IconSparkles,
  IconTrash,
} from "@tabler/icons-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  type CSSProperties,
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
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
import classes from "./TasksPage.module.css";

type TaskFilter = "all" | "active" | "failed" | "succeeded";

function statusColor(status: TaskStatus): string {
  switch (status) {
    case "succeeded":
      return "teal";
    case "failed":
      return "red";
    case "running":
      return "brand";
    default:
      return "gray";
  }
}

const TaskCard = memo(function TaskCard({
  task,
  retrying,
  onRetry,
}: {
  task: TaskItem;
  retrying: boolean;
  onRetry: (taskId: string, fallback: boolean) => void;
}) {
  const t = useI18n();
  const pct = Math.round(task.progress * 100);
  const duration = formatTaskDuration(
    task.created_at,
    task.finished_at,
    t.taskDurationSec,
  );
  const stageLabel = formatTaskStage(task.stage, t);
  const actionLabel = formatTaskAction(task.action, t);

  return (
    <Paper withBorder p="sm">
      <Stack gap="xs">
        <Group justify="space-between" gap="xs">
          <Group gap="xs" miw={0}>
            <Text
              fw={600}
              size="sm"
              c="var(--mantine-color-bright)"
              lineClamp={1}
            >
              {task.game_name}
            </Text>
            <Badge size="xs" variant="default">
              {task.app_id}
            </Badge>
            <Badge size="xs" variant="default">
              {actionLabel}
            </Badge>
            {task.source_used ? (
              <Badge size="xs" variant="outline" color="brand">
                {t.taskSourceMeta}: {task.source_used}
              </Badge>
            ) : null}
            {task.depot_count !== null ? (
              <Badge size="xs" variant="default">
                {t.taskDepotMeta}: {task.depot_count}
              </Badge>
            ) : null}
          </Group>
          <Group gap="xs" wrap="nowrap" className={classes.noShrink}>
            {duration ? (
              <Group gap={4} wrap="nowrap">
                <IconClock size={12} aria-hidden="true" />
                <Text size="xs" ff="monospace">
                  {duration}
                </Text>
              </Group>
            ) : null}
            <Badge size="sm" variant="outline" color={statusColor(task.status)}>
              {stageLabel}
            </Badge>
          </Group>
        </Group>

        <Group gap="xs" wrap="nowrap">
          <Progress
            flex={1}
            value={pct}
            color={statusColor(task.status)}
            animated={task.status === "running"}
            size="sm"
            aria-label={`${task.game_name} ${t.ariaTaskProgress}`}
          />
          <Text size="xs" ff="monospace" w={36} ta="right">
            {pct}%
          </Text>
        </Group>

        {task.message ? (
          task.status === "failed" ? (
            <Alert color="red" variant="outline" p="xs">
              <Group
                justify="space-between"
                align="flex-start"
                wrap="nowrap"
                gap="xs"
              >
                <Text
                  size="xs"
                  className={`selectable ${classes.prewrapText}`}
                  flex={1}
                >
                  {task.message}
                </Text>
                <CopyButton value={task.message}>
                  {({ copied, copy }) => (
                    <Tooltip
                      label={copied ? t.tasksErrorCopied : t.tasksCopyError}
                    >
                      <ActionIcon
                        size="xs"
                        variant="default"
                        color={copied ? "teal" : undefined}
                        aria-label={t.tasksCopyError}
                        onClick={copy}
                      >
                        {copied ? (
                          <IconCheck size={12} aria-hidden="true" />
                        ) : (
                          <IconCopy size={12} aria-hidden="true" />
                        )}
                      </ActionIcon>
                    </Tooltip>
                  )}
                </CopyButton>
              </Group>
            </Alert>
          ) : (
            <Text size="xs" className={`selectable ${classes.prewrapText}`}>
              {task.message}
            </Text>
          )
        ) : null}

        {task.status === "failed" ? (
          <Group gap="xs" justify="flex-end">
            <Button
              size="xs"
              variant="default"
              loading={retrying}
              leftSection={<IconRefresh size={13} aria-hidden="true" />}
              onClick={() => onRetry(task.id, false)}
            >
              {t.tasksRetry}
            </Button>
            <Button
              size="xs"
              loading={retrying}
              leftSection={<IconSparkles size={13} aria-hidden="true" />}
              onClick={() => onRetry(task.id, true)}
            >
              {t.tasksRetryFallback}
            </Button>
          </Group>
        ) : null}
      </Stack>
    </Paper>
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

  const counts = useMemo(() => {
    let failed = 0;
    let succeeded = 0;
    for (const task of tasks) {
      if (task.status === "failed") failed += 1;
      else if (task.status === "succeeded") succeeded += 1;
    }
    return { all: tasks.length, active: activeTaskCount, failed, succeeded };
  }, [activeTaskCount, tasks]);

  const visibleTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (filter === "active") {
        return task.status === "pending" || task.status === "running";
      }
      if (filter === "failed") return task.status === "failed";
      if (filter === "succeeded") return task.status === "succeeded";
      return true;
    });
  }, [filter, tasks]);

  const useVirtual = visibleTasks.length > 40;
  const virtualizer = useVirtualizer({
    count: useVirtual ? visibleTasks.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 118,
    overscan: 6,
  });

  const { mutate: retryMutate } = retryTask;
  const handleRetry = useCallback(
    (taskId: string, fallback: boolean) => {
      retryMutate({ taskId, fallback });
    },
    [retryMutate],
  );

  return (
    <Stack h="100%" gap="md" pt="md" px="md" pb={0}>
      <PageHeader
        icon={<IconChecklist size={18} color={iconColor("violet")} />}
        color="violet"
        title={t.tasksTitle}
        subtitle={t.tasksSubtitle}
        badge={
          activeTaskCount > 0 ? (
            <Badge variant="outline" color="brand" aria-live="polite">
              {activeTaskCount} {t.tasksActiveSuffix}
            </Badge>
          ) : undefined
        }
        actions={
          <Button
            size="sm"
            variant="default"
            loading={clearFinished.isPending}
            leftSection={<IconTrash size={14} aria-hidden="true" />}
            disabled={counts.failed + counts.succeeded === 0}
            onClick={() => clearFinished.mutate()}
          >
            {t.tasksClearDone}
          </Button>
        }
      />

      {tasks.length > 0 ? (
        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
          <StatFilterCard
            label={t.tasksFilterAll}
            value={counts.all}
            color="blue"
            icon={<IconListDetails size={15} />}
            active={filter === "all"}
            onClick={() => setFilter("all")}
          />
          <StatFilterCard
            label={t.tasksFilterActive}
            value={counts.active}
            color="violet"
            icon={<IconPlayerPlay size={15} />}
            active={filter === "active"}
            onClick={() => setFilter("active")}
          />
          <StatFilterCard
            label={t.tasksFilterSucceeded}
            value={counts.succeeded}
            color="teal"
            icon={<IconCheck size={15} />}
            active={filter === "succeeded"}
            onClick={() => setFilter("succeeded")}
          />
          <StatFilterCard
            label={t.tasksFilterFailed}
            value={counts.failed}
            color="red"
            icon={<IconAlertCircle size={15} />}
            active={filter === "failed"}
            onClick={() => setFilter("failed")}
          />
        </SimpleGrid>
      ) : null}

      <SmoothScrollArea viewportRef={scrollRef} flex={1} mih={0}>
        {isLoading ? (
          <Stack gap="xs" pb="md">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={96} radius="md" />
            ))}
          </Stack>
        ) : visibleTasks.length === 0 ? (
          <EmptyState
            icon={<IconChecklist size={26} color={iconColor("violet")} />}
            title={t.tasksEmptyTitle}
            description={t.tasksEmptyDesc}
          />
        ) : useVirtual ? (
          <div
            className={classes.virtualContainer}
            style={
              {
                "--v-total-height": `${virtualizer.getTotalSize()}px`,
              } as CSSProperties
            }
          >
            {virtualizer.getVirtualItems().map((vRow) => {
              const task = visibleTasks[vRow.index];
              if (!task) return null;
              return (
                <div
                  key={task.id}
                  data-index={vRow.index}
                  ref={virtualizer.measureElement}
                  className={classes.virtualRow}
                  style={
                    {
                      "--v-row-start": `${vRow.start}px`,
                    } as CSSProperties
                  }
                >
                  <TaskCard
                    task={task}
                    retrying={
                      retryTask.isPending &&
                      retryTask.variables?.taskId === task.id
                    }
                    onRetry={handleRetry}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <Stack gap="xs" pb="md">
            {visibleTasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                retrying={
                  retryTask.isPending && retryTask.variables?.taskId === task.id
                }
                onRetry={handleRetry}
              />
            ))}
          </Stack>
        )}
      </SmoothScrollArea>
    </Stack>
  );
}
