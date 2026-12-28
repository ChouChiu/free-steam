import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  Row,
  SECONDARY_TEXT,
  SearchInput,
  SmoothScrollArea,
  Split,
  StatusBadge,
  VirtualList,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import type { CachedDlc } from "@shared/types/index.ts";
import {
  IconAlertTriangle,
  IconCheck,
  IconDownload,
  IconPuzzle,
  IconRotate2,
} from "@tabler/icons-react";
import { useDeferredValue, useMemo, useRef, useState } from "react";
import { setsEqual } from "../shared/mergeDlcs";
import classes from "./GameInspectorAside.module.css";

export function DlcManager({
  dlcs,
  installedIds,
  isInstalled,
  isSaving,
  isCompleting = false,
  onSave,
  onComplete,
}: {
  dlcs: CachedDlc[];
  installedIds: number[];
  isInstalled: boolean;
  isSaving: boolean;
  isCompleting?: boolean;
  onSave: (dlcIds: number[]) => void;
  onComplete?: (dlcIds?: number[]) => void;
}) {
  const t = useI18n();
  const [filterText, setFilterText] = useState("");
  const deferredFilter = useDeferredValue(filterText);
  const [onlySelected, setOnlySelected] = useState(false);
  const [checkedIds, setCheckedIds] = useState<number[]>(installedIds);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const visibleDlcs = useMemo(() => {
    const keyword = deferredFilter.trim().toLowerCase();
    return dlcs.filter(
      (dlc) =>
        (!onlySelected || checkedSet.has(dlc.app_id)) &&
        (!keyword ||
          `${dlc.name.toLowerCase()}\0${dlc.app_id}`.includes(keyword)),
    );
  }, [deferredFilter, dlcs, onlySelected, checkedSet]);

  const isDirty = isInstalled && !setsEqual(checkedIds, installedIds);

  const toggleDlc = (appId: number) =>
    setCheckedIds((prev) =>
      prev.includes(appId)
        ? prev.filter((id) => id !== appId)
        : [...prev, appId],
    );

  return (
    <M.Stack gap="xs" flex={1} mih={0}>
      <Split>
        <Row gap="xs" miw={0}>
          <span className={classes.mutedIcon}>
            <AppIcon icon={IconPuzzle} size={16} color="brand" />
          </span>
          <M.Text size="sm" fw={600} c={BRIGHT_TEXT} truncate="end">
            {t.inspDlcTitle}
          </M.Text>
          <StatusBadge
            variant="outline"
            color="brand"
            aria-live="polite"
            className={classes.noShrink}
          >
            {checkedIds.length}/{dlcs.length}
          </StatusBadge>
        </Row>
        {onComplete && (
          <ActionButton
            size="compact-xs"
            icon={IconDownload}
            iconSize={12}
            loading={isCompleting}
            className={classes.noShrink}
            onClick={() =>
              onComplete(checkedIds.length ? checkedIds : undefined)
            }
          >
            {t.inspDlcComplete}
          </ActionButton>
        )}
      </Split>

      <Split>
        <Row gap={4}>
          <ActionButton
            secondary
            size="compact-xs"
            disabled={!visibleDlcs.length}
            onClick={() =>
              setCheckedIds((prev) => [
                ...new Set([...prev, ...visibleDlcs.map((dlc) => dlc.app_id)]),
              ])
            }
          >
            {t.inspDlcSelectAll}
          </ActionButton>
          <ActionButton
            secondary
            size="compact-xs"
            disabled={!visibleDlcs.length}
            onClick={() => {
              const visibleIdSet = new Set(
                visibleDlcs.map((dlc) => dlc.app_id),
              );
              setCheckedIds((prev) =>
                prev.filter((id) => !visibleIdSet.has(id)),
              );
            }}
          >
            {t.inspDlcSelectNone}
          </ActionButton>
        </Row>
        <ActionButton
          size="compact-xs"
          variant={onlySelected ? "filled" : "default"}
          aria-pressed={onlySelected}
          onClick={() => setOnlySelected((prev) => !prev)}
        >
          {t.inspDlcOnlySelected}
        </ActionButton>
      </Split>

      {dlcs.length > 0 && (
        <SearchInput
          size="xs"
          value={filterText}
          onChange={setFilterText}
          placeholder={t.inspDlcFilter}
          aria-label={t.inspDlcFilter}
        />
      )}

      <M.Collapse
        expanded={isDirty}
        transitionDuration={180}
        transitionTimingFunction="cubic-bezier(0.22, 1, 0.36, 1)"
      >
        <M.Alert
          role="status"
          aria-live="polite"
          variant="outline"
          color="yellow"
          p="xs"
          icon={<AppIcon icon={IconAlertTriangle} size={16} />}
        >
          <Split>
            <M.Text size="xs" fw={500}>
              {t.inspDlcDirty}
            </M.Text>
            <Row gap={4}>
              <ActionButton
                secondary
                size="compact-xs"
                icon={IconRotate2}
                iconSize={12}
                onClick={() => setCheckedIds(installedIds)}
              >
                {t.inspDlcReset}
              </ActionButton>
              <ActionButton
                size="compact-xs"
                icon={IconCheck}
                iconSize={12}
                loading={isSaving}
                onClick={() => onSave(checkedIds)}
              >
                {t.inspDlcSave}
              </ActionButton>
            </Row>
          </Split>
        </M.Alert>
      </M.Collapse>

      <M.Divider />

      <SmoothScrollArea
        viewportRef={scrollRef}
        flex={1}
        mih={0}
        classNames={{ content: classes.dlcScrollContent }}
      >
        {!visibleDlcs.length ? (
          <M.Text size="xs" c={SECONDARY_TEXT} ta="center" py="lg">
            {t.inspDlcEmpty}
          </M.Text>
        ) : (
          <M.Tooltip.Group openDelay={350} closeDelay={100}>
            <VirtualList
              items={visibleDlcs}
              scrollRef={scrollRef}
              estimateSize={32}
              overscan={10}
              mb="var(--mantine-spacing-md)"
              getKey={(dlc) => dlc.app_id}
              renderItem={(dlc) => (
                <label htmlFor={`dlc-${dlc.app_id}`} className={classes.dlcRow}>
                  <M.Checkbox
                    id={`dlc-${dlc.app_id}`}
                    size="xs"
                    checked={checkedSet.has(dlc.app_id)}
                    onChange={() => toggleDlc(dlc.app_id)}
                    aria-label={`${dlc.name} (${dlc.app_id})`}
                  />
                  <M.Tooltip
                    label={`${dlc.name} (${dlc.app_id})`}
                    position="left"
                  >
                    <M.Text size="xs" lineClamp={1} flex={1} miw={0}>
                      {dlc.name === `DLC ${dlc.app_id}` ? "DLC" : dlc.name}
                    </M.Text>
                  </M.Tooltip>
                  <M.Text
                    size="xs"
                    ff="monospace"
                    c={SECONDARY_TEXT}
                    ta="right"
                    className={classes.noShrink}
                  >
                    {dlc.app_id}
                  </M.Text>
                </label>
              )}
            />
          </M.Tooltip.Group>
        )}
      </SmoothScrollArea>
    </M.Stack>
  );
}
