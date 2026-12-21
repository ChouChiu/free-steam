import "@mantine/spotlight/styles.css";
import { useRestartSteamMutation } from "@features/backends/renderer";
import { useInspectorStore } from "@features/inspector/renderer";
import { useLibraryQuery } from "@features/library/renderer";
import { usePackagesStore } from "@features/packages/renderer";
import { useToggleThemeMutation } from "@features/settings/renderer";
import {
  usePingAllSourcesMutation,
  useSourcesStore,
} from "@features/sources/renderer";
import { useInstallGameMutation } from "@features/tasks/renderer";
import { Loader, ThemeIcon } from "@mantine/core";
import {
  Spotlight,
  type SpotlightActionData,
  type SpotlightActionGroupData,
  spotlight,
} from "@mantine/spotlight";
import { useRefreshAll } from "@shared/renderer/hooks/useRefreshAll";
import { useI18n } from "@shared/renderer/i18n";
import {
  iconColor,
  PAGE_ICON_COLOR,
} from "@shared/renderer/lib/categoryColors";
import { parseSmartQuery, steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import type { LibraryItem } from "@shared/types/index.ts";
import {
  IconActivity,
  IconBolt,
  IconBooks,
  IconChecklist,
  IconCompass,
  IconDownload,
  IconFileImport,
  IconFileZip,
  IconPower,
  IconRefresh,
  IconSearch,
  IconServer,
  IconSettings,
  IconSunMoon,
  IconWorld,
} from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { useShellStore } from "./store";

const EMPTY_LIBRARY: LibraryItem[] = [];
const MAX_DISPLAYED_LIBRARY_ACTIONS = 40;

export function GlobalSpotlight() {
  const t = useI18n();
  const { data: libraryItems = EMPTY_LIBRARY, isFetching: libraryFetching } =
    useLibraryQuery();
  const pingingAll = useSourcesStore((s) => s.pingingAll);
  const setActivePage = useShellStore((s) => s.setActivePage);
  const spotlightOpenSeq = useShellStore((s) => s.spotlightOpenSeq);

  useEffect(() => {
    if (spotlightOpenSeq > 0) {
      spotlight.open();
    }
  }, [spotlightOpenSeq]);
  const selectGame = useInspectorStore((s) => s.selectGame);
  const openImportWizard = usePackagesStore((s) => s.openImportWizard);
  const openExportWizard = usePackagesStore((s) => s.openExportWizard);

  const refreshAll = useRefreshAll();
  const { mutate: pingAllMutate, isPending: pingAllPending } =
    usePingAllSourcesMutation();
  const { mutate: restartSteamMutate, isPending: restartSteamPending } =
    useRestartSteamMutation();
  const { mutate: toggleThemeMutate, isPending: toggleThemePending } =
    useToggleThemeMutation();
  const { mutate: installGameMutate, isPending: installPending } =
    useInstallGameMutation();

  const [query, setQuery] = useState("");
  const smart = useMemo(() => parseSmartQuery(query), [query]);

  // Pre-compute lowercase search keys once per library update instead of per keystroke
  const indexedLibrary = useMemo(
    () =>
      libraryItems.map((item) => ({
        item,
        searchName: item.name.toLowerCase(),
        searchId: String(item.app_id),
      })),
    [libraryItems],
  );

  const navGroup = useMemo<SpotlightActionGroupData>(
    () => ({
      group: t.spotlightGroupNav,
      actions: [
        {
          id: "nav-library",
          label: t.navLibrary,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconBooks size={16} color={iconColor(PAGE_ICON_COLOR.library)} />
            </ThemeIcon>
          ),
          onClick: () => setActivePage("library"),
        },
        {
          id: "nav-discover",
          label: t.navDiscover,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconCompass
                size={16}
                color={iconColor(PAGE_ICON_COLOR.discover)}
              />
            </ThemeIcon>
          ),
          onClick: () => setActivePage("discover"),
        },
        {
          id: "nav-tasks",
          label: t.navTasks,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconChecklist
                size={16}
                color={iconColor(PAGE_ICON_COLOR.tasks)}
              />
            </ThemeIcon>
          ),
          onClick: () => setActivePage("tasks"),
        },
        {
          id: "nav-sources",
          label: t.navSources,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconWorld size={16} color={iconColor(PAGE_ICON_COLOR.sources)} />
            </ThemeIcon>
          ),
          onClick: () => setActivePage("sources"),
        },
        {
          id: "nav-backends",
          label: t.navBackends,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconServer
                size={16}
                color={iconColor(PAGE_ICON_COLOR.backends)}
              />
            </ThemeIcon>
          ),
          onClick: () => setActivePage("backends"),
        },
        {
          id: "nav-settings",
          label: t.navSettings,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconSettings
                size={16}
                color={iconColor(PAGE_ICON_COLOR.settings)}
              />
            </ThemeIcon>
          ),
          onClick: () => setActivePage("settings"),
        },
      ],
    }),
    [setActivePage, t],
  );

  const actionsGroup = useMemo<SpotlightActionGroupData>(
    () => ({
      group: t.spotlightGroupActions,
      actions: [
        {
          id: "act-refresh",
          label: t.actionRefresh,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconRefresh size={16} color={iconColor("cyan")} />
            </ThemeIcon>
          ),
          rightSection: libraryFetching ? <Loader size="xs" /> : undefined,
          onClick: () => void refreshAll(),
        },
        {
          id: "act-ping-all",
          label: t.actionPingAll,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconActivity size={16} color={iconColor("teal")} />
            </ThemeIcon>
          ),
          rightSection:
            pingingAll || pingAllPending ? <Loader size="xs" /> : undefined,
          onClick: () => {
            setActivePage("sources");
            pingAllMutate();
          },
        },
        {
          id: "act-import",
          label: t.actionImport,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconFileImport size={16} color={iconColor("blue")} />
            </ThemeIcon>
          ),
          onClick: () => openImportWizard(),
        },
        ...(libraryItems.length > 0
          ? [
              {
                id: "act-export-wizard",
                label: t.actionExportWizard,
                leftSection: (
                  <ThemeIcon size={28} variant="default" aria-hidden="true">
                    <IconFileZip size={16} color={iconColor("indigo")} />
                  </ThemeIcon>
                ),
                onClick: () =>
                  openExportWizard(libraryItems.map((i) => i.app_id)),
              },
            ]
          : []),
        {
          id: "act-restart-steam",
          label: t.actionRestartSteam,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconPower size={16} color={iconColor("orange")} />
            </ThemeIcon>
          ),
          rightSection: restartSteamPending ? <Loader size="xs" /> : undefined,
          onClick: () => restartSteamMutate(),
        },
        {
          id: "act-theme",
          label: t.actionToggleTheme,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconSunMoon size={16} color={iconColor("grape")} />
            </ThemeIcon>
          ),
          rightSection: toggleThemePending ? <Loader size="xs" /> : undefined,
          onClick: () => toggleThemeMutate(),
        },
      ],
    }),
    [
      libraryFetching,
      libraryItems,
      openExportWizard,
      openImportWizard,
      pingAllMutate,
      pingAllPending,
      pingingAll,
      refreshAll,
      restartSteamMutate,
      restartSteamPending,
      setActivePage,
      t,
      toggleThemeMutate,
      toggleThemePending,
    ],
  );

  const quickGroup = useMemo<SpotlightActionGroupData | null>(() => {
    if (smart.kind !== "appid") return null;
    const trimmed = query.trim();
    return {
      group: t.spotlightGroupQuick,
      actions: [
        {
          id: `quick-inspect-${smart.appId}`,
          label: `${t.spotlightDirectInspect} ${smart.appId}`,
          description: trimmed,
          leftSection: (
            <ThemeIcon size={28} variant="default" aria-hidden="true">
              <IconBolt size={16} color={iconColor("cyan")} />
            </ThemeIcon>
          ),
          onClick: () => {
            setActivePage("discover");
            selectGame(smart.appId, {
              app_id: smart.appId,
              name: `App ${smart.appId}`,
              header_url: steamHeaderUrl(smart.appId),
            });
          },
        },
        {
          id: `quick-install-${smart.appId}`,
          label: `${t.spotlightDirectInstall} ${smart.appId}`,
          description: trimmed,
          leftSection: (
            <ThemeIcon
              size={28}
              variant="default"
              color="brand"
              aria-hidden="true"
            >
              <IconDownload size={16} color={iconColor("brand")} />
            </ThemeIcon>
          ),
          rightSection: installPending ? <Loader size="xs" /> : undefined,
          onClick: () => {
            installGameMutate({
              appId: smart.appId,
              gameName: `App ${smart.appId}`,
              action: "install",
            });
          },
        },
      ],
    };
  }, [
    installGameMutate,
    installPending,
    query,
    selectGame,
    setActivePage,
    smart,
    t,
  ]);

  const libraryGroup = useMemo<SpotlightActionGroupData | null>(() => {
    if (indexedLibrary.length === 0) return null;
    const needle = query.trim().toLowerCase();
    const matched: LibraryItem[] = [];
    for (const entry of indexedLibrary) {
      if (
        !needle ||
        entry.searchName.includes(needle) ||
        entry.searchId.includes(needle)
      ) {
        matched.push(entry.item);
        if (matched.length >= MAX_DISPLAYED_LIBRARY_ACTIONS) break;
      }
    }
    if (matched.length === 0) return null;

    return {
      group: t.spotlightGroupLibrary,
      actions: matched.map((item) => ({
        id: `lib-${item.app_id}`,
        label: item.name,
        description: `AppID ${item.app_id}`,
        leftSection: (
          <ThemeIcon size={28} variant="default" aria-hidden="true">
            <IconBooks size={15} color={iconColor("blue")} />
          </ThemeIcon>
        ),
        onClick: () => {
          setActivePage("library");
          selectGame(item.app_id);
        },
      })),
    };
  }, [
    indexedLibrary,
    query,
    selectGame,
    setActivePage,
    t.spotlightGroupLibrary,
  ]);

  const actions = useMemo<(SpotlightActionGroupData | SpotlightActionData)[]>(
    () => [
      ...(quickGroup ? [quickGroup] : []),
      navGroup,
      actionsGroup,
      ...(libraryGroup ? [libraryGroup] : []),
    ],
    [actionsGroup, libraryGroup, navGroup, quickGroup],
  );

  const busy =
    installPending ||
    restartSteamPending ||
    pingingAll ||
    pingAllPending ||
    toggleThemePending ||
    libraryFetching;

  return (
    <Spotlight
      actions={actions}
      query={query}
      onQueryChange={setQuery}
      nothingFound={t.spotlightEmpty}
      highlightQuery
      shortcut={["mod + K"]}
      searchProps={{
        leftSection: <IconSearch size={18} aria-hidden="true" />,
        rightSection: busy ? <Loader size="xs" /> : undefined,
        placeholder: t.spotlightTrigger,
      }}
    />
  );
}
