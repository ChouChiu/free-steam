import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  GameCoverCard,
  IconButton,
  Row,
  SECONDARY_TEXT,
  SearchInput,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { type I18nKey, useI18n } from "@shared/renderer/i18n";
import type {
  FeaturedGameItem,
  StoreGameSummary,
} from "@shared/types/index.ts";
import {
  IconBolt,
  IconCheck,
  IconDownload,
  IconEye,
  IconHistory,
  IconSearch,
  IconTrash,
} from "@tabler/icons-react";
import type { RefObject } from "react";
import { formatSteamPrice } from "../shared/formatPrice";
import classes from "./DiscoverPage.module.css";

export function DiscoverSearchBar({
  searchInputRef,
  queryInput,
  isSearching,
  isFetching,
  searchHistory,
  onQueryChange,
  onClear,
  onSubmit,
  onClearHistory,
}: {
  searchInputRef: RefObject<HTMLInputElement | null>;
  queryInput: string;
  isSearching: boolean;
  isFetching: boolean;
  searchHistory: string[];
  onQueryChange: (value: string) => void;
  onClear: () => void;
  onSubmit: (raw: string) => void;
  onClearHistory: () => void;
}) {
  const t = useI18n();
  return (
    <M.Stack gap="xs">
      <M.Group gap="xs" wrap="wrap">
        <SearchInput
          inputRef={searchInputRef}
          value={queryInput}
          onChange={onQueryChange}
          onClear={onClear}
          onKeyDown={(event) => event.key === "Enter" && onSubmit(queryInput)}
          placeholder={t.discSearchPlaceholder}
          aria-label={t.discSearchPlaceholder}
          className={classes.searchField}
        />
        <ActionButton
          size="sm"
          className={classes.noShrink}
          icon={IconSearch}
          loading={isFetching}
          onClick={() => onSubmit(queryInput)}
        >
          {t.discSearchBtn}
        </ActionButton>
      </M.Group>

      {searchHistory.length > 0 && !isSearching && (
        <M.Group gap="xs" align="center">
          <Row gap={4}>
            <AppIcon icon={IconHistory} size={14} />
            <M.Text size="xs" c={SECONDARY_TEXT}>
              {t.discRecentSearches}
            </M.Text>
          </Row>
          {searchHistory.map((term) => (
            <ActionButton
              secondary
              key={term}
              size="compact-xs"
              onClick={() => onSubmit(term)}
            >
              {term}
            </ActionButton>
          ))}
          <ActionButton
            secondary
            size="compact-xs"
            icon={IconTrash}
            iconSize={11}
            onClick={onClearHistory}
          >
            {t.discClearHistory}
          </ActionButton>
        </M.Group>
      )}
    </M.Stack>
  );
}

const DIRECT_SOURCE_LABEL_KEYS: Record<
  "id" | "steam-url" | "steam-uri" | "steamdb",
  I18nKey
> = {
  id: "discDirectSourceId",
  "steam-url": "discDirectSourceUrl",
  "steam-uri": "discDirectSourceUri",
  steamdb: "discDirectSourceDb",
};

export function DirectAppIdAlert({
  appId,
  source,
  installed,
  installing,
  onInspect,
  onInstall,
}: {
  appId: number;
  source: "id" | "steam-url" | "steam-uri" | "steamdb";
  installed: boolean;
  installing: boolean;
  onInspect: () => void;
  onInstall: () => void;
}) {
  const t = useI18n();
  return (
    <M.Alert
      role="status"
      aria-live="polite"
      variant="outline"
      color="brand"
      icon={<AppIcon icon={IconBolt} size={18} />}
      title={`${t.discDirectDetected}: ${appId}`}
    >
      <M.Group justify="space-between" align="center" gap="xs">
        <M.Group gap="xs">
          <StatusBadge size="sm" color="brand">
            {t[DIRECT_SOURCE_LABEL_KEYS[source]]}
          </StatusBadge>
          {installed && (
            <StatusBadge size="sm" color="teal">
              {t.badgeInstalled}
            </StatusBadge>
          )}
        </M.Group>
        <Row>
          <ActionButton
            secondary
            size="xs"
            icon={IconEye}
            iconSize={14}
            onClick={onInspect}
          >
            {t.discInspectBtn}
          </ActionButton>
          <ActionButton
            size="xs"
            icon={IconDownload}
            iconSize={14}
            loading={installing}
            onClick={onInstall}
          >
            {t.discDirectInstallBtn}
          </ActionButton>
        </Row>
      </M.Group>
    </M.Alert>
  );
}

export function DiscoverGameGrid({
  items,
  installedIds,
  selectedAppId,
  onSelect,
  onPrefetch,
  onInstall,
}: {
  items: (StoreGameSummary & Partial<FeaturedGameItem>)[];
  installedIds: ReadonlySet<number>;
  selectedAppId: number | null;
  onSelect: (item: StoreGameSummary) => void;
  onPrefetch: (appId: number) => void;
  onInstall: (item: StoreGameSummary) => void;
}) {
  const t = useI18n();
  return (
    <M.SimpleGrid
      type="container"
      cols={{ base: 1, "480px": 2, "760px": 3, "1040px": 4 }}
      spacing="md"
      pt={4}
      pb="lg"
      miw={0}
    >
      {items.map((item) => {
        const isInstalled = installedIds.has(item.app_id);
        const formattedPrice = formatSteamPrice(
          item.final_price,
          item.currency,
          t.discFree,
        );
        return (
          <div key={item.app_id} className={classes.gridItem}>
            <GameCoverCard
              appId={item.app_id}
              name={item.name}
              headerUrl={item.header_url}
              selected={item.app_id === selectedAppId}
              onClick={() => onSelect(item)}
              onHover={() => onPrefetch(item.app_id)}
              topRight={
                item.discount_percent && item.discount_percent > 0 ? (
                  <StatusBadge variant="filled" color="teal">
                    -{item.discount_percent}%
                  </StatusBadge>
                ) : undefined
              }
              quickActions={
                !isInstalled ? (
                  <IconButton
                    size="sm"
                    icon={IconDownload}
                    iconSize={14}
                    label={`${t.discDirectInstallBtn}: ${item.name}`}
                    tooltip={t.discDirectInstallBtn}
                    onClick={(event) => {
                      event.stopPropagation();
                      onInstall(item);
                    }}
                  />
                ) : undefined
              }
              metaRight={
                isInstalled ? (
                  <StatusBadge
                    color="teal"
                    leftSection={<AppIcon icon={IconCheck} size={11} />}
                  >
                    {t.badgeInstalled}
                  </StatusBadge>
                ) : formattedPrice ? (
                  <StatusBadge variant="default">{formattedPrice}</StatusBadge>
                ) : undefined
              }
            />
          </div>
        );
      })}
    </M.SimpleGrid>
  );
}
