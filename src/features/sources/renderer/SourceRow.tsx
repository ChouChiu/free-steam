import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  IconButton,
  Row,
  SECONDARY_TEXT,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { openConfirmModal } from "@shared/renderer/lib/query";
import type {
  ProbeResult,
  SourceConfig,
  SourceHealth,
} from "@shared/types/index.ts";
import {
  IconAlertTriangle,
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconGripVertical,
  IconKey,
  IconPencil,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { type DragEvent, type KeyboardEvent, memo } from "react";
import {
  isCdnSource,
  resolveSourceAdapter,
  sourceNeedsApiKey,
} from "../shared/sourceClassify";
import classes from "./SourcesPage.module.css";

function latencyMeta(ms: number | null, ok: boolean) {
  if (!ok) return { color: "red", icon: IconX };
  if (ms === null) return { color: undefined, icon: IconCheck };
  if (ms < 500) return { color: "teal", icon: IconCheck };
  if (ms < 1500) return { color: "orange", icon: IconAlertTriangle };
  return { color: "red", icon: IconAlertTriangle };
}

export interface SourceRowProps {
  source: SourceConfig;
  index: number;
  totalCount: number;
  probe?: ProbeResult;
  health?: SourceHealth;
  isPinging: boolean;
  dragDisabled: boolean;
  isDragging: boolean;
  isDragOver: boolean;
  onDragStart: (sourceId: string) => void;
  onDragOver: (sourceId: string) => void;
  onDrop: (sourceId: string, targetId: string) => void;
  onDragEnd: () => void;
  onToggle: (sourceId: string, enabled: boolean) => void;
  onMove: (sourceId: string, delta: number) => void;
  onEdit: (source: SourceConfig) => void;
  onRemove: (sourceId: string) => void;
  onPing: (sourceId: string) => void;
}

export const SourceRow = memo(function SourceRow({
  source,
  index,
  totalCount,
  probe,
  health,
  isPinging,
  dragDisabled,
  isDragging,
  isDragOver,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onToggle,
  onMove,
  onEdit,
  onRemove,
  onPing,
}: SourceRowProps) {
  const t = useI18n();

  const adapter = resolveSourceAdapter(source);
  const isCdn = isCdnSource(source);
  const hasApiKey =
    source.kind === "http_api" && Boolean(source.api_key?.trim());
  const needsApiKey = sourceNeedsApiKey(source);
  const hasHeaders = Object.keys(source.headers ?? {}).length > 0;

  const isCircuitOpen = Boolean(
    health && health.circuit_open_until > Date.now(),
  );
  const totalAttempts = health ? health.success_count + health.fail_count : 0;
  const successRatePct =
    totalAttempts && health
      ? Math.round((health.success_count / totalAttempts) * 100)
      : null;
  const latencyMs = probe?.latency_ms ?? (health?.ewma_ms || null);
  const latency =
    latencyMs !== null
      ? latencyMeta(latencyMs, probe ? probe.ok : !isCircuitOpen)
      : null;

  const kindBadge =
    adapter === "steam_cdn"
      ? { color: "cyan", label: t.sourcesBadgeSteamCdn }
      : adapter === "hydrator"
        ? { color: "orange", label: t.sourcesBadgeHydrator }
        : adapter === "key_db"
          ? { color: "indigo", label: t.sourcesBadgeKeyDb }
          : adapter === "key_lua"
            ? { color: "indigo", label: t.sourcesBadgeKeyLua }
            : adapter === "depot_index"
              ? { color: "blue", label: t.sourcesBadgeDepotIndex }
              : adapter === "bundle_archive"
                ? { color: "green", label: t.sourcesBadgeArchive }
                : isCdn
                  ? { color: "teal", label: t.sourcesBadgeCdn }
                  : source.kind === "git_hub_repo"
                    ? { color: "blue", label: t.sourcesBadgeGithub }
                    : { color: "blue", label: t.sourcesBadgeHttp };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!event.altKey || dragDisabled) return;
    if (event.key === "ArrowUp" && index > 0) {
      event.preventDefault();
      onMove(source.id, -1);
    } else if (event.key === "ArrowDown" && index < totalCount - 1) {
      event.preventDefault();
      onMove(source.id, 1);
    }
  };

  const handleNativeDragStart = (event: DragEvent<HTMLDivElement>) => {
    if (dragDisabled) return;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", source.id);
    onDragStart(source.id);
  };

  const handleNativeDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (dragDisabled) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    onDragOver(source.id);
  };

  const handleNativeDrop = (event: DragEvent<HTMLDivElement>) => {
    if (dragDisabled) return;
    event.preventDefault();
    const draggedId = event.dataTransfer.getData("text/plain");
    onDrop(draggedId, source.id);
  };

  return (
    <M.Box
      role="listitem"
      draggable={!dragDisabled}
      onDragStart={handleNativeDragStart}
      onDragOver={handleNativeDragOver}
      onDrop={handleNativeDrop}
      onDragEnd={onDragEnd}
      onKeyDown={handleKeyDown}
      className={`${classes.row} ${source.enabled ? "" : classes.dimmed} ${isDragging ? classes.dragging : ""} ${isDragOver ? classes.dragOver : ""}`}
    >
      <M.Group justify="space-between" gap="sm" wrap="wrap">
        <Row gap="sm" miw={0} className={classes.mainCol}>
          {!dragDisabled && (
            <M.ActionIcon
              variant="default"
              size="input-xs"
              aria-label={`${t.sourcesDragHandle}: ${source.name}`}
              className={classes.dragHandle}
            >
              <IconGripVertical size={14} stroke={1.75} aria-hidden="true" />
            </M.ActionIcon>
          )}
          <M.Text
            size="xs"
            ff="monospace"
            fw={500}
            c={SECONDARY_TEXT}
            className={classes.rankIndex}
            aria-label={`${t.sourcesPriorityLabel} ${index + 1}`}
          >
            #{index + 1}
          </M.Text>
          <M.Switch
            size="sm"
            checked={source.enabled}
            aria-label={`${t.ariaSourceToggle}: ${source.name}`}
            onChange={(event) =>
              onToggle(source.id, event.currentTarget.checked)
            }
          />
          <M.Stack gap={2} miw={0} flex={1}>
            <M.Group gap="xs">
              <M.Text fw={600} size="sm" c={BRIGHT_TEXT} lineClamp={1}>
                {source.name}
              </M.Text>
              <StatusBadge color={kindBadge.color}>
                {kindBadge.label}
              </StatusBadge>
              {isCircuitOpen && (
                <StatusBadge
                  color="red"
                  leftSection={<AppIcon icon={IconAlertTriangle} size={11} />}
                >
                  {t.sourcesBadgeCircuitOpen}
                </StatusBadge>
              )}
              {hasApiKey && (
                <StatusBadge
                  color="teal"
                  leftSection={<AppIcon icon={IconCheck} size={11} />}
                >
                  {t.sourcesBadgeKeySet}
                </StatusBadge>
              )}
              {!hasApiKey && needsApiKey && (
                <StatusBadge
                  color="orange"
                  leftSection={<AppIcon icon={IconKey} size={11} />}
                >
                  {t.sourcesBadgeKeyNeeded}
                </StatusBadge>
              )}
              {hasHeaders && (
                <StatusBadge variant="default">
                  {t.sourcesBadgeHeaders}
                </StatusBadge>
              )}
              {successRatePct !== null && (
                <M.Text size="xs" ff="monospace" c={SECONDARY_TEXT}>
                  {successRatePct}%
                </M.Text>
              )}
            </M.Group>
            <M.Text
              size="xs"
              ff="monospace"
              c={SECONDARY_TEXT}
              lineClamp={1}
              className="selectable"
            >
              {source.repo_or_url}
            </M.Text>
          </M.Stack>
        </Row>

        <M.Group gap={4} className={classes.actionsCol}>
          {latency && (
            <StatusBadge
              size="sm"
              variant={latency.color ? "outline" : "default"}
              color={latency.color}
              leftSection={<AppIcon icon={latency.icon} size={11} />}
              className={classes.noShrink}
            >
              {probe && !probe.ok ? "ERR" : `${latencyMs} ms`}
            </StatusBadge>
          )}
          <ActionButton
            secondary
            size="xs"
            loading={isPinging}
            onClick={() => onPing(source.id)}
          >
            {t.sourcesPing}
          </ActionButton>
          <IconButton
            size="input-xs"
            icon={IconArrowUp}
            iconSize={14}
            label={`${t.sourcesMoveUp}: ${source.name}`}
            disabled={index === 0}
            onClick={() => onMove(source.id, -1)}
          />
          <IconButton
            size="input-xs"
            icon={IconArrowDown}
            iconSize={14}
            label={`${t.sourcesMoveDown}: ${source.name}`}
            disabled={index === totalCount - 1}
            onClick={() => onMove(source.id, 1)}
          />
          <IconButton
            size="input-xs"
            icon={IconPencil}
            iconSize={14}
            label={`${t.sourcesEdit}: ${source.name}`}
            onClick={() => onEdit(source)}
          />
          <IconButton
            size="input-xs"
            icon={IconTrash}
            iconSize={14}
            c="var(--mantine-color-red-text)"
            label={`${t.sourcesDelete}: ${source.name}`}
            onClick={() =>
              openConfirmModal({
                title: t.sourcesDeleteConfirmTitle,
                message: `${source.name} — ${t.sourcesDeleteConfirmBody}`,
                confirmLabel: t.sourcesDelete,
                cancelLabel: t.inspCancel,
                confirmColor: "red",
                onConfirm: () => onRemove(source.id),
              })
            }
          />
        </M.Group>
      </M.Group>
    </M.Box>
  );
});
