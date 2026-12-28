import * as M from "@mantine/core";
import {
  AppIcon,
  BRIGHT_TEXT,
  CoverImage,
  GameCoverCard,
  IconButton,
  Row,
  SECONDARY_TEXT,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import type { LibraryItem } from "@shared/types/index.ts";
import { IconBox, IconFileZip, IconRefresh } from "@tabler/icons-react";
import { memo } from "react";
import classes from "./LibraryPage.module.css";

export interface LibraryItemProps {
  item: LibraryItem;
  selected: boolean;
  batchMode: boolean;
  checked: boolean;
  onSelect: (appId: number) => void;
  onPrefetch?: (appId: number) => void;
  onToggleCheck: (appId: number) => void;
  onQuickUpdate: (item: LibraryItem) => void;
  onQuickExport: (appId: number) => void;
}

function QuickActions({
  item,
  onQuickUpdate,
  onQuickExport,
}: Pick<LibraryItemProps, "item" | "onQuickUpdate" | "onQuickExport">) {
  const t = useI18n();
  return (
    <>
      <IconButton
        size="sm"
        icon={IconRefresh}
        iconSize={14}
        title={t.libQuickUpdate}
        label={`${t.libQuickUpdate}: ${item.name}`}
        onClick={(event) => {
          event.stopPropagation();
          onQuickUpdate(item);
        }}
      />
      <IconButton
        size="sm"
        icon={IconFileZip}
        iconSize={14}
        title={t.libQuickExport}
        label={`${t.libQuickExport}: ${item.name}`}
        onClick={(event) => {
          event.stopPropagation();
          onQuickExport(item.app_id);
        }}
      />
    </>
  );
}

function SelectionCheckbox({
  item,
  checked,
  onToggleCheck,
}: Pick<LibraryItemProps, "item" | "checked" | "onToggleCheck">) {
  const t = useI18n();
  return (
    <M.Checkbox
      size="xs"
      checked={checked}
      onChange={() => onToggleCheck(item.app_id)}
      onClick={(event) => event.stopPropagation()}
      aria-label={`${t.ariaSelectGame}: ${item.name}`}
    />
  );
}

export const GameCard = memo(function GameCard(props: LibraryItemProps) {
  const {
    item,
    batchMode,
    checked,
    selected,
    onSelect,
    onPrefetch,
    onToggleCheck,
  } = props;
  return (
    <GameCoverCard
      appId={item.app_id}
      libraryItem
      name={item.name}
      headerUrl={item.header_url}
      selected={batchMode ? checked : selected}
      onClick={() =>
        batchMode ? onToggleCheck(item.app_id) : onSelect(item.app_id)
      }
      onHover={() => onPrefetch?.(item.app_id)}
      topLeft={batchMode ? <SelectionCheckbox {...props} /> : undefined}
      quickActions={!batchMode ? <QuickActions {...props} /> : undefined}
      metaRight={
        <Row gap={4}>
          {item.installed_dlc_ids.length > 0 && (
            <StatusBadge variant="outline" color="brand">
              DLC {item.installed_dlc_ids.length}
            </StatusBadge>
          )}
          <StatusBadge
            variant="default"
            title={`${item.depot_count} Depots`}
            leftSection={<AppIcon icon={IconBox} size={11} color="blue" />}
          >
            {item.depot_count}
          </StatusBadge>
        </Row>
      }
    />
  );
});

export const GameRow = memo(function GameRow(props: LibraryItemProps) {
  const {
    item,
    batchMode,
    checked,
    selected,
    onSelect,
    onPrefetch,
    onToggleCheck,
  } = props;
  const isHighlighted = batchMode ? checked : selected;
  const activate = () =>
    batchMode ? onToggleCheck(item.app_id) : onSelect(item.app_id);

  return (
    <M.Box
      className={classes.listRowWrap}
      onMouseEnter={() => onPrefetch?.(item.app_id)}
    >
      <div
        className={`${classes.listRow} ${isHighlighted ? classes.listRowSelected : ""}`}
      >
        <M.UnstyledButton
          className={classes.listRowTrigger}
          aria-pressed={isHighlighted}
          aria-label={`${item.name} (AppID ${item.app_id})`}
          data-library-item={item.app_id}
          onClick={activate}
          onFocus={() => onPrefetch?.(item.app_id)}
        />
        <Split gap="md">
          <Row gap="sm" miw={0} flex={1}>
            {batchMode && (
              <div className={classes.listRowAction}>
                <SelectionCheckbox {...props} />
              </div>
            )}
            <M.Box w={86} className={classes.noShrink}>
              <CoverImage
                appId={item.app_id}
                src={item.header_url}
                alt={item.name}
                height={40}
                radius={4}
              />
            </M.Box>
            <M.Box miw={0} flex={1}>
              <M.Text size="sm" fw={600} c={BRIGHT_TEXT} lineClamp={1}>
                {item.name}
              </M.Text>
              <M.Text size="xs" ff="monospace" c={SECONDARY_TEXT} lineClamp={1}>
                {item.app_id}
                {item.source_id ? ` · ${item.source_id}` : ""}
              </M.Text>
            </M.Box>
          </Row>

          <Row gap="sm" className={classes.noShrink}>
            {!batchMode && (
              <Row gap={4} className={classes.listRowQuickActions}>
                <QuickActions {...props} />
              </Row>
            )}
            {item.installed_dlc_ids.length > 0 && (
              <StatusBadge variant="outline" color="brand">
                DLC {item.installed_dlc_ids.length}
              </StatusBadge>
            )}
            <M.Group gap="md" wrap="nowrap" visibleFrom="xs">
              <M.Text
                size="xs"
                ff="monospace"
                c={SECONDARY_TEXT}
                className={classes.metricCol}
              >
                Depots{" "}
                <M.Text span c={BRIGHT_TEXT} fw={500}>
                  {item.depot_count}
                </M.Text>
              </M.Text>
              <M.Text
                size="xs"
                ff="monospace"
                c={SECONDARY_TEXT}
                visibleFrom="sm"
                className={classes.metricColWide}
              >
                Manifests{" "}
                <M.Text span c={BRIGHT_TEXT} fw={500}>
                  {item.manifest_count}
                </M.Text>
              </M.Text>
            </M.Group>
          </Row>
        </Split>
      </div>
    </M.Box>
  );
});
