import {
  Alert,
  Badge,
  Button,
  Checkbox,
  CloseButton,
  Collapse,
  Divider,
  Group,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
  Tooltip,
} from "@mantine/core";
import { SmoothScrollArea } from "@shared/renderer/components/SmoothScrollArea";
import { useI18n } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
import type { CachedDlc } from "@shared/types/index.ts";
import {
  IconAlertTriangle,
  IconCheck,
  IconPuzzle,
  IconRotate2,
  IconSearch,
} from "@tabler/icons-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  type CSSProperties,
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from "react";
import { setsEqual } from "../shared/mergeDlcs";
import classes from "./DlcManager.module.css";

export function DlcManager({
  dlcs,
  installedDlcIds,
  installed,
  saving,
  onSave,
}: {
  dlcs: CachedDlc[];
  installedDlcIds: number[];
  installed: boolean;
  saving: boolean;
  onSave: (selectedIds: number[]) => void;
}) {
  const t = useI18n();
  const [filter, setFilter] = useState("");
  const deferredFilter = useDeferredValue(filter);
  const [onlySelected, setOnlySelected] = useState(false);
  const [checkedIds, setCheckedIds] = useState<number[]>(installedDlcIds);
  const scrollParentRef = useRef<HTMLDivElement | null>(null);

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);

  const indexedDlcs = useMemo(
    () =>
      dlcs.map((dlc) => ({
        dlc,
        searchKey: `${dlc.name.toLowerCase()}\0${dlc.app_id}`,
      })),
    [dlcs],
  );

  const filteredDlcs = useMemo(() => {
    const q = deferredFilter.trim().toLowerCase();
    const out: CachedDlc[] = [];
    for (let i = 0; i < indexedDlcs.length; i++) {
      const entry = indexedDlcs[i];
      if (onlySelected && !checkedSet.has(entry.dlc.app_id)) continue;
      if (q && !entry.searchKey.includes(q)) continue;
      out.push(entry.dlc);
    }
    return out;
  }, [checkedSet, deferredFilter, indexedDlcs, onlySelected]);

  const isDirty = useMemo(
    () => installed && !setsEqual(checkedIds, installedDlcIds),
    [checkedIds, installed, installedDlcIds],
  );

  const virtualizer = useVirtualizer({
    count: filteredDlcs.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 32,
    overscan: 10,
  });

  const toggleDlc = useCallback((id: number) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return Array.from(next);
    });
  }, []);

  const selectAllVisible = () => {
    const visibleIds = filteredDlcs.map((d) => d.app_id);
    setCheckedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const clearVisible = () => {
    const visibleSet = new Set(filteredDlcs.map((d) => d.app_id));
    setCheckedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
  };

  return (
    <Stack gap="xs" flex={1} mih={0}>
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs">
          <ThemeIcon size={24} variant="default" aria-hidden="true">
            <IconPuzzle size={14} color={iconColor("violet")} />
          </ThemeIcon>
          <Text size="sm" fw={600}>
            {t.inspDlcTitle}
          </Text>
          <Badge size="xs" variant="outline" color="brand" aria-live="polite">
            {checkedIds.length}/{dlcs.length}
          </Badge>
        </Group>
        <Group gap={4}>
          <Button
            size="compact-xs"
            variant="default"
            onClick={selectAllVisible}
            disabled={filteredDlcs.length === 0}
          >
            {t.inspDlcSelectAll}
          </Button>
          <Button
            size="compact-xs"
            variant="default"
            onClick={clearVisible}
            disabled={filteredDlcs.length === 0}
          >
            {t.inspDlcSelectNone}
          </Button>
          <Button
            size="compact-xs"
            variant={onlySelected ? "filled" : "default"}
            aria-pressed={onlySelected}
            onClick={() => setOnlySelected((v) => !v)}
          >
            {t.inspDlcOnlySelected}
          </Button>
        </Group>
      </Group>

      {dlcs.length > 0 ? (
        <TextInput
          size="xs"
          value={filter}
          onChange={(e) => setFilter(e.currentTarget.value)}
          placeholder={t.inspDlcFilter}
          aria-label={t.inspDlcFilter}
          leftSection={<IconSearch size={14} aria-hidden="true" />}
          rightSection={
            filter ? (
              <CloseButton
                size="xs"
                aria-label={t.ariaClearSearch}
                onClick={() => setFilter("")}
              />
            ) : null
          }
        />
      ) : null}

      <Collapse
        expanded={isDirty}
        transitionDuration={180}
        transitionTimingFunction="cubic-bezier(0.22, 1, 0.36, 1)"
      >
        <Alert
          role="status"
          aria-live="polite"
          variant="outline"
          color="yellow"
          radius="md"
          p="xs"
          icon={<IconAlertTriangle size={16} aria-hidden="true" />}
        >
          <Group justify="space-between" gap="xs" wrap="nowrap">
            <Text size="xs" fw={500}>
              {t.inspDlcDirty}
            </Text>
            <Group gap={6} wrap="nowrap">
              <Button
                size="compact-xs"
                variant="default"
                leftSection={<IconRotate2 size={12} aria-hidden="true" />}
                onClick={() => setCheckedIds(installedDlcIds)}
              >
                {t.inspDlcReset}
              </Button>
              <Button
                size="compact-xs"
                loading={saving}
                leftSection={<IconCheck size={12} aria-hidden="true" />}
                onClick={() => onSave(checkedIds)}
              >
                {t.inspDlcSave}
              </Button>
            </Group>
          </Group>
        </Alert>
      </Collapse>

      <Divider />

      <SmoothScrollArea
        viewportRef={scrollParentRef}
        flex={1}
        mih={0}
        offsetScrollbars
      >
        {filteredDlcs.length === 0 ? (
          <Text size="xs" ta="center" py="lg">
            {t.inspDlcEmpty}
          </Text>
        ) : (
          <Tooltip.Group openDelay={350} closeDelay={100}>
            <div
              className={classes.virtualInner}
              style={
                {
                  "--dlc-total-height": `${virtualizer.getTotalSize()}px`,
                } as CSSProperties
              }
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const dlc = filteredDlcs[virtualRow.index];
                if (!dlc) return null;
                return (
                  <div
                    key={dlc.app_id}
                    className={classes.virtualRow}
                    style={
                      {
                        "--dlc-row-start": `${virtualRow.start}px`,
                        "--dlc-row-size": `${virtualRow.size}px`,
                      } as CSSProperties
                    }
                  >
                    <label
                      htmlFor={`dlc-check-${dlc.app_id}`}
                      className={classes.row}
                    >
                      <Checkbox
                        id={`dlc-check-${dlc.app_id}`}
                        size="xs"
                        checked={checkedSet.has(dlc.app_id)}
                        onChange={() => toggleDlc(dlc.app_id)}
                        aria-label={`${dlc.name} (${dlc.app_id})`}
                      />
                      <Tooltip
                        label={`${dlc.name} (${dlc.app_id})`}
                        position="left"
                      >
                        <Text size="xs" lineClamp={1} flex={1} miw={0}>
                          {dlc.name === `DLC ${dlc.app_id}` ? "DLC" : dlc.name}
                        </Text>
                      </Tooltip>
                      <Text
                        size="xs"
                        ff="monospace"
                        ta="right"
                        className={classes.appId}
                      >
                        {dlc.app_id}
                      </Text>
                    </label>
                  </div>
                );
              })}
            </div>
          </Tooltip.Group>
        )}
      </SmoothScrollArea>
    </Stack>
  );
}
