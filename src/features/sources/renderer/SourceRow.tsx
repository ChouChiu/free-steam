import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Paper,
  Stack,
  Switch,
  Text,
  Tooltip,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { useI18n, useLang } from "@shared/renderer/i18n";
import { openExternalLink } from "@shared/renderer/lib/desktop";
import type {
  ProbeResult,
  SourceConfig,
  SourceHealth,
} from "@shared/types/index.ts";
import {
  IconArrowDown,
  IconArrowUp,
  IconExternalLink,
  IconGripVertical,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react";
import { type DragEvent, type KeyboardEvent, memo } from "react";
import { getSourceKeyGuide } from "./keyGuides";
import classes from "./SourceRow.module.css";
import { sourceNeedsKey } from "./sourceKeyRequired";

function latencyColor(ms: number | null, ok: boolean): string {
  if (!ok) return "red";
  if (ms === null) return "gray";
  if (ms < 500) return "teal";
  if (ms < 1500) return "orange";
  return "red";
}

export const SourceRow = memo(function SourceRow({
  source,
  index,
  total,
  probe,
  health,
  pinging,
  dragDisabled = false,
  isDragging = false,
  isDropTarget = false,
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
}: {
  source: SourceConfig;
  index: number;
  total: number;
  probe: ProbeResult | undefined;
  health: SourceHealth | undefined;
  pinging: boolean;
  dragDisabled?: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  onDragStart?: (id: string) => void;
  onDragOver?: (e: DragEvent<HTMLDivElement>, id: string) => void;
  onDragLeave?: () => void;
  onDrop?: (e: DragEvent<HTMLDivElement>, id: string) => void;
  onDragEnd?: () => void;
  onToggle: (enabled: boolean) => void;
  onMove: (delta: number) => void;
  onEdit: () => void;
  onRemove: () => void;
  onPing: () => void;
}) {
  const t = useI18n();
  const lang = useLang();

  const isHttp = source.kind === "http_api";
  const lowerUrl = source.repo_or_url.trim().toLowerCase();
  const isKeyDb = isHttp && lowerUrl.endsWith("depotkeys.json");
  const isHydrator =
    isHttp &&
    source.repo_or_url.includes("{depotid}") &&
    source.repo_or_url.includes("{manifestid}");
  const isCdn =
    isHttp &&
    !isKeyDb &&
    !isHydrator &&
    (lowerUrl.includes("jsdelivr.net") || lowerUrl.includes(".r2.dev"));
  const hasApiKey = isHttp && Boolean(source.api_key?.trim());
  const needsApiKey = sourceNeedsKey(source);
  const keyGuide = getSourceKeyGuide(source);
  const keyGuideHint = keyGuide
    ? lang === "zh-cn"
      ? keyGuide.hintZh
      : keyGuide.hintEn
    : "";

  const circuitOpen = Boolean(health && health.circuit_open_until > Date.now());
  const totalAttempts = health ? health.success_count + health.fail_count : 0;
  const successPct =
    totalAttempts > 0 && health
      ? Math.round((health.success_count / totalAttempts) * 100)
      : null;
  const displayMs = probe?.latency_ms ?? (health?.ewma_ms || null);
  const displayOk = probe ? probe.ok : !circuitOpen;

  const handleDelete = () => {
    modals.openConfirmModal({
      title: t.sourcesDeleteConfirmTitle,
      children: (
        <Stack gap="xs">
          <Text size="sm" fw={600}>
            {source.name}
          </Text>
          <Text size="sm">{t.sourcesDeleteConfirmBody}</Text>
        </Stack>
      ),
      labels: { confirm: t.sourcesDelete, cancel: t.inspCancel },
      confirmProps: { color: "red" },
      onConfirm: onRemove,
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!e.altKey || dragDisabled) return;
    if (e.key === "ArrowUp" && index > 0) {
      e.preventDefault();
      onMove(-1);
    } else if (e.key === "ArrowDown" && index < total - 1) {
      e.preventDefault();
      onMove(1);
    }
  };

  return (
    <Paper
      withBorder
      p="sm"
      draggable={!dragDisabled}
      onDragStart={() => onDragStart?.(source.id)}
      onDragOver={(e) => onDragOver?.(e, source.id)}
      onDragLeave={onDragLeave}
      onDrop={(e) => onDrop?.(e, source.id)}
      onDragEnd={onDragEnd}
      onKeyDown={handleKeyDown}
      className={`${classes.card} ${source.enabled ? "" : classes.disabled} ${isDragging ? classes.dragging : ""} ${isDropTarget ? classes.dropTarget : ""}`}
    >
      <div className={classes.rowMain}>
        <div className={classes.rowInfo}>
          {!dragDisabled ? (
            <Tooltip label={t.sourcesDragHandle}>
              <ActionIcon
                variant="default"
                size="input-xs"
                className={classes.dragHandle}
                aria-label={`${t.sourcesDragHandle}: ${source.name}`}
              >
                <IconGripVertical size={15} aria-hidden="true" />
              </ActionIcon>
            </Tooltip>
          ) : null}
          <Badge
            size="sm"
            variant="default"
            aria-label={`${t.sourcesPriorityLabel} ${index + 1}`}
            className={classes.noShrink}
          >
            #{index + 1}
          </Badge>
          <Switch
            checked={source.enabled}
            aria-label={`${t.ariaSourceToggle}: ${source.name}`}
            onChange={(e) => onToggle(e.currentTarget.checked)}
          />
          <Stack gap={2} miw={0} flex={1}>
            <Group gap="xs">
              <Text
                fw={600}
                size="sm"
                c="var(--mantine-color-bright)"
                lineClamp={1}
              >
                {source.name}
              </Text>
              <Badge
                size="xs"
                variant="outline"
                color={
                  isHydrator
                    ? "violet"
                    : isKeyDb
                      ? "indigo"
                      : isCdn
                        ? "teal"
                        : "blue"
                }
              >
                {isHydrator
                  ? t.sourcesBadgeHydrator
                  : isKeyDb
                    ? t.sourcesBadgeKeyDb
                    : isCdn
                      ? t.sourcesBadgeCdn
                      : t.sourcesBadgeGithub}
              </Badge>
              {circuitOpen ? (
                <Badge size="xs" variant="outline" color="red">
                  {t.sourcesBadgeCircuitOpen}
                </Badge>
              ) : null}
              {hasApiKey ? (
                <Badge size="xs" variant="outline" color="teal">
                  {t.sourcesBadgeKeySet}
                </Badge>
              ) : needsApiKey ? (
                <Badge size="xs" variant="outline" color="orange">
                  {t.sourcesBadgeKeyNeeded}
                </Badge>
              ) : null}
              {successPct !== null ? (
                <Badge size="xs" variant="default">
                  {successPct}%
                </Badge>
              ) : null}
            </Group>
            <Group gap="xs" wrap="nowrap">
              <Text
                size="xs"
                ff="monospace"
                lineClamp={1}
                className="selectable"
              >
                {source.repo_or_url}
              </Text>
              {needsApiKey && keyGuide ? (
                <Tooltip label={keyGuideHint} maw={300} multiline>
                  <Badge
                    component="a"
                    href={keyGuide.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => openExternalLink(keyGuide.url, e)}
                    size="xs"
                    variant="outline"
                    color="orange"
                    className={`${classes.clickableBadge} ${classes.noShrink}`}
                    rightSection={
                      <IconExternalLink size={10} aria-hidden="true" />
                    }
                  >
                    {t.sourcesGetKey}
                  </Badge>
                </Tooltip>
              ) : null}
            </Group>
          </Stack>
        </div>

        <div className={classes.rowActions}>
          {displayMs !== null ? (
            <Badge
              size="sm"
              variant="outline"
              color={latencyColor(displayMs, displayOk)}
              className={classes.noShrink}
            >
              {probe && !probe.ok ? "ERR" : `${displayMs} ms`}
            </Badge>
          ) : null}
          <Button
            size="xs"
            variant="default"
            loading={pinging}
            onClick={onPing}
          >
            {t.sourcesPing}
          </Button>
          <ActionIcon
            variant="default"
            size="input-xs"
            aria-label={`${t.sourcesMoveUp}: ${source.name}`}
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <IconArrowUp size={15} aria-hidden="true" />
          </ActionIcon>
          <ActionIcon
            variant="default"
            size="input-xs"
            aria-label={`${t.sourcesMoveDown}: ${source.name}`}
            disabled={index === total - 1}
            onClick={() => onMove(1)}
          >
            <IconArrowDown size={15} aria-hidden="true" />
          </ActionIcon>
          <ActionIcon
            variant="default"
            size="input-xs"
            aria-label={`${t.sourcesEdit}: ${source.name}`}
            onClick={onEdit}
          >
            <IconPencil size={15} aria-hidden="true" />
          </ActionIcon>
          <ActionIcon
            variant="default"
            size="input-xs"
            c="var(--mantine-color-red-text)"
            aria-label={`${t.sourcesDelete}: ${source.name}`}
            onClick={handleDelete}
          >
            <IconTrash size={15} aria-hidden="true" />
          </ActionIcon>
        </div>
      </div>
    </Paper>
  );
});
