import { useInspectorStore } from "@features/inspector/renderer";
import { useLibraryQuery } from "@features/library/renderer";
import { useInstallGameMutation } from "@features/tasks/renderer";
import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  CoverCardSkeletonGrid,
  EmptyState,
  GameCoverCard,
  IconButton,
  PageFrame,
  Row,
  SearchInput,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { type I18nKey, useI18n, useLang } from "@shared/renderer/i18n";
import type { CategoryColorName } from "@shared/renderer/lib/utils";
import { parseSmartQuery, steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import type {
  FeaturedGameItem,
  StoreGameSummary,
} from "@shared/types/index.ts";
import {
  IconAlertCircle,
  IconBolt,
  IconCompass,
  IconDownload,
  IconEye,
  IconFlame,
  IconHistory,
  IconPercentage,
  IconRefresh,
  IconSearch,
  IconSparkles,
  IconTrash,
  IconTrendingUp,
} from "@tabler/icons-react";
import { type RefObject, useMemo, useState } from "react";
import { formatSteamPrice } from "../shared/formatPrice";
import {
  useAddSearchHistoryMutation,
  useClearSearchHistoryMutation,
  useFeaturedFeedQuery,
  usePrefetchGameDetail,
  useSearchHistoryQuery,
  useStoreSearchQuery,
} from ".";

type FeaturedTab = "top_sellers" | "new_releases" | "specials" | "coming_soon";

const FEATURED_TABS: ReadonlyArray<{
  value: FeaturedTab;
  labelKey: I18nKey;
  color: CategoryColorName;
  icon: typeof IconFlame;
}> = [
  {
    value: "top_sellers",
    labelKey: "discTabTopSellers",
    color: "orange",
    icon: IconFlame,
  },
  {
    value: "new_releases",
    labelKey: "discTabNewReleases",
    color: "blue",
    icon: IconSparkles,
  },
  {
    value: "specials",
    labelKey: "discTabSpecials",
    color: "teal",
    icon: IconPercentage,
  },
  {
    value: "coming_soon",
    labelKey: "discTabComingSoon",
    color: "violet",
    icon: IconTrendingUp,
  },
];

const DIRECT_SOURCE_LABEL_KEYS: Record<
  "id" | "steam-url" | "steam-uri" | "steamdb",
  I18nKey
> = {
  id: "discDirectSourceId",
  "steam-url": "discDirectSourceUrl",
  "steam-uri": "discDirectSourceUri",
  steamdb: "discDirectSourceDb",
};

export function DiscoverPage({
  searchInputRef,
}: {
  searchInputRef: RefObject<HTMLInputElement | null>;
}) {
  const t = useI18n();
  const lang = useLang();
  const { data: library = [] } = useLibraryQuery();
  const { data: searchHistory = [] } = useSearchHistoryQuery();
  const featuredQuery = useFeaturedFeedQuery(lang);
  const { selectedAppId, selectGame } = useInspectorStore();
  const prefetchDetail = usePrefetchGameDetail();
  const installGame = useInstallGameMutation();
  const addSearchHistory = useAddSearchHistoryMutation();
  const clearSearchHistory = useClearSearchHistoryMutation();

  const [queryInput, setQueryInput] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [activeTab, setActiveTab] = useState<FeaturedTab>("top_sellers");

  const searchQuery = useStoreSearchQuery(submittedQuery, lang);
  const installedIds = useMemo(
    () => new Set(library.map((item) => item.app_id)),
    [library],
  );
  const smartQuery = useMemo(() => parseSmartQuery(queryInput), [queryInput]);

  const inspectByAppId = (appId: number) =>
    selectGame(appId, {
      app_id: appId,
      name: `App ${appId}`,
      header_url: steamHeaderUrl(appId),
    });

  const submitSearch = (rawInput: string) => {
    const parsed = parseSmartQuery(rawInput);
    if (parsed.kind === "empty") {
      setSubmittedQuery("");
      return;
    }
    if (parsed.kind === "appid") {
      inspectByAppId(parsed.appId);
      return;
    }
    setQueryInput(parsed.keyword);
    setSubmittedQuery(parsed.keyword);
    addSearchHistory.mutate(parsed.keyword);
  };

  const renderGameGrid = (
    items: (StoreGameSummary & Partial<FeaturedGameItem>)[],
    gridKey?: string,
  ) => (
    <M.SimpleGrid
      key={gridKey}
      cols={{ base: 1, xs: 2, md: 3, lg: 4 }}
      spacing="sm"
      px={2}
      pt={6}
      pb="md"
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
          <M.Box key={item.app_id} miw={0}>
            <GameCoverCard
              appId={item.app_id}
              name={item.name}
              headerUrl={item.header_url}
              selected={item.app_id === selectedAppId}
              onClick={() => selectGame(item.app_id, item)}
              onHover={() => prefetchDetail(item.app_id)}
              topRight={
                item.discount_percent && item.discount_percent > 0 ? (
                  <StatusBadge
                    variant="filled"
                    color="teal"
                    className="fs-gcard-tr"
                  >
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
                      installGame.mutate({
                        appId: item.app_id,
                        gameName: item.name,
                        action: "install",
                      });
                    }}
                  />
                ) : undefined
              }
              metaRight={
                isInstalled ? (
                  <StatusBadge color="teal">{t.badgeInstalled}</StatusBadge>
                ) : formattedPrice ? (
                  <StatusBadge variant="default">{formattedPrice}</StatusBadge>
                ) : undefined
              }
            />
          </M.Box>
        );
      })}
    </M.SimpleGrid>
  );

  const isSearching = submittedQuery.length > 0;
  const searchResults = searchQuery.data ?? [];
  const featuredItems = featuredQuery.data?.[activeTab] ?? [];

  return (
    <PageFrame
      icon={IconCompass}
      color="cyan"
      title={t.navDiscover}
      subtitle={t.discSubtitle}
      badge={
        isSearching && !searchQuery.isFetching && !searchQuery.isError ? (
          <M.Badge variant="outline" color="brand" aria-live="polite">
            {searchResults.length} {t.discResultsCount}
          </M.Badge>
        ) : undefined
      }
      actions={
        isSearching ? (
          <ActionButton
            secondary
            size="sm"
            onClick={() => {
              setQueryInput("");
              setSubmittedQuery("");
            }}
          >
            {t.discFeaturedTitle}
          </ActionButton>
        ) : undefined
      }
      top={
        <>
          <M.Stack gap="xs">
            <M.Group gap="xs" wrap="wrap">
              <SearchInput
                inputRef={searchInputRef}
                value={queryInput}
                onChange={(value) => {
                  setQueryInput(value);
                  if (!value.trim()) setSubmittedQuery("");
                }}
                onClear={() => setSubmittedQuery("")}
                onKeyDown={(event) =>
                  event.key === "Enter" && submitSearch(queryInput)
                }
                placeholder={t.discSearchPlaceholder}
                aria-label={t.discSearchPlaceholder}
                style={{ flex: "1 1 200px" }}
              />
              <ActionButton
                size="sm"
                className="no-shrink"
                icon={IconSearch}
                loading={searchQuery.isFetching}
                onClick={() => submitSearch(queryInput)}
              >
                {t.discSearchBtn}
              </ActionButton>
            </M.Group>

            {searchHistory.length > 0 && !isSearching && (
              <M.Group gap={6} align="center">
                <Row gap={4}>
                  <AppIcon icon={IconHistory} size={13} />
                  <M.Text size="xs">{t.discRecentSearches}</M.Text>
                </Row>
                {searchHistory.map((term) => (
                  <ActionButton
                    secondary
                    key={term}
                    size="compact-xs"
                    onClick={() => submitSearch(term)}
                  >
                    {term}
                  </ActionButton>
                ))}
                <ActionButton
                  secondary
                  size="compact-xs"
                  icon={IconTrash}
                  iconSize={11}
                  onClick={() => clearSearchHistory.mutate()}
                >
                  {t.discClearHistory}
                </ActionButton>
              </M.Group>
            )}
          </M.Stack>

          {smartQuery.kind === "appid" && (
            <M.Alert
              role="status"
              aria-live="polite"
              variant="outline"
              color="brand"
              icon={<AppIcon icon={IconBolt} size={18} />}
              title={`${t.discDirectDetected}: ${smartQuery.appId}`}
            >
              <M.Group justify="space-between" align="center" gap="xs">
                <M.Group gap="xs">
                  <StatusBadge size="sm" color="brand">
                    {t[DIRECT_SOURCE_LABEL_KEYS[smartQuery.source]]}
                  </StatusBadge>
                  {installedIds.has(smartQuery.appId) && (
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
                    onClick={() => inspectByAppId(smartQuery.appId)}
                  >
                    {t.discInspectBtn}
                  </ActionButton>
                  <ActionButton
                    size="xs"
                    icon={IconDownload}
                    iconSize={14}
                    loading={installGame.isPending}
                    onClick={() =>
                      installGame.mutate({
                        appId: smartQuery.appId,
                        gameName: `App ${smartQuery.appId}`,
                        action: "install",
                      })
                    }
                  >
                    {t.discDirectInstallBtn}
                  </ActionButton>
                </Row>
              </M.Group>
            </M.Alert>
          )}

          {!isSearching && (
            <M.Tabs
              color="brand"
              value={activeTab}
              onChange={(value) =>
                setActiveTab((value as FeaturedTab) ?? "top_sellers")
              }
            >
              <Split align="center">
                <M.Tabs.List flex={1}>
                  {FEATURED_TABS.map((tab) => (
                    <M.Tabs.Tab
                      key={tab.value}
                      value={tab.value}
                      leftSection={
                        <AppIcon icon={tab.icon} color={tab.color} />
                      }
                    >
                      {t[tab.labelKey]}
                    </M.Tabs.Tab>
                  ))}
                </M.Tabs.List>
                <IconButton
                  size="md"
                  icon={IconRefresh}
                  iconSize={16}
                  label={t.discRefreshFeatured}
                  tooltip
                  loading={featuredQuery.isFetching && !featuredQuery.isLoading}
                  onClick={() => void featuredQuery.refetch()}
                />
              </Split>
            </M.Tabs>
          )}
        </>
      }
    >
      {!isSearching ? (
        featuredQuery.isLoading ? (
          <CoverCardSkeletonGrid count={8} />
        ) : featuredQuery.isError ? (
          <EmptyState
            icon={IconCompass}
            color="cyan"
            title={t.discEmptyTitle}
            description={t.discFeaturedFallback}
            actions={
              <ActionButton
                secondary
                icon={IconRefresh}
                onClick={() => void featuredQuery.refetch()}
              >
                {t.discRetrySearch}
              </ActionButton>
            }
          />
        ) : !featuredItems.length ? (
          <EmptyState
            icon={IconCompass}
            color="cyan"
            title={t.discEmptyTitle}
            description={t.discEmptyDesc}
          />
        ) : (
          renderGameGrid(featuredItems, activeTab)
        )
      ) : searchQuery.isFetching ? (
        <CoverCardSkeletonGrid count={8} />
      ) : searchQuery.isError ? (
        <EmptyState
          icon={IconAlertCircle}
          color="red"
          title={t.errPrefix}
          description={String(searchQuery.error)}
          actions={
            <ActionButton
              secondary
              icon={IconRefresh}
              onClick={() => void searchQuery.refetch()}
            >
              {t.discRetrySearch}
            </ActionButton>
          }
        />
      ) : !searchResults.length ? (
        <EmptyState
          icon={IconCompass}
          color="cyan"
          title={t.discNoResults}
          description={t.discEmptyDesc}
        />
      ) : (
        renderGameGrid(searchResults)
      )}
    </PageFrame>
  );
}
