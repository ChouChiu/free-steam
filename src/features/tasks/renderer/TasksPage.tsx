import * as M from "@mantine/core";
import {
  ActionButton,
  EmptyState,
  PageFrame,
  StatFilterRow,
  VirtualList,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import type { TaskItem } from "@shared/types/index.ts";
import {
  IconAlertCircle,
  IconCheck,
  IconChecklist,
  IconListDetails,
  IconPlayerPlay,
  IconTrash,
} from "@tabler/icons-react";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  selectActiveTaskStats,
  useClearFinishedTasksMutation,
  useRetryTaskMutation,
  useTasksQuery,
} from "./queries";
import { TaskCard } from "./TaskCard";

type TaskFilter = "all" | "active" | "failed" | "succeeded";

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
          rowPaddingBottom="var(--mantine-spacing-xs)"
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
