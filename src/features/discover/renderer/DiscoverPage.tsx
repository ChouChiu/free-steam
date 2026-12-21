import { useInspectorStore } from "@features/inspector/renderer";
import { useLibraryQuery } from "@features/library/renderer";
import { useInstallGameMutation } from "@features/tasks/renderer";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  CloseButton,
  Group,
  SimpleGrid,
  Skeleton,
  Stack,
  Tabs,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { EmptyState } from "@shared/renderer/components/EmptyState";
import { PageHeader } from "@shared/renderer/components/PageHeader";
import { SmoothScrollArea } from "@shared/renderer/components/SmoothScrollArea";
import { useI18n, useLang } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
import { parseSmartQuery, steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import type { FeaturedGameItem } from "@shared/types/index.ts";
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
import { type RefObject, useCallback, useMemo, useState } from "react";
import { DiscoverCard } from "./DiscoverCard";
import classes from "./DiscoverPage.module.css";
import {
  useAddSearchHistoryMutation,
  useClearSearchHistoryMutation,
  useFeaturedFeedQuery,
  usePrefetchGameDetail,
  useSearchHistoryQuery,
  useStoreSearchQuery,
} from "./queries";

type FeaturedTab = "top_sellers" | "new_releases" | "specials" | "coming_soon";

function DiscoverSkeleton() {
  return (
    <SimpleGrid
      cols={{ base: 1, xs: 2, md: 3, lg: 4 }}
      spacing="sm"
      pb="md"
      aria-hidden="true"
    >
      {Array.from({ length: 8 }).map((_, idx) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholders
        <Card key={idx} p="sm" withBorder>
          <Card.Section>
            <Skeleton w="100%" className={classes.coverSkeleton} radius={0} />
          </Card.Section>
          <Stack gap={8} mt="sm">
            <Skeleton h={14} w="75%" />
            <Skeleton h={10} w={54} />
          </Stack>
        </Card>
      ))}
    </SimpleGrid>
  );
}

export function DiscoverPage({
  searchInputRef,
}: {
  searchInputRef: RefObject<HTMLInputElement | null>;
}) {
  const t = useI18n();
  const lang = useLang();
  const { data: libraryItems = [] } = useLibraryQuery();
  const { data: searchHistory = [] } = useSearchHistoryQuery();
  const {
    data: featuredFeed,
    isLoading: loadingFeatured,
    isFetching: fetchingFeatured,
    isError: featuredError,
    refetch: refetchFeatured,
  } = useFeaturedFeedQuery(lang);

  const selectedAppId = useInspectorStore((s) => s.selectedAppId);
  const selectGame = useInspectorStore((s) => s.selectGame);
  const prefetchDetail = usePrefetchGameDetail();
  const installGame = useInstallGameMutation();
  const addHistory = useAddSearchHistoryMutation();
  const clearHistory = useClearSearchHistoryMutation();

  const [query, setQuery] = useState("");
  const [submittedKeyword, setSubmittedKeyword] = useState("");
  const [featuredTab, setFeaturedTab] = useState<FeaturedTab>("top_sellers");

  const searchQuery = useStoreSearchQuery(submittedKeyword, lang);

  const handleSelectItem = useCallback(
    (item: { app_id: number; name: string; header_url: string }) => {
      selectGame(item.app_id, item);
    },
    [selectGame],
  );

  const installMutate = installGame.mutate;
  const handleQuickInstall = useCallback(
    (item: { app_id: number; name: string }) => {
      installMutate({
        appId: item.app_id,
        gameName: item.name,
        action: "install",
      });
    },
    [installMutate],
  );

  const installedIds = useMemo(
    () => new Set(libraryItems.map((i) => i.app_id)),
    [libraryItems],
  );

  const smart = useMemo(() => parseSmartQuery(query), [query]);

  const sourceLabel = (
    src: "id" | "steam-url" | "steam-uri" | "steamdb",
  ): string => {
    switch (src) {
      case "steam-url":
        return t.discDirectSourceUrl;
      case "steam-uri":
        return t.discDirectSourceUri;
      case "steamdb":
        return t.discDirectSourceDb;
      default:
        return t.discDirectSourceId;
    }
  };

  const runSearch = (rawTerm: string) => {
    const parsed = parseSmartQuery(rawTerm);
    if (parsed.kind === "empty") {
      setSubmittedKeyword("");
      return;
    }
    if (parsed.kind === "appid") {
      selectGame(parsed.appId, {
        app_id: parsed.appId,
        name: `App ${parsed.appId}`,
        header_url: steamHeaderUrl(parsed.appId),
      });
      return;
    }
    setQuery(parsed.keyword);
    setSubmittedKeyword(parsed.keyword);
    addHistory.mutate(parsed.keyword);
  };

  const activeFeaturedItems: FeaturedGameItem[] = useMemo(() => {
    if (!featuredFeed) return [];
    return featuredFeed[featuredTab];
  }, [featuredFeed, featuredTab]);

  const isSearchMode = submittedKeyword.length > 0;
  const searchResults = searchQuery.data ?? [];

  return (
    <Stack h="100%" gap="md" pt="md" px="md" pb={0}>
      <PageHeader
        icon={<IconCompass size={18} color={iconColor("cyan")} />}
        color="cyan"
        title={t.navDiscover}
        subtitle={t.discSubtitle}
        badge={
          isSearchMode && !searchQuery.isFetching && !searchQuery.isError ? (
            <Badge variant="outline" color="brand" aria-live="polite">
              {searchResults.length} {t.discResultsCount}
            </Badge>
          ) : undefined
        }
        actions={
          isSearchMode ? (
            <Button
              size="sm"
              variant="default"
              onClick={() => {
                setQuery("");
                setSubmittedKeyword("");
              }}
            >
              {t.discFeaturedTitle}
            </Button>
          ) : undefined
        }
      />

      <Stack gap="xs">
        <div className={classes.searchRow}>
          <TextInput
            ref={searchInputRef}
            className={classes.searchInput}
            value={query}
            onChange={(e) => {
              const next = e.currentTarget.value;
              setQuery(next);
              if (!next.trim()) setSubmittedKeyword("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") runSearch(query);
            }}
            placeholder={t.discSearchPlaceholder}
            aria-label={t.discSearchPlaceholder}
            leftSection={<IconSearch size={16} aria-hidden="true" />}
            rightSection={
              query ? (
                <CloseButton
                  size="sm"
                  aria-label={t.ariaClearSearch}
                  onClick={() => {
                    setQuery("");
                    setSubmittedKeyword("");
                  }}
                />
              ) : null
            }
          />
          <Button
            size="sm"
            className={classes.searchBtn}
            loading={searchQuery.isFetching}
            leftSection={<IconSearch size={15} aria-hidden="true" />}
            onClick={() => runSearch(query)}
          >
            {t.discSearchBtn}
          </Button>
        </div>

        {searchHistory.length > 0 && !isSearchMode ? (
          <Group gap={6} align="center">
            <Group gap={4} wrap="nowrap">
              <IconHistory size={13} aria-hidden="true" />
              <Text size="xs">{t.discRecentSearches}</Text>
            </Group>
            {searchHistory.map((term) => (
              <Button
                key={term}
                size="compact-xs"
                variant="default"
                onClick={() => runSearch(term)}
              >
                {term}
              </Button>
            ))}
            <Button
              size="compact-xs"
              variant="default"
              leftSection={<IconTrash size={11} aria-hidden="true" />}
              onClick={() => clearHistory.mutate()}
            >
              {t.discClearHistory}
            </Button>
          </Group>
        ) : null}
      </Stack>

      {smart.kind === "appid" ? (
        <Alert
          role="status"
          aria-live="polite"
          variant="outline"
          color="brand"
          icon={<IconBolt size={18} aria-hidden="true" />}
          title={`${t.discDirectDetected}: ${smart.appId}`}
        >
          <Group justify="space-between" align="center" gap="xs">
            <Group gap="xs">
              <Badge size="sm" variant="outline" color="brand">
                {sourceLabel(smart.source)}
              </Badge>
              {installedIds.has(smart.appId) ? (
                <Badge size="sm" variant="outline" color="teal">
                  {t.badgeInstalled}
                </Badge>
              ) : null}
            </Group>
            <Group gap="xs" wrap="nowrap">
              <Button
                size="xs"
                variant="default"
                leftSection={<IconEye size={14} aria-hidden="true" />}
                onClick={() =>
                  selectGame(smart.appId, {
                    app_id: smart.appId,
                    name: `App ${smart.appId}`,
                    header_url: steamHeaderUrl(smart.appId),
                  })
                }
              >
                {t.discInspectBtn}
              </Button>
              <Button
                size="xs"
                loading={installGame.isPending}
                leftSection={<IconDownload size={14} aria-hidden="true" />}
                onClick={() =>
                  installGame.mutate({
                    appId: smart.appId,
                    gameName: `App ${smart.appId}`,
                    action: "install",
                  })
                }
              >
                {t.discDirectInstallBtn}
              </Button>
            </Group>
          </Group>
        </Alert>
      ) : null}

      {!isSearchMode ? (
        <>
          <Tabs
            color="brand"
            value={featuredTab}
            onChange={(v) =>
              setFeaturedTab((v as FeaturedTab) ?? "top_sellers")
            }
          >
            <Group justify="space-between" align="center" wrap="nowrap">
              <Tabs.List flex={1}>
                <Tabs.Tab
                  value="top_sellers"
                  leftSection={
                    <IconFlame
                      size={15}
                      color={iconColor("orange")}
                      aria-hidden="true"
                    />
                  }
                >
                  {t.discTabTopSellers}
                </Tabs.Tab>
                <Tabs.Tab
                  value="new_releases"
                  leftSection={
                    <IconSparkles
                      size={15}
                      color={iconColor("blue")}
                      aria-hidden="true"
                    />
                  }
                >
                  {t.discTabNewReleases}
                </Tabs.Tab>
                <Tabs.Tab
                  value="specials"
                  leftSection={
                    <IconPercentage
                      size={15}
                      color={iconColor("teal")}
                      aria-hidden="true"
                    />
                  }
                >
                  {t.discTabSpecials}
                </Tabs.Tab>
                <Tabs.Tab
                  value="coming_soon"
                  leftSection={
                    <IconTrendingUp
                      size={15}
                      color={iconColor("violet")}
                      aria-hidden="true"
                    />
                  }
                >
                  {t.discTabComingSoon}
                </Tabs.Tab>
              </Tabs.List>
              <Tooltip label={t.discRefreshFeatured}>
                <ActionIcon
                  variant="default"
                  size="md"
                  loading={fetchingFeatured && !loadingFeatured}
                  aria-label={t.discRefreshFeatured}
                  onClick={() => void refetchFeatured()}
                >
                  <IconRefresh size={16} aria-hidden="true" />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Tabs>

          <SmoothScrollArea flex={1} mih={0}>
            {loadingFeatured ? (
              <DiscoverSkeleton />
            ) : featuredError ? (
              <EmptyState
                icon={<IconCompass size={26} color={iconColor("cyan")} />}
                title={t.discEmptyTitle}
                description={t.discFeaturedFallback}
                actions={
                  <Button
                    variant="default"
                    leftSection={<IconRefresh size={15} aria-hidden="true" />}
                    onClick={() => void refetchFeatured()}
                  >
                    {t.discRetrySearch}
                  </Button>
                }
              />
            ) : activeFeaturedItems.length === 0 ? (
              <EmptyState
                icon={<IconCompass size={26} color={iconColor("cyan")} />}
                title={t.discEmptyTitle}
                description={t.discEmptyDesc}
              />
            ) : (
              <SimpleGrid
                key={featuredTab}
                cols={{ base: 1, xs: 2, md: 3, lg: 4 }}
                spacing="sm"
                px={2}
                pt={6}
                pb="md"
                className={classes.feedGrid}
              >
                {activeFeaturedItems.map((item) => (
                  <div key={item.app_id} className={classes.gridItem}>
                    <DiscoverCard
                      item={item}
                      discountPercent={item.discount_percent}
                      finalPrice={item.final_price}
                      currency={item.currency}
                      installed={installedIds.has(item.app_id)}
                      selected={item.app_id === selectedAppId}
                      onSelectItem={handleSelectItem}
                      onQuickInstall={handleQuickInstall}
                      onPrefetch={prefetchDetail}
                    />
                  </div>
                ))}
              </SimpleGrid>
            )}
          </SmoothScrollArea>
        </>
      ) : (
        <SmoothScrollArea flex={1} mih={0}>
          {searchQuery.isFetching ? (
            <DiscoverSkeleton />
          ) : searchQuery.isError ? (
            <EmptyState
              color="red"
              icon={<IconAlertCircle size={26} color={iconColor("red")} />}
              title={t.errPrefix}
              description={String(searchQuery.error)}
              actions={
                <Button
                  variant="default"
                  leftSection={<IconRefresh size={15} aria-hidden="true" />}
                  onClick={() => void searchQuery.refetch()}
                >
                  {t.discRetrySearch}
                </Button>
              }
            />
          ) : searchResults.length === 0 ? (
            <EmptyState
              icon={<IconCompass size={26} color={iconColor("cyan")} />}
              title={t.discNoResults}
              description={t.discEmptyDesc}
            />
          ) : (
            <SimpleGrid
              cols={{ base: 1, xs: 2, md: 3, lg: 4 }}
              spacing="sm"
              px={2}
              pt={6}
              pb="md"
            >
              {searchResults.map((item) => (
                <div key={item.app_id} className={classes.gridItem}>
                  <DiscoverCard
                    item={item}
                    installed={installedIds.has(item.app_id)}
                    selected={item.app_id === selectedAppId}
                    onSelectItem={handleSelectItem}
                    onQuickInstall={handleQuickInstall}
                    onPrefetch={prefetchDetail}
                  />
                </div>
              ))}
            </SimpleGrid>
          )}
        </SmoothScrollArea>
      )}
    </Stack>
  );
}
