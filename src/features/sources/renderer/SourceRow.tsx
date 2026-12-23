import * as M from "@mantine/core";
import {
  ActionButton,
  BRIGHT_TEXT,
  IconButton,
  Row,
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
  IconArrowDown,
  IconArrowUp,
  IconGripVertical,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react";
import { type DragEvent, type KeyboardEvent, memo } from "react";
import {
  isCdnSource,
  resolveSourceAdapter,
  sourceNeedsApiKey,
} from "../shared/sourceClassify";
import classes from "./SourcesPage.module.css";

function latencyBadgeColor(ms: number | null, ok: boolean): string {
  if (!ok) return "red";
  if (ms === null) return "gray";
  if (ms < 500) return "teal";
  if (ms < 1500) return "orange";
  return "red";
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

  const kindBadge =
    adapter === "steam_cdn"
      ? { color: "cyan", label: t.sourcesBadgeSteamCdn }
      : adapter === "hydrator"
        ? { color: "violet", label: t.sourcesBadgeHydrator }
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
    <M.Paper
      draggable={!dragDisabled}
      onDragStart={handleNativeDragStart}
      onDragOver={handleNativeDragOver}
      onDrop={handleNativeDrop}
      onDragEnd={onDragEnd}
      withBorder
      p="sm"
      onKeyDown={handleKeyDown}
      className={`${classes.card} ${source.enabled ? "" : classes.dimmed} ${isDragging ? classes.dragging : ""} ${isDragOver ? classes.dragOver : ""}`}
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
              <IconGripVertical size={15} aria-hidden="true" />
            </M.ActionIcon>
          )}
          <StatusBadge
            size="sm"
            variant="default"
            aria-label={`${t.sourcesPriorityLabel} ${index + 1}`}
            className={classes.noShrink}
          >
            #{index + 1}
          </StatusBadge>
          <M.Switch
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
                <StatusBadge color="red">
                  {t.sourcesBadgeCircuitOpen}
                </StatusBadge>
              )}
              {hasApiKey && (
                <StatusBadge color="teal">{t.sourcesBadgeKeySet}</StatusBadge>
              )}
              {!hasApiKey && needsApiKey && (
                <StatusBadge color="orange">
                  {t.sourcesBadgeKeyNeeded}
                </StatusBadge>
              )}
              {hasHeaders && (
                <StatusBadge variant="default">
                  {t.sourcesBadgeHeaders}
                </StatusBadge>
              )}
              {successRatePct !== null && (
                <StatusBadge variant="default">{successRatePct}%</StatusBadge>
              )}
            </M.Group>
            <M.Text
              size="xs"
              ff="monospace"
              lineClamp={1}
              className="selectable"
            >
              {source.repo_or_url}
            </M.Text>
          </M.Stack>
        </Row>

        <M.Group gap={6} className={classes.actionsCol}>
          {latencyMs !== null && (
            <StatusBadge
              size="sm"
              color={latencyBadgeColor(
                latencyMs,
                probe ? probe.ok : !isCircuitOpen,
              )}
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
            label={`${t.sourcesMoveUp}: ${source.name}`}
            disabled={index === 0}
            onClick={() => onMove(source.id, -1)}
          />
          <IconButton
            size="input-xs"
            icon={IconArrowDown}
            label={`${t.sourcesMoveDown}: ${source.name}`}
            disabled={index === totalCount - 1}
            onClick={() => onMove(source.id, 1)}
          />
          <IconButton
            size="input-xs"
            icon={IconPencil}
            label={`${t.sourcesEdit}: ${source.name}`}
            onClick={() => onEdit(source)}
          />
          <IconButton
            size="input-xs"
            icon={IconTrash}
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
    </M.Paper>
  );
});
