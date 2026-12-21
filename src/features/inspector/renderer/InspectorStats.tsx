import { useSourcesQuery } from "@features/sources/renderer";
import { Divider, Group, Paper, Text, Tooltip } from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
import type { LibraryItem } from "@shared/types/index.ts";
import { IconBox, IconFileCode, IconWorld } from "@tabler/icons-react";
import classes from "./GameInspectorAside.module.css";

export function InspectorStats({ libraryItem }: { libraryItem: LibraryItem }) {
  const t = useI18n();
  const { data: sources = [] } = useSourcesQuery();

  const sourceName =
    sources.find((s) => s.id === libraryItem.source_id)?.name ??
    (libraryItem.source_id || "-");

  return (
    <Paper withBorder px="sm" py="xs">
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Group gap={6} wrap="nowrap" flex={1} justify="space-between">
          <Group gap={6} wrap="nowrap">
            <IconBox size={14} color={iconColor("blue")} aria-hidden="true" />
            <Text size="xs">{t.inspDepotLabel}</Text>
          </Group>
          <Text
            size="sm"
            fw={700}
            ff="monospace"
            c="var(--mantine-color-bright)"
            className={classes.tabularValue}
          >
            {libraryItem.depot_count}
          </Text>
        </Group>

        <Divider orientation="vertical" my={2} />

        <Group gap={6} wrap="nowrap" flex={1} justify="space-between">
          <Group gap={6} wrap="nowrap">
            <IconFileCode
              size={14}
              color={iconColor("cyan")}
              aria-hidden="true"
            />
            <Text size="xs">{t.inspManifestLabel}</Text>
          </Group>
          <Text
            size="sm"
            fw={700}
            ff="monospace"
            c="var(--mantine-color-bright)"
            className={classes.tabularValue}
          >
            {libraryItem.manifest_count}
          </Text>
        </Group>
      </Group>

      <Divider my={6} />

      <Tooltip label={sourceName} openDelay={350}>
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Group gap={6} wrap="nowrap" className={classes.noShrink}>
            <IconWorld size={14} color={iconColor("teal")} aria-hidden="true" />
            <Text size="xs">{t.inspSourceUsed}</Text>
          </Group>
          <Text size="xs" fw={600} lineClamp={1} className="selectable">
            {sourceName}
          </Text>
        </Group>
      </Tooltip>
    </Paper>
  );
}
