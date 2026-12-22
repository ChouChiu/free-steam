import * as M from "@mantine/core";
import {
  ActionButton,
  BRIGHT_TEXT,
  ExternalLinkBadge,
  IconButton,
  Row,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n, useLang } from "@shared/renderer/i18n";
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
  isDepotHydrator,
  isDepotKeysDbSource,
  sourceNeedsApiKey,
} from "../shared/sourceClassify";
import { findApiKeyGuide } from "./sourceGuides";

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
  isDropTarget: boolean;
  onDragStart: (sourceId: string) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>, sourceId: string) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLDivElement>, sourceId: string) => void;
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
  isDropTarget,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onToggle,
  onMove,
  onEdit,
  onRemove,
  onPing,
}: SourceRowProps) {
  const t = useI18n();
  const lang = useLang();

  const isHydrator = isDepotHydrator(source);
  const isKeyDb = isDepotKeysDbSource(source);
  const isCdn = isCdnSource(source);
  const hasApiKey =
    source.kind === "http_api" && Boolean(source.api_key?.trim());
  const needsKey = sourceNeedsApiKey(source);
  const guide = findApiKeyGuide(source.id, source.repo_or_url);

  const isCircuitOpen = Boolean(
    health && health.circuit_open_until > Date.now(),
  );
  const totalAttempts = health ? health.success_count + health.fail_count : 0;
  const successRatePct =
    totalAttempts && health
      ? Math.round((health.success_count / totalAttempts) * 100)
      : null;
  const latencyMs = probe?.latency_ms ?? (health?.ewma_ms || null);

  const kindBadge = isHydrator
    ? { color: "violet", label: t.sourcesBadgeHydrator }
    : isKeyDb
      ? { color: "indigo", label: t.sourcesBadgeKeyDb }
      : isCdn
        ? { color: "teal", label: t.sourcesBadgeCdn }
        : { color: "blue", label: t.sourcesBadgeGithub };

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

  return (
    <M.Paper
      withBorder
      p="sm"
      draggable={!dragDisabled}
      onDragStart={() => onDragStart(source.id)}
      onDragOver={(event) => onDragOver(event, source.id)}
      onDragLeave={onDragLeave}
      onDrop={(event) => onDrop(event, source.id)}
      onDragEnd={onDragEnd}
      onKeyDown={handleKeyDown}
      className={`fs-src-card ${source.enabled ? "" : "fs-dim"} ${isDragging ? "fs-dragging" : ""} ${isDropTarget ? "ring-active" : ""}`}
    >
      <M.Group justify="space-between" gap="sm" wrap="wrap">
        <Row gap="sm" miw={0} style={{ flex: "1 1 240px" }}>
          {!dragDisabled && (
            <IconButton
              size="input-xs"
              icon={IconGripVertical}
              label={`${t.sourcesDragHandle}: ${source.name}`}
              tooltip={t.sourcesDragHandle}
              className="fs-grab"
            />
          )}
          <StatusBadge
            size="sm"
            variant="default"
            aria-label={`${t.sourcesPriorityLabel} ${index + 1}`}
            className="no-shrink"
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
              {hasApiKey ? (
                <StatusBadge color="teal">{t.sourcesBadgeKeySet}</StatusBadge>
              ) : needsKey ? (
                <StatusBadge color="orange">
                  {t.sourcesBadgeKeyNeeded}
                </StatusBadge>
              ) : null}
              {successRatePct !== null && (
                <StatusBadge variant="default">{successRatePct}%</StatusBadge>
              )}
            </M.Group>
            <Row>
              <M.Text
                size="xs"
                ff="monospace"
                lineClamp={1}
                className="selectable"
              >
                {source.repo_or_url}
              </M.Text>
              {needsKey && guide && (
                <M.Tooltip
                  label={lang === "zh-cn" ? guide.hintZh : guide.hintEn}
                  maw={300}
                  multiline
                >
                  <ExternalLinkBadge
                    href={guide.docsUrl}
                    size="xs"
                    variant="outline"
                    color="orange"
                    className="clickable-badge no-shrink"
                  >
                    {t.sourcesGetKey}
                  </ExternalLinkBadge>
                </M.Tooltip>
              )}
            </Row>
          </M.Stack>
        </Row>

        <M.Group
          gap={6}
          className="no-shrink"
          style={{ marginInlineStart: "auto" }}
        >
          {latencyMs !== null && (
            <StatusBadge
              size="sm"
              color={latencyBadgeColor(
                latencyMs,
                probe ? probe.ok : !isCircuitOpen,
              )}
              className="no-shrink"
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
