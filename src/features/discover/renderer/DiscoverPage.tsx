import "@mantine/core/styles/Tabs.css";
import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  CoverCardSkeletonGrid,
  EmptyState,
  IconButton,
  PageFrame,
  Split,
} from "@shared/renderer/components/ui";
import { type I18nKey, useI18n, useLang } from "@shared/renderer/i18n";
import type { CategoryColorName } from "@shared/renderer/lib/utils";
import {
  useInstallGameMutation,
  useLibraryQuery,
  usePrefetchGameDetail,
} from "@shared/renderer/queries";
import { useInspectorStore } from "@shared/renderer/state";
import { parseSmartQuery, steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import {
  IconAlertCircle,
  IconCompass,
  IconFlame,
  IconPercentage,
  IconRefresh,
  IconSparkles,
  IconTrendingUp,
} from "@tabler/icons-react";
import { type RefObject, useMemo, useState } from "react";
import {
  DirectAppIdAlert,
  DiscoverGameGrid,
  DiscoverSearchBar,
} from "./DiscoverGameGrid";
import classes from "./DiscoverPage.module.css";
import {
  useAddSearchHistoryMutation,
  useClearSearchHistoryMutation,
  useFeaturedFeedQuery,
  useSearchHistoryQuery,
  useStoreSearchQuery,
} from "./queries";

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
    color: "cyan",
    icon: IconTrendingUp,
  },
];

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
  const selectedAppId = useInspectorStore((state) => state.selectedAppId);
  const selectGame = useInspectorStore((state) => state.selectGame);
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

  const isSearching = submittedQuery.length > 0;
  const searchResults = searchQuery.data ?? [];
  const featuredItems = featuredQuery.data?.[activeTab] ?? [];

  return (
    <M.Tabs
      color="brand"
      radius="md"
      value={activeTab}
      onChange={(value) =>
        setActiveTab((value as FeaturedTab) ?? "top_sellers")
      }
      keepMounted={false}
      className={classes.featuredTabs}
    >
      <PageFrame
        icon={IconCompass}
        color="blue"
        title={t.navDiscover}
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
            <DiscoverSearchBar
              searchInputRef={searchInputRef}
              queryInput={queryInput}
              isSearching={isSearching}
              isFetching={searchQuery.isFetching}
              searchHistory={searchHistory}
              onQueryChange={(value) => {
                setQueryInput(value);
                if (!value.trim()) setSubmittedQuery("");
              }}
              onClear={() => setSubmittedQuery("")}
              onSubmit={submitSearch}
              onClearHistory={() => clearSearchHistory.mutate()}
            />

            {smartQuery.kind === "appid" && (
              <DirectAppIdAlert
                appId={smartQuery.appId}
                source={smartQuery.source}
                installed={installedIds.has(smartQuery.appId)}
                installing={installGame.isPending}
                onInspect={() => inspectByAppId(smartQuery.appId)}
                onInstall={() =>
                  installGame.mutate({
                    appId: smartQuery.appId,
                    gameName: `App ${smartQuery.appId}`,
                    action: "install",
                  })
                }
              />
            )}

            {!isSearching && (
              <Split align="center">
                <M.Tabs.List flex={1} aria-label={t.ariaFeaturedTabs}>
                  {FEATURED_TABS.map((tab) => (
                    <M.Tabs.Tab
                      key={tab.value}
                      value={tab.value}
                      leftSection={
                        <AppIcon icon={tab.icon} size={15} color={tab.color} />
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
            )}
          </>
        }
      >
        {!isSearching ? (
          FEATURED_TABS.map(({ value }) => (
            <M.Tabs.Panel key={value} value={value}>
              {value === activeTab &&
                (featuredQuery.isLoading ? (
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
                  <DiscoverGameGrid
                    items={featuredItems}
                    installedIds={installedIds}
                    selectedAppId={selectedAppId}
                    onSelect={(item) => selectGame(item.app_id, item)}
                    onPrefetch={prefetchDetail}
                    onInstall={(item) =>
                      installGame.mutate({
                        appId: item.app_id,
                        gameName: item.name,
                        action: "install",
                      })
                    }
                  />
                ))}
            </M.Tabs.Panel>
          ))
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
          <DiscoverGameGrid
            items={searchResults}
            installedIds={installedIds}
            selectedAppId={selectedAppId}
            onSelect={(item) => selectGame(item.app_id, item)}
            onPrefetch={prefetchDetail}
            onInstall={(item) =>
              installGame.mutate({
                appId: item.app_id,
                gameName: item.name,
                action: "install",
              })
            }
          />
        )}
      </PageFrame>
    </M.Tabs>
  );
}
