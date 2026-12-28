import "@mantine/core/styles/Switch.css";
import * as M from "@mantine/core";
import {
  ActionButton,
  EmptyState,
  PageFrame,
  StatFilterRow,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { openConfirmModal } from "@shared/renderer/lib/query";
import {
  useSourceHealthQuery,
  useSourcesQuery,
} from "@shared/renderer/queries";
import { usePackagesStore } from "@shared/renderer/state";
import type { SourceConfig } from "@shared/types/index.ts";
import {
  IconBolt,
  IconCheck,
  IconPlus,
  IconRotate,
  IconWorld,
} from "@tabler/icons-react";
import { useCallback, useMemo, useState } from "react";
import {
  useAutoSortSourcesMutation,
  useMoveSourceMutation,
  usePingAllSourcesMutation,
  usePingSourceMutation,
  useRemoveSourceMutation,
  useReorderSourcesMutation,
  useResetSourcesMutation,
  useSourcesStore,
  useToggleSourceMutation,
} from "./queries";
import { SourceModal } from "./SourceModal";
import { SourceRow } from "./SourceRow";
import { ExternalSitesCard, SourcesHeaderActions } from "./SourcesExtras";
import classes from "./SourcesPage.module.css";

type SourceFilter = "all" | "enabled" | "circuit_open";

function moveItem<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function SourcesPage() {
  const t = useI18n();
  const { data: sources = [], isLoading } = useSourcesQuery();
  const { data: healthList = [] } = useSourceHealthQuery();
  const pings = useSourcesStore((state) => state.pings);
  const pingingAll = useSourcesStore((state) => state.pingingAll);
  const openImportWizard = usePackagesStore((state) => state.openImportWizard);

  const toggleSource = useToggleSourceMutation();
  const moveSource = useMoveSourceMutation();
  const reorderSources = useReorderSourcesMutation();
  const autoSortSources = useAutoSortSourcesMutation();
  const removeSource = useRemoveSourceMutation();
  const resetSources = useResetSourcesMutation();
  const pingSource = usePingSourceMutation();
  const pingAllSources = usePingAllSourcesMutation();

  const [editor, setEditor] = useState<{
    id: number;
    opened: boolean;
    source: SourceConfig | null;
  }>({ id: 0, opened: false, source: null });
  const [filter, setFilter] = useState<SourceFilter>("all");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const healthById = useMemo(
    () => new Map(healthList.map((entry) => [entry.source_id, entry])),
    [healthList],
  );
  const indexById = useMemo(
    () => new Map(sources.map((source, index) => [source.id, index])),
    [sources],
  );

  const summary = useMemo(() => {
    const now = Date.now();
    return {
      enabled: sources.filter((source) => source.enabled).length,
      circuitOpen: sources.filter(
        (source) => (healthById.get(source.id)?.circuit_open_until ?? 0) > now,
      ).length,
      healthy: sources.filter((source) => {
        const probe = pings[source.id];
        if (probe) return probe.ok;
        const health = healthById.get(source.id);
        return Boolean(
          health &&
            health.success_count > 0 &&
            health.circuit_open_until <= now,
        );
      }).length,
    };
  }, [healthById, pings, sources]);

  const visibleSources = useMemo(() => {
    const now = Date.now();
    return sources.filter((source) => {
      if (filter === "enabled") return source.enabled;
      if (filter === "circuit_open") {
        return (healthById.get(source.id)?.circuit_open_until ?? 0) > now;
      }
      return true;
    });
  }, [filter, healthById, sources]);

  const { mutate: reorderMutate } = reorderSources;
  const handleDropReorder = useCallback(
    (sourceId: string, targetId: string) => {
      setDraggingId(null);
      setDragOverId(null);
      if (!sourceId || !targetId || sourceId === targetId) return;
      const orderedIds = sources.map((source) => source.id);
      const fromIndex = orderedIds.indexOf(sourceId);
      const toIndex = orderedIds.indexOf(targetId);
      if (fromIndex !== -1 && toIndex !== -1) {
        reorderMutate(moveItem(orderedIds, fromIndex, toIndex));
      }
    },
    [reorderMutate, sources],
  );

  const handleDragStart = useCallback((id: string) => setDraggingId(id), []);
  const handleDragOver = useCallback(
    (id: string) => setDragOverId((prev) => (prev === id ? prev : id)),
    [],
  );
  const handleDragEnd = useCallback(() => {
    setDraggingId(null);
    setDragOverId(null);
  }, []);

  const { mutate: toggleMutate } = toggleSource;
  const { mutate: moveMutate } = moveSource;
  const { mutate: removeMutate } = removeSource;
  const { mutate: pingMutate } = pingSource;

  const handleToggle = useCallback(
    (id: string, enabled: boolean) => toggleMutate({ id, enabled }),
    [toggleMutate],
  );
  const handleMove = useCallback(
    (id: string, delta: number) => moveMutate({ id, delta }),
    [moveMutate],
  );
  const handleEdit = useCallback((source: SourceConfig) => {
    setEditor(({ id }) => ({ id: id + 1, opened: true, source }));
  }, []);
  const handleRemove = useCallback(
    (id: string) => removeMutate(id),
    [removeMutate],
  );
  const handlePing = useCallback((id: string) => pingMutate(id), [pingMutate]);

  const openAddModal = () => {
    setEditor(({ id }) => ({ id: id + 1, opened: true, source: null }));
  };

  const confirmResetDefaults = () =>
    openConfirmModal({
      title: t.sourcesResetConfirmTitle,
      message: t.sourcesResetConfirmBody,
      confirmLabel: t.sourcesConfirm,
      cancelLabel: t.inspCancel,
      onConfirm: () => resetSources.mutate(),
    });

  return (
    <PageFrame
      icon={IconWorld}
      color="teal"
      title={t.sourcesTitle}
      actions={
        <SourcesHeaderActions
          pingingAll={pingingAll}
          autoSorting={autoSortSources.isPending}
          resetting={resetSources.isPending}
          onPingAll={() => pingAllSources.mutate()}
          onAutoSort={() => autoSortSources.mutate()}
          onReset={confirmResetDefaults}
          onAdd={openAddModal}
        />
      }
      top={
        sources.length > 0 && (
          <StatFilterRow
            activeKey={filter}
            onSelect={(key) =>
              setFilter(key === "all" || filter === key ? "all" : key)
            }
            items={[
              {
                key: "enabled",
                label: t.sourcesSummaryEnabled,
                value: `${summary.enabled}/${sources.length}`,
                color: "teal",
                icon: IconWorld,
              },
              {
                key: "all",
                label: t.sourcesSummaryHealthy,
                value: summary.healthy,
                color: "blue",
                icon: IconCheck,
                active: false,
              },
              {
                key: "circuit_open",
                label: t.sourcesSummaryCircuitOpen,
                value: summary.circuitOpen,
                color: "red",
                icon: IconBolt,
              },
            ]}
          />
        )
      }
      footer={
        <SourceModal
          opened={editor.opened}
          editorId={editor.id}
          onClose={(id) =>
            setEditor((current) =>
              current.id === id ? { ...current, opened: false } : current,
            )
          }
          onExit={(id) =>
            setEditor((current) =>
              current.id === id && !current.opened
                ? { ...current, source: null }
                : current,
            )
          }
          editingSource={editor.source}
        />
      }
    >
      {isLoading ? (
        <M.Stack gap="xs" pb="md">
          {[0, 1, 2, 3].map((item) => (
            <M.Skeleton key={item} height={74} radius="md" />
          ))}
        </M.Stack>
      ) : !sources.length ? (
        <EmptyState
          icon={IconWorld}
          color="teal"
          title={t.sourcesEmptyTitle}
          description={t.sourcesEmptyDesc}
          actions={
            <>
              <ActionButton icon={IconPlus} onClick={openAddModal}>
                {t.sourcesAdd}
              </ActionButton>
              <ActionButton
                secondary
                icon={IconRotate}
                onClick={confirmResetDefaults}
              >
                {t.sourcesReset}
              </ActionButton>
            </>
          }
        />
      ) : !visibleSources.length ? (
        <EmptyState icon={IconWorld} color="teal" title={t.sourcesNoMatch} />
      ) : (
        <M.Stack gap="md" pb="lg">
          <M.Paper withBorder role="list" className={classes.listContainer}>
            {visibleSources.map((source) => (
              <SourceRow
                key={source.id}
                source={source}
                index={indexById.get(source.id) ?? 0}
                totalCount={sources.length}
                probe={pings[source.id]}
                health={healthById.get(source.id)}
                isPinging={
                  pingSource.isPending && pingSource.variables === source.id
                }
                dragDisabled={filter !== "all"}
                isDragging={draggingId === source.id}
                isDragOver={
                  dragOverId === source.id &&
                  draggingId !== null &&
                  draggingId !== source.id
                }
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDrop={handleDropReorder}
                onDragEnd={handleDragEnd}
                onToggle={handleToggle}
                onMove={handleMove}
                onEdit={handleEdit}
                onRemove={handleRemove}
                onPing={handlePing}
              />
            ))}
          </M.Paper>
          <ExternalSitesCard onImport={() => openImportWizard()} />
        </M.Stack>
      )}
    </PageFrame>
  );
}
