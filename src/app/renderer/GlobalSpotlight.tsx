import "@mantine/spotlight/styles.css";
import { NAV_ITEMS } from "@features/shell/renderer";
import {
  usePingAllSourcesMutation,
  useSourcesStore,
} from "@features/sources/renderer";
import { Loader } from "@mantine/core";
import {
  Spotlight,
  type SpotlightActionGroupData,
  spotlight,
} from "@mantine/spotlight";
import { AppIcon, CategoryIcon } from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { useRefreshAll } from "@shared/renderer/lib/query";
import { PAGE_ICON_COLOR } from "@shared/renderer/lib/utils";
import {
  useInstallGameMutation,
  useLibraryQuery,
  useRestartSteamMutation,
  useToggleThemeMutation,
} from "@shared/renderer/queries";
import {
  useInspectorStore,
  usePackagesStore,
  useShellStore,
} from "@shared/renderer/state";
import { parseSmartQuery, steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import type { LibraryItem } from "@shared/types/index.ts";
import {
  IconActivity,
  IconBolt,
  IconBooks,
  IconDownload,
  IconFileImport,
  IconFileZip,
  IconPower,
  IconRefresh,
  IconSearch,
  IconSunMoon,
} from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";

const EMPTY_LIBRARY: LibraryItem[] = [];
const loadingSpinner = (active: boolean) =>
  active ? <Loader size="xs" /> : undefined;

export function GlobalSpotlight() {
  const t = useI18n();
  const { data: library = EMPTY_LIBRARY, isFetching: libraryFetching } =
    useLibraryQuery();
  const pingingAll = useSourcesStore((state) => state.pingingAll);
  const setActivePage = useShellStore((state) => state.setActivePage);
  const spotlightOpenSeq = useShellStore((state) => state.spotlightOpenSeq);
  const selectGame = useInspectorStore((state) => state.selectGame);
  const openImportWizard = usePackagesStore((state) => state.openImportWizard);
  const openExportWizard = usePackagesStore((state) => state.openExportWizard);

  const refreshAll = useRefreshAll();
  const pingAllSources = usePingAllSourcesMutation();
  const restartSteam = useRestartSteamMutation();
  const toggleTheme = useToggleThemeMutation();
  const installGame = useInstallGameMutation();

  const [query, setQuery] = useState("");

  useEffect(() => {
    if (spotlightOpenSeq > 0) spotlight.open();
  }, [spotlightOpenSeq]);

  const smartQuery = useMemo(() => parseSmartQuery(query), [query]);
  const searchIndex = useMemo(
    () =>
      library.map((item) => ({
        item,
        searchable: `${item.name.toLowerCase()}\0${item.app_id}`,
      })),
    [library],
  );

  const actionGroups = useMemo<SpotlightActionGroupData[]>(() => {
    const groups: SpotlightActionGroupData[] = [];

    if (smartQuery.kind === "appid") {
      const description = query.trim();
      groups.push({
        group: t.spotlightGroupQuick,
        actions: [
          {
            id: `quick-inspect-${smartQuery.appId}`,
            label: `${t.spotlightDirectInspect} ${smartQuery.appId}`,
            description,
            leftSection: (
              <CategoryIcon icon={IconBolt} color="cyan" iconSize={16} />
            ),
            onClick: () => {
              setActivePage("discover");
              selectGame(smartQuery.appId, {
                app_id: smartQuery.appId,
                name: `App ${smartQuery.appId}`,
                header_url: steamHeaderUrl(smartQuery.appId),
              });
            },
          },
          {
            id: `quick-install-${smartQuery.appId}`,
            label: `${t.spotlightDirectInstall} ${smartQuery.appId}`,
            description,
            leftSection: (
              <CategoryIcon icon={IconDownload} color="brand" iconSize={16} />
            ),
            rightSection: loadingSpinner(installGame.isPending),
            onClick: () =>
              installGame.mutate({
                appId: smartQuery.appId,
                gameName: `App ${smartQuery.appId}`,
                action: "install",
              }),
          },
        ],
      });
    }

    groups.push(
      {
        group: t.spotlightGroupNav,
        actions: NAV_ITEMS.map(({ page, labelKey, icon }) => ({
          id: `nav-${page}`,
          label: t[labelKey],
          leftSection: (
            <CategoryIcon
              icon={icon}
              color={PAGE_ICON_COLOR[page]}
              iconSize={16}
            />
          ),
          onClick: () => setActivePage(page),
        })),
      },
      {
        group: t.spotlightGroupActions,
        actions: [
          {
            id: "act-refresh",
            label: t.actionRefresh,
            leftSection: (
              <CategoryIcon icon={IconRefresh} color="cyan" iconSize={16} />
            ),
            rightSection: loadingSpinner(libraryFetching),
            onClick: () => void refreshAll(),
          },
          {
            id: "act-ping-all",
            label: t.actionPingAll,
            leftSection: (
              <CategoryIcon icon={IconActivity} color="teal" iconSize={16} />
            ),
            rightSection: loadingSpinner(
              pingingAll || pingAllSources.isPending,
            ),
            onClick: () => {
              setActivePage("sources");
              pingAllSources.mutate();
            },
          },
          {
            id: "act-import",
            label: t.actionImport,
            leftSection: (
              <CategoryIcon icon={IconFileImport} color="blue" iconSize={16} />
            ),
            onClick: () => openImportWizard(),
          },
          ...(library.length
            ? [
                {
                  id: "act-export-wizard",
                  label: t.actionExportWizard,
                  leftSection: (
                    <CategoryIcon
                      icon={IconFileZip}
                      color="indigo"
                      iconSize={16}
                    />
                  ),
                  onClick: () =>
                    openExportWizard(library.map((item) => item.app_id)),
                },
              ]
            : []),
          {
            id: "act-restart-steam",
            label: t.actionRestartSteam,
            leftSection: (
              <CategoryIcon icon={IconPower} color="orange" iconSize={16} />
            ),
            rightSection: loadingSpinner(restartSteam.isPending),
            onClick: () => restartSteam.mutate(),
          },
          {
            id: "act-theme",
            label: t.actionToggleTheme,
            leftSection: (
              <CategoryIcon icon={IconSunMoon} color="grape" iconSize={16} />
            ),
            rightSection: loadingSpinner(toggleTheme.isPending),
            onClick: () => toggleTheme.mutate(),
          },
        ],
      },
    );

    const keyword = query.trim().toLowerCase();
    const matchedGames = (
      keyword
        ? searchIndex.filter((entry) => entry.searchable.includes(keyword))
        : searchIndex
    )
      .slice(0, 40)
      .map(({ item }) => ({
        id: `lib-${item.app_id}`,
        label: item.name,
        description: `AppID ${item.app_id}`,
        leftSection: <CategoryIcon icon={IconBooks} color="blue" />,
        onClick: () => {
          setActivePage("library");
          selectGame(item.app_id);
        },
      }));

    if (matchedGames.length) {
      groups.push({ group: t.spotlightGroupLibrary, actions: matchedGames });
    }
    return groups;
  }, [
    installGame,
    library,
    libraryFetching,
    openExportWizard,
    openImportWizard,
    pingAllSources,
    pingingAll,
    query,
    refreshAll,
    restartSteam,
    searchIndex,
    selectGame,
    setActivePage,
    smartQuery,
    t,
    toggleTheme,
  ]);

  const isBusy =
    installGame.isPending ||
    restartSteam.isPending ||
    pingingAll ||
    pingAllSources.isPending ||
    toggleTheme.isPending ||
    libraryFetching;

  return (
    <Spotlight
      actions={actionGroups}
      query={query}
      onQueryChange={setQuery}
      nothingFound={t.spotlightEmpty}
      highlightQuery
      shortcut={null}
      aria-label={t.spotlightButton}
      getResultsAnnouncement={(count) =>
        count === 0
          ? t.spotlightEmpty
          : count === 1
            ? t.spotlightOneResult
            : t.spotlightResultsCount.replace("{count}", String(count))
      }
      searchProps={{
        "aria-label": t.spotlightTrigger,
        leftSection: <AppIcon icon={IconSearch} size={18} />,
        rightSection: loadingSpinner(isBusy),
        placeholder: t.spotlightTrigger,
      }}
    />
  );
}
