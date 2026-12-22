import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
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
import { type CSSProperties, type KeyboardEvent, memo } from "react";
import {
  isCdnSource,
  isDepotHydrator,
  isDepotKeysDbSource,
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
  onToggle,
  onMove,
  onEdit,
  onRemove,
  onPing,
}: SourceRowProps) {
  const t = useI18n();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: source.id, disabled: dragDisabled });

  const isHydrator = isDepotHydrator(source);
  const isKeyDb = isDepotKeysDbSource(source);
  const isCdn = isCdnSource(source);
  const hasApiKey =
    source.kind === "http_api" && Boolean(source.api_key?.trim());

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

  const dragStyle: CSSProperties | undefined =
    transform || transition
      ? {
          transform: CSS.Transform.toString(transform),
          transition,
        }
      : undefined;

  return (
    <div ref={setNodeRef} style={dragStyle}>
      <M.Paper
        withBorder
        p="sm"
        onKeyDown={handleKeyDown}
        className={`${classes.card} ${source.enabled ? "" : classes.dimmed} ${isDragging ? classes.dragging : ""}`}
      >
        <M.Group justify="space-between" gap="sm" wrap="wrap">
          <Row gap="sm" miw={0} className={classes.mainCol}>
            {!dragDisabled && (
              <M.ActionIcon
                variant="default"
                size="input-xs"
                aria-label={`${t.sourcesDragHandle}: ${source.name}`}
                className={classes.dragHandle}
                {...attributes}
                {...listeners}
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
    </div>
  );
});
