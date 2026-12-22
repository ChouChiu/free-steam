import { usePackagesStore } from "@features/packages/renderer";
import * as M from "@mantine/core";
import {
  ActionButton,
  CategoryIcon,
  EmptyState,
  ExternalLinkBadge,
  PageFrame,
  Row,
  StatFilterRow,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { openConfirmModal } from "@shared/renderer/lib/query";
import type { SourceConfig } from "@shared/types/index.ts";
import {
  IconActivity,
  IconBolt,
  IconCheck,
  IconExternalLink,
  IconKey,
  IconPlus,
  IconRotate,
  IconUpload,
  IconWorld,
} from "@tabler/icons-react";
import { type DragEvent, useCallback, useMemo, useState } from "react";
import { sourceNeedsApiKey } from "../shared/sourceClassify";
import {
  useAutoSortSourcesMutation,
  useMoveSourceMutation,
  usePingAllSourcesMutation,
  usePingSourceMutation,
  useRemoveSourceMutation,
  useReorderSourcesMutation,
  useResetSourcesMutation,
  useSourceHealthQuery,
  useSourcesQuery,
  useSourcesStore,
  useToggleSourceMutation,
} from ".";
import { SourceModal } from "./SourceModal";
import { SourceRow } from "./SourceRow";
import { EXTERNAL_MANIFEST_SITES } from "./sourceGuides";

type SourceFilter = "all" | "enabled" | "circuit_open" | "needs_key";

export function SourcesPage() {
  const t = useI18n();
  const { data: sources = [], isLoading } = useSourcesQuery();
  const { data: healthList = [] } = useSourceHealthQuery();
  const { pings, pingingAll } = useSourcesStore();
  const openImportWizard = usePackagesStore((state) => state.openImportWizard);

  const toggleSource = useToggleSourceMutation();
  const moveSource = useMoveSourceMutation();
  const reorderSources = useReorderSourcesMutation();
  const autoSortSources = useAutoSortSourcesMutation();
  const removeSource = useRemoveSourceMutation();
  const resetSources = useResetSourcesMutation();
  const pingSource = usePingSourceMutation();
  const pingAllSources = usePingAllSourcesMutation();

  const [modalOpened, setModalOpened] = useState(false);
  const [editingSource, setEditingSource] = useState<SourceConfig | null>(null);
  const [filter, setFilter] = useState<SourceFilter>("all");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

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
      needsKey: sources.filter(sourceNeedsApiKey).length,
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
      if (filter === "needs_key") return sourceNeedsApiKey(source);
      if (filter === "circuit_open") {
        return (healthById.get(source.id)?.circuit_open_until ?? 0) > now;
      }
      return true;
    });
  }, [filter, healthById, sources]);

  const handleDragOver = useCallback(
    (event: DragEvent<HTMLDivElement>, sourceId: string) => {
      event.preventDefault();
      if (draggingId && draggingId !== sourceId) setDropTargetId(sourceId);
    },
    [draggingId],
  );

  const handleDragLeave = useCallback(() => setDropTargetId(null), []);

  const handleDragEnd = useCallback(() => {
    setDraggingId(null);
    setDropTargetId(null);
  }, []);

  const { mutate: reorderMutate } = reorderSources;
  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>, targetId: string) => {
      event.preventDefault();
      const sourceId = draggingId;
      setDraggingId(null);
      setDropTargetId(null);
      if (!sourceId || sourceId === targetId) return;
      const orderedIds = sources.map((source) => source.id);
      const fromIndex = orderedIds.indexOf(sourceId);
      const toIndex = orderedIds.indexOf(targetId);
      if (fromIndex !== -1 && toIndex !== -1) {
        orderedIds.splice(toIndex, 0, ...orderedIds.splice(fromIndex, 1));
        reorderMutate(orderedIds);
      }
    },
    [draggingId, reorderMutate, sources],
  );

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
    setEditingSource(source);
    setModalOpened(true);
  }, []);
  const handleRemove = useCallback(
    (id: string) => removeMutate(id),
    [removeMutate],
  );
  const handlePing = useCallback((id: string) => pingMutate(id), [pingMutate]);

  const openAddModal = () => {
    setEditingSource(null);
    setModalOpened(true);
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
      subtitle={t.sourcesSubtitle}
      actions={
        <>
          <ActionButton
            secondary
            size="sm"
            icon={IconActivity}
            loading={pingingAll}
            onClick={() => pingAllSources.mutate()}
          >
            {t.sourcesPingAll}
          </ActionButton>
          <ActionButton
            secondary
            size="sm"
            icon={IconBolt}
            loading={autoSortSources.isPending}
            onClick={() => autoSortSources.mutate()}
          >
            {t.sourcesAutoSort}
          </ActionButton>
          <ActionButton
            secondary
            size="sm"
            icon={IconRotate}
            loading={resetSources.isPending}
            onClick={confirmResetDefaults}
          >
            {t.sourcesReset}
          </ActionButton>
          <ActionButton size="sm" icon={IconPlus} onClick={openAddModal}>
            {t.sourcesAdd}
          </ActionButton>
        </>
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
              {
                key: "needs_key",
                label: t.sourcesSummaryNeedsKey,
                value: summary.needsKey,
                color: "orange",
                icon: IconKey,
              },
            ]}
          />
        )
      }
      footer={
        <SourceModal
          opened={modalOpened}
          onClose={() => setModalOpened(false)}
          onExit={() => setEditingSource(null)}
          editingSource={editingSource}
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
        <M.Stack gap="xs" pb="md">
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
              isDropTarget={dropTargetId === source.id}
              onDragStart={setDraggingId}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onDragEnd={handleDragEnd}
              onToggle={handleToggle}
              onMove={handleMove}
              onEdit={handleEdit}
              onRemove={handleRemove}
              onPing={handlePing}
            />
          ))}

          <M.Paper withBorder p="md" mt="xs">
            <M.Stack gap="sm">
              <M.Group justify="space-between" gap="sm">
                <Row gap="sm" miw={0} flex={1}>
                  <CategoryIcon icon={IconExternalLink} color="indigo" />
                  <M.Stack gap={2} miw={0}>
                    <M.Text fw={600} size="sm">
                      {t.sourcesExternalTitle}
                    </M.Text>
                    <M.Text size="xs">{t.sourcesExternalDesc}</M.Text>
                  </M.Stack>
                </Row>
                <ActionButton
                  secondary
                  size="sm"
                  className="no-shrink"
                  icon={IconUpload}
                  iconSize={14}
                  onClick={() => openImportWizard()}
                >
                  {t.actionImport}
                </ActionButton>
              </M.Group>
              <M.Group gap={6}>
                {EXTERNAL_MANIFEST_SITES.map((site) => (
                  <ExternalLinkBadge
                    key={site.url}
                    href={site.url}
                    size="sm"
                    variant="outline"
                    color="gray"
                  >
                    {site.label}
                  </ExternalLinkBadge>
                ))}
              </M.Group>
            </M.Stack>
          </M.Paper>
        </M.Stack>
      )}
    </PageFrame>
  );
}
