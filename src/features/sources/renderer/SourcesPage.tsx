import { usePackagesStore } from "@features/packages/renderer";
import {
  Badge,
  Button,
  Group,
  Paper,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  ThemeIcon,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { EmptyState } from "@shared/renderer/components/EmptyState";
import { PageHeader } from "@shared/renderer/components/PageHeader";
import { SmoothScrollArea } from "@shared/renderer/components/SmoothScrollArea";
import { StatFilterCard } from "@shared/renderer/components/StatFilterCard";
import { useI18n } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
import { openExternalLink } from "@shared/renderer/lib/desktop";
import type { SourceConfig, SourceHealth } from "@shared/types/index.ts";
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
import { AddSourceModal } from "./AddSourceModal";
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
  useToggleSourceMutation,
} from "./queries";
import { SourceRow } from "./SourceRow";
import rowClasses from "./SourceRow.module.css";
import { sourceNeedsKey } from "./sourceKeyRequired";
import { useSourcesStore } from "./store";

type SourceFilter = "all" | "enabled" | "circuit_open" | "needs_key";

// Ordered by live-measured response latency (2026-12-21 verification)
const EXTERNAL_MANIFEST_SITES = [
  { label: "ManiLuaHub", url: "https://maniluahub.com/zh" },
  { label: "SMD", url: "https://smd.mcbabel.de/" },
  { label: "LuaTools", url: "https://lua.tools/" },
  { label: "ManifestHub UK", url: "https://steamtools.manifesthub.uk/" },
  { label: "TrioNine ManifestHub", url: "https://manifesthub.trionine.com/" },
  { label: "SteamLua", url: "https://steamlua.com/" },
  { label: "Centric's Manifests", url: "https://c3ntr1c.xyz/" },
  { label: "ManiLua", url: "https://manilua.steamtools.app/" },
  { label: "3A 社区清单站合集", url: "https://3a.lol/t/topic/12896" },
  {
    label: "SteamManifestGen",
    url: "https://steammanifestgen.com/steam-depot-manifest",
  },
  { label: "SteamTools.games", url: "https://steamtools.games/" },
  { label: "Walftech", url: "https://walftech.com/" },
] as const;

export function SourcesPage() {
  const t = useI18n();
  const { data: sources = [], isLoading } = useSourcesQuery();
  const { data: healthList = [] } = useSourceHealthQuery();
  const pings = useSourcesStore((s) => s.pings);
  const pingingAll = useSourcesStore((s) => s.pingingAll);
  const openImportWizard = usePackagesStore((s) => s.openImportWizard);

  const toggleSource = useToggleSourceMutation();
  const moveSource = useMoveSourceMutation();
  const reorderSources = useReorderSourcesMutation();
  const autoSort = useAutoSortSourcesMutation();
  const removeSource = useRemoveSourceMutation();
  const resetSources = useResetSourcesMutation();
  const pingSource = usePingSourceMutation();
  const pingAll = usePingAllSourcesMutation();

  const [addOpen, setAddOpen] = useState(false);
  const [editingSource, setEditingSource] = useState<SourceConfig | null>(null);
  const [pingingId, setPingingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<SourceFilter>("all");
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const healthById = useMemo(() => {
    const map = new Map<string, SourceHealth>();
    for (const h of healthList) map.set(h.source_id, h);
    return map;
  }, [healthList]);

  const indexById = useMemo(() => {
    const map = new Map<string, number>();
    sources.forEach((s, idx) => {
      map.set(s.id, idx);
    });
    return map;
  }, [sources]);

  const stats = useMemo(() => {
    const now = Date.now();
    const enabled = sources.filter((s) => s.enabled).length;
    const needsKey = sources.filter(sourceNeedsKey).length;
    const circuitOpen = sources.filter((s) => {
      const h = healthById.get(s.id);
      return Boolean(h && h.circuit_open_until > now);
    }).length;
    const healthy = sources.filter((s) => {
      const p = pings[s.id];
      if (p) return p.ok;
      const h = healthById.get(s.id);
      return Boolean(h && h.success_count > 0 && h.circuit_open_until <= now);
    }).length;
    return { enabled, needsKey, circuitOpen, healthy, total: sources.length };
  }, [healthById, pings, sources]);

  const visibleSources = useMemo(() => {
    const now = Date.now();
    return sources.filter((s) => {
      if (filter === "enabled") return s.enabled;
      if (filter === "needs_key") return sourceNeedsKey(s);
      if (filter === "circuit_open") {
        const h = healthById.get(s.id);
        return Boolean(h && h.circuit_open_until > now);
      }
      return true;
    });
  }, [filter, healthById, sources]);

  const canDrag = filter === "all";

  const handleDragStart = useCallback((id: string) => {
    setDragId(id);
  }, []);

  const handleDragOver = useCallback(
    (e: DragEvent<HTMLDivElement>, id: string) => {
      e.preventDefault();
      if (dragId && dragId !== id) setDropTargetId(id);
    },
    [dragId],
  );

  const handleDragLeave = useCallback(() => {
    setDropTargetId(null);
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>, targetId: string) => {
      e.preventDefault();
      const sourceId = dragId;
      setDragId(null);
      setDropTargetId(null);
      if (!sourceId || sourceId === targetId) return;
      const oldIdx = sources.findIndex((s) => s.id === sourceId);
      const newIdx = sources.findIndex((s) => s.id === targetId);
      if (oldIdx === -1 || newIdx === -1) return;
      const next = [...sources];
      const [moved] = next.splice(oldIdx, 1);
      next.splice(newIdx, 0, moved);
      reorderSources.mutate(next.map((s) => s.id));
    },
    [dragId, reorderSources, sources],
  );

  const handleDragEnd = useCallback(() => {
    setDragId(null);
    setDropTargetId(null);
  }, []);

  const handlePingOne = async (id: string) => {
    setPingingId(id);
    try {
      await pingSource.mutateAsync(id);
    } finally {
      setPingingId(null);
    }
  };

  const handleReset = () => {
    modals.openConfirmModal({
      title: t.sourcesResetConfirmTitle,
      children: <Text size="sm">{t.sourcesResetConfirmBody}</Text>,
      labels: { confirm: t.sourcesConfirm, cancel: t.inspCancel },
      onConfirm: () => resetSources.mutate(),
    });
  };

  return (
    <Stack h="100%" gap="md" pt="md" px="md" pb={0}>
      <PageHeader
        icon={<IconWorld size={18} color={iconColor("teal")} />}
        color="teal"
        title={t.sourcesTitle}
        subtitle={t.sourcesSubtitle}
        actions={
          <>
            <Button
              size="sm"
              variant="default"
              loading={pingingAll}
              leftSection={<IconActivity size={15} aria-hidden="true" />}
              onClick={() => pingAll.mutate()}
            >
              {t.sourcesPingAll}
            </Button>
            <Button
              size="sm"
              variant="default"
              loading={autoSort.isPending}
              leftSection={<IconBolt size={15} aria-hidden="true" />}
              onClick={() => autoSort.mutate()}
            >
              {t.sourcesAutoSort}
            </Button>
            <Button
              size="sm"
              variant="default"
              loading={resetSources.isPending}
              leftSection={<IconRotate size={15} aria-hidden="true" />}
              onClick={handleReset}
            >
              {t.sourcesReset}
            </Button>
            <Button
              size="sm"
              leftSection={<IconPlus size={15} aria-hidden="true" />}
              onClick={() => {
                setEditingSource(null);
                setAddOpen(true);
              }}
            >
              {t.sourcesAdd}
            </Button>
          </>
        }
      />

      {sources.length > 0 ? (
        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
          <StatFilterCard
            label={t.sourcesSummaryEnabled}
            value={`${stats.enabled}/${stats.total}`}
            color="teal"
            icon={<IconWorld size={15} />}
            active={filter === "enabled"}
            onClick={() => setFilter(filter === "enabled" ? "all" : "enabled")}
          />
          <StatFilterCard
            label={t.sourcesSummaryHealthy}
            value={stats.healthy}
            color="blue"
            icon={<IconCheck size={15} />}
            active={false}
            onClick={() => setFilter("all")}
          />
          <StatFilterCard
            label={t.sourcesSummaryCircuitOpen}
            value={stats.circuitOpen}
            color="red"
            icon={<IconBolt size={15} />}
            active={filter === "circuit_open"}
            onClick={() =>
              setFilter(filter === "circuit_open" ? "all" : "circuit_open")
            }
          />
          <StatFilterCard
            label={t.sourcesSummaryNeedsKey}
            value={stats.needsKey}
            color="orange"
            icon={<IconKey size={15} />}
            active={filter === "needs_key"}
            onClick={() =>
              setFilter(filter === "needs_key" ? "all" : "needs_key")
            }
          />
        </SimpleGrid>
      ) : null}

      <SmoothScrollArea flex={1} mih={0}>
        {isLoading ? (
          <Stack gap="xs" pb="md">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} height={74} radius="md" />
            ))}
          </Stack>
        ) : sources.length === 0 ? (
          <EmptyState
            icon={<IconWorld size={26} color={iconColor("teal")} />}
            title={t.sourcesEmptyTitle}
            description={t.sourcesEmptyDesc}
            actions={
              <>
                <Button
                  leftSection={<IconPlus size={15} aria-hidden="true" />}
                  onClick={() => {
                    setEditingSource(null);
                    setAddOpen(true);
                  }}
                >
                  {t.sourcesAdd}
                </Button>
                <Button
                  variant="default"
                  leftSection={<IconRotate size={15} aria-hidden="true" />}
                  onClick={handleReset}
                >
                  {t.sourcesReset}
                </Button>
              </>
            }
          />
        ) : visibleSources.length === 0 ? (
          <EmptyState
            icon={<IconWorld size={24} color={iconColor("teal")} />}
            title={t.sourcesNoMatch}
          />
        ) : (
          <Stack gap="xs" pb="md">
            <Stack gap="xs">
              {visibleSources.map((src) => {
                const realIdx = indexById.get(src.id) ?? 0;
                return (
                  <SourceRow
                    key={src.id}
                    source={src}
                    index={realIdx}
                    total={sources.length}
                    probe={pings[src.id]}
                    health={healthById.get(src.id)}
                    pinging={pingingId === src.id}
                    dragDisabled={!canDrag}
                    isDragging={dragId === src.id}
                    isDropTarget={dropTargetId === src.id}
                    onDragStart={handleDragStart}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onDragEnd={handleDragEnd}
                    onToggle={(enabled) =>
                      toggleSource.mutate({ id: src.id, enabled })
                    }
                    onMove={(delta) => moveSource.mutate({ id: src.id, delta })}
                    onEdit={() => {
                      setEditingSource(src);
                      setAddOpen(true);
                    }}
                    onRemove={() => removeSource.mutate(src.id)}
                    onPing={() => void handlePingOne(src.id)}
                  />
                );
              })}
            </Stack>

            <Paper withBorder p="md" mt="xs">
              <Stack gap="sm">
                <Group justify="space-between" gap="sm">
                  <Group gap="sm" wrap="nowrap" miw={0} flex={1}>
                    <ThemeIcon
                      size={28}
                      variant="default"
                      aria-hidden="true"
                      className={rowClasses.noShrink}
                    >
                      <IconExternalLink size={15} color={iconColor("indigo")} />
                    </ThemeIcon>
                    <Stack gap={2} miw={0}>
                      <Text fw={600} size="sm">
                        {t.sourcesExternalTitle}
                      </Text>
                      <Text size="xs">{t.sourcesExternalDesc}</Text>
                    </Stack>
                  </Group>
                  <Button
                    size="sm"
                    variant="default"
                    className={rowClasses.noShrink}
                    leftSection={<IconUpload size={14} aria-hidden="true" />}
                    onClick={() => openImportWizard()}
                  >
                    {t.actionImport}
                  </Button>
                </Group>
                <Group gap={6}>
                  {EXTERNAL_MANIFEST_SITES.map((site) => (
                    <Badge
                      key={site.url}
                      component="a"
                      href={site.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => openExternalLink(site.url, e)}
                      size="sm"
                      variant="outline"
                      color="gray"
                      className={rowClasses.clickableBadge}
                      rightSection={
                        <IconExternalLink size={11} aria-hidden="true" />
                      }
                    >
                      {site.label}
                    </Badge>
                  ))}
                </Group>
              </Stack>
            </Paper>
          </Stack>
        )}
      </SmoothScrollArea>

      <AddSourceModal
        opened={addOpen}
        onClose={() => setAddOpen(false)}
        onExitTransitionEnd={() => setEditingSource(null)}
        editingSource={editingSource}
      />
    </Stack>
  );
}
