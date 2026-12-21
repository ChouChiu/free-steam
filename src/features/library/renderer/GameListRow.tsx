import {
  ActionIcon,
  Badge,
  Box,
  Checkbox,
  Group,
  Paper,
  Text,
} from "@mantine/core";
import { CoverImage } from "@shared/renderer/components/CoverImage";
import { useI18n } from "@shared/renderer/i18n";
import type { LibraryItem } from "@shared/types/index.ts";
import { IconFileZip, IconRefresh } from "@tabler/icons-react";
import { type KeyboardEvent, memo } from "react";
import classes from "./GameListRow.module.css";

export const GameListRow = memo(function GameListRow({
  item,
  selected,
  batchMode = false,
  checked = false,
  onSelect,
  onPrefetch,
  onToggleCheck,
  onQuickUpdate,
  onQuickExport,
}: {
  item: LibraryItem;
  selected: boolean;
  batchMode?: boolean;
  checked?: boolean;
  onSelect: (appId: number) => void;
  onPrefetch?: (appId: number) => void;
  onToggleCheck: (appId: number) => void;
  onQuickUpdate: (item: LibraryItem) => void;
  onQuickExport: (appId: number) => void;
}) {
  const t = useI18n();
  const isHighlighted = batchMode ? checked : selected;

  const activate = () => {
    if (batchMode) onToggleCheck(item.app_id);
    else onSelect(item.app_id);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      activate();
    }
  };

  return (
    <Box
      className={classes.rowWrapper}
      onMouseEnter={onPrefetch ? () => onPrefetch(item.app_id) : undefined}
    >
      <Paper
        component="div"
        role="button"
        tabIndex={0}
        withBorder
        p="xs"
        aria-pressed={isHighlighted}
        aria-label={`${item.name} (AppID ${item.app_id})`}
        onClick={activate}
        onFocus={onPrefetch ? () => onPrefetch(item.app_id) : undefined}
        onKeyDown={handleKeyDown}
        className={`${classes.row} ${isHighlighted ? classes.rowSelected : ""}`}
      >
        <Group justify="space-between" wrap="nowrap" gap="sm">
          <Group wrap="nowrap" gap="sm" miw={0} flex={1}>
            {batchMode ? (
              <Checkbox
                size="xs"
                checked={checked}
                onChange={() => onToggleCheck(item.app_id)}
                onClick={(e) => e.stopPropagation()}
                aria-label={`${t.ariaSelectGame}: ${item.name}`}
              />
            ) : null}
            <div className={classes.coverThumb}>
              <CoverImage
                appId={item.app_id}
                src={item.header_url}
                alt={item.name}
                height={40}
                radius={4}
              />
            </div>
            <Box miw={0} flex={1}>
              <Text
                size="sm"
                fw={600}
                c="var(--mantine-color-bright)"
                lineClamp={1}
              >
                {item.name}
              </Text>
              <Text size="xs" ff="monospace" lineClamp={1}>
                {item.app_id}
                {item.source_id ? ` · ${item.source_id}` : ""}
              </Text>
            </Box>
          </Group>

          <Group gap={6} wrap="nowrap" className={classes.trailing}>
            {!batchMode ? (
              <Box
                className={classes.quickActions}
                onClick={(e) => e.stopPropagation()}
              >
                <ActionIcon
                  size="sm"
                  variant="default"
                  title={t.libQuickUpdate}
                  aria-label={`${t.libQuickUpdate}: ${item.name}`}
                  onClick={() => onQuickUpdate(item)}
                >
                  <IconRefresh size={14} aria-hidden="true" />
                </ActionIcon>
                <ActionIcon
                  size="sm"
                  variant="default"
                  title={t.libQuickExport}
                  aria-label={`${t.libQuickExport}: ${item.name}`}
                  onClick={() => onQuickExport(item.app_id)}
                >
                  <IconFileZip size={14} aria-hidden="true" />
                </ActionIcon>
              </Box>
            ) : null}
            {item.installed_dlc_ids.length > 0 ? (
              <Badge size="xs" variant="default" color="brand">
                DLC {item.installed_dlc_ids.length}
              </Badge>
            ) : null}
            <Badge size="xs" variant="default" visibleFrom="xs">
              Depots {item.depot_count}
            </Badge>
            <Badge size="xs" variant="default" visibleFrom="sm">
              Manifests {item.manifest_count}
            </Badge>
          </Group>
        </Group>
      </Paper>
    </Box>
  );
});
