import {
  ActionIcon,
  Badge,
  Box,
  Card,
  Group,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { CoverImage } from "@shared/renderer/components/CoverImage";
import cardClasses from "@shared/renderer/components/GameCoverCard.module.css";
import { useI18n } from "@shared/renderer/i18n";
import type { StoreGameSummary } from "@shared/types/index.ts";
import { IconDownload } from "@tabler/icons-react";
import { memo, useCallback } from "react";
import { formatSteamPrice } from "../shared/formatPrice";

export const DiscoverCard = memo(function DiscoverCard({
  item,
  installed,
  selected,
  discountPercent,
  finalPrice,
  currency,
  onSelectItem,
  onQuickInstall,
  onPrefetch,
}: {
  item: StoreGameSummary;
  installed: boolean;
  selected: boolean;
  discountPercent?: number;
  finalPrice?: number | null;
  currency?: string | null;
  onSelectItem: (item: StoreGameSummary) => void;
  onQuickInstall?: (item: StoreGameSummary) => void;
  onPrefetch?: (appId: number) => void;
}) {
  const t = useI18n();
  const priceLabel = formatSteamPrice(finalPrice, currency, t.discFree);
  const handleClick = useCallback(() => {
    onSelectItem(item);
  }, [item, onSelectItem]);
  const handlePrefetch = useCallback(() => {
    onPrefetch?.(item.app_id);
  }, [item.app_id, onPrefetch]);
  const handleQuickInstall = useCallback(() => {
    onQuickInstall?.(item);
  }, [item, onQuickInstall]);

  return (
    <Box
      className={cardClasses.cardWrapper}
      onMouseEnter={onPrefetch ? handlePrefetch : undefined}
    >
      <UnstyledButton
        type="button"
        onClick={handleClick}
        onFocus={onPrefetch ? handlePrefetch : undefined}
        aria-pressed={selected}
        aria-label={`${item.name} (AppID ${item.app_id})${installed ? `, ${t.badgeInstalled}` : ""}`}
        className={cardClasses.cardButton}
      >
        <Card
          p="sm"
          withBorder
          className={`${cardClasses.card} ${selected ? cardClasses.cardSelected : ""}`}
        >
          <Card.Section className={cardClasses.cover}>
            <CoverImage
              appId={item.app_id}
              src={item.header_url}
              alt={item.name}
            />
            {discountPercent && discountPercent > 0 ? (
              <Badge
                size="xs"
                color="teal"
                className={cardClasses.topRightBadge}
              >
                -{discountPercent}%
              </Badge>
            ) : null}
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
                {installed ? (
                  <Badge size="xs" variant="outline" color="teal">
                    {t.badgeInstalled}
                  </Badge>
                ) : priceLabel ? (
                  <Badge size="xs" variant="default">
                    {priceLabel}
                  </Badge>
                ) : null}
              </Group>
            </Group>
          </Stack>
        </Card>
      </UnstyledButton>

      {!installed && onQuickInstall ? (
        <ActionIcon.Group className={cardClasses.quickActions}>
          <Tooltip label={t.discDirectInstallBtn} position="top">
            <ActionIcon
              variant="default"
              size="sm"
              aria-label={`${t.discDirectInstallBtn}: ${item.name}`}
              onClick={handleQuickInstall}
            >
              <IconDownload size={14} aria-hidden="true" />
            </ActionIcon>
          </Tooltip>
        </ActionIcon.Group>
      ) : null}
    </Box>
  );
});
