import {
  ActionIcon,
  Badge,
  Box,
  Card,
  Checkbox,
  Group,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { CoverImage } from "@shared/renderer/components/CoverImage";
import classes from "@shared/renderer/components/GameCoverCard.module.css";
import { useI18n } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
import type { LibraryItem } from "@shared/types/index.ts";
import { IconBox, IconFileZip, IconRefresh } from "@tabler/icons-react";
import { memo } from "react";

export const GameCard = memo(function GameCard({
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

  return (
    <Box
      className={classes.cardWrapper}
      onMouseEnter={onPrefetch ? () => onPrefetch(item.app_id) : undefined}
    >
      {batchMode ? (
        <Box
          key="batch-check"
          className={classes.topLeftControl}
          onClick={(e) => e.stopPropagation()}
        >
          <Checkbox
            size="xs"
            checked={checked}
            onChange={() => onToggleCheck(item.app_id)}
            aria-label={`${t.ariaSelectGame}: ${item.name}`}
          />
        </Box>
      ) : (
        <Box
          key="quick-actions"
          className={classes.quickActions}
          aria-label={t.ariaQuickActions}
          onClick={(e) => e.stopPropagation()}
        >
          <Group gap={4} wrap="nowrap">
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
          </Group>
        </Box>
      )}

      <UnstyledButton
        type="button"
        onClick={() =>
          batchMode ? onToggleCheck(item.app_id) : onSelect(item.app_id)
        }
        onFocus={onPrefetch ? () => onPrefetch(item.app_id) : undefined}
        aria-pressed={isHighlighted}
        aria-label={`${item.name} (AppID ${item.app_id})`}
        className={classes.cardButton}
      >
        <Card
          p="sm"
          withBorder
          className={`${classes.card} ${isHighlighted ? classes.cardSelected : ""}`}
        >
          <Card.Section className={classes.cover}>
            <CoverImage
              appId={item.app_id}
              src={item.header_url}
              alt={item.name}
            />
          </Card.Section>
          <Stack gap={6} mt="sm">
            <Text
              fw={600}
              size="sm"
              c="var(--mantine-color-bright)"
              lineClamp={1}
            >
              {item.name}
            </Text>
            <Group justify="space-between" gap={4} wrap="nowrap">
              <Text size="xs" ff="monospace">
                {item.app_id}
              </Text>
              <Group gap={4} wrap="nowrap">
                {item.installed_dlc_ids.length > 0 ? (
                  <Badge size="xs" variant="default" color="brand">
                    DLC {item.installed_dlc_ids.length}
                  </Badge>
                ) : null}
                <Badge
                  size="xs"
                  variant="default"
                  title={`${item.depot_count} Depots`}
                  leftSection={
                    <IconBox
                      size={10}
                      color={iconColor("blue")}
                      aria-hidden="true"
                    />
                  }
                >
                  {item.depot_count}
                </Badge>
              </Group>
            </Group>
          </Stack>
        </Card>
      </UnstyledButton>
    </Box>
  );
});
