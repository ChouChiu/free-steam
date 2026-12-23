import { BackendsPage } from "@features/backends/renderer";
import { DiscoverPage } from "@features/discover/renderer";
import { GameInspectorAside } from "@features/inspector/renderer";
import { LibraryPage } from "@features/library/renderer";
import { PackagesHost } from "@features/packages/renderer";
import { SettingsPage } from "@features/settings/renderer";
import {
  HealthBanner,
  NAV_ITEMS,
  Sidebar,
  StatusFooter,
} from "@features/shell/renderer";
import { SourcesPage } from "@features/sources/renderer";
import { TasksPage } from "@features/tasks/renderer";
import * as M from "@mantine/core";
import { useHotkeys, useMediaQuery } from "@mantine/hooks";
import {
  AppLogo,
  BRIGHT_TEXT,
  ErrorBoundary,
  ErrorFallback,
  Row,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { useRefreshAll } from "@shared/renderer/lib/query";
import { useInspectorStore, useShellStore } from "@shared/renderer/state";
import type { AppPage } from "@shared/types/index.ts";
import { lazy, type RefObject, Suspense, useCallback, useRef } from "react";
import classes from "./AppShellLayout.module.css";

const GlobalSpotlight = lazy(() =>
  import("./GlobalSpotlight").then((mod) => ({ default: mod.GlobalSpotlight })),
);

function renderActivePage(
  activePage: AppPage,
  librarySearchRef: RefObject<HTMLInputElement | null>,
  discoverSearchRef: RefObject<HTMLInputElement | null>,
) {
  switch (activePage) {
    case "library":
      return <LibraryPage searchInputRef={librarySearchRef} />;
    case "discover":
      return <DiscoverPage searchInputRef={discoverSearchRef} />;
    case "tasks":
      return <TasksPage />;
    case "sources":
      return <SourcesPage />;
    case "backends":
      return <BackendsPage />;
    case "settings":
      return <SettingsPage />;
  }
}

export function AppShellLayout() {
  const t = useI18n();
  const isCompact = useMediaQuery("(max-width: 48em)") ?? false;
  const useInspectorDrawer = useMediaQuery("(max-width: 68em)") ?? false;

  const activePage = useShellStore((state) => state.activePage);
  const mobileNavOpened = useShellStore((state) => state.mobileNavOpened);
  const spotlightMounted = useShellStore((state) => state.spotlightMounted);
  const setActivePage = useShellStore((state) => state.setActivePage);
  const toggleMobileNav = useShellStore((state) => state.toggleMobileNav);
  const setMobileNavOpened = useShellStore((state) => state.setMobileNavOpened);
  const openSpotlight = useShellStore((state) => state.openSpotlight);

  const inspectorOpen = useInspectorStore((state) => state.inspectorOpen);
  const selectedAppId = useInspectorStore((state) => state.selectedAppId);
  const closeInspector = useInspectorStore((state) => state.closeInspector);
  const refreshAll = useRefreshAll();

  const librarySearchRef = useRef<HTMLInputElement | null>(null);
  const discoverSearchRef = useRef<HTMLInputElement | null>(null);

  const focusSearchInput = useCallback(() => {
    if (useShellStore.getState().activePage === "discover") {
      discoverSearchRef.current?.focus();
      return;
    }
    setActivePage("library");
    setTimeout(() => librarySearchRef.current?.focus(), 0);
  }, [setActivePage]);

  useHotkeys(
    [
      ...NAV_ITEMS.map(
        ({ page, shortcut }) =>
          [`mod+${shortcut}`, () => setActivePage(page)] as [
            string,
            () => void,
          ],
      ),
      ["mod+K", openSpotlight],
      ["mod+F", focusSearchInput],
      ["mod+R", () => void refreshAll()],
    ],
    [],
  );
  useHotkeys([["Escape", closeInspector]]);

  const showInspector =
    inspectorOpen &&
    selectedAppId !== null &&
    (activePage === "library" || activePage === "discover");

  return (
    <>
      <a href="#main-content" className={classes.skipLink}>
        {t.skipToMain}
      </a>

      {spotlightMounted && (
        <Suspense fallback={null}>
          <GlobalSpotlight />
        </Suspense>
      )}

      <PackagesHost />

      <M.AppShell
        header={{ height: 48, collapsed: !isCompact }}
        navbar={{
          width: 244,
          breakpoint: "sm",
          collapsed: { mobile: !mobileNavOpened, desktop: false },
        }}
        aside={{
          width: 380,
          breakpoint: "sm",
          collapsed: {
            desktop: !(!useInspectorDrawer && showInspector),
            mobile: true,
          },
        }}
        footer={{ height: 36 }}
        transitionDuration={200}
        transitionTimingFunction="cubic-bezier(0.22, 1, 0.36, 1)"
        padding={0}
      >
        <M.AppShell.Header
          className={`${classes.shellSurface} ${classes.header}`}
          hiddenFrom="sm"
        >
          <Row>
            <M.Burger
              opened={mobileNavOpened}
              onClick={toggleMobileNav}
              size="sm"
              aria-label={t.ariaToggleNav}
            />
            <AppLogo size={22} />
            <M.Text fw={700} size="sm" c={BRIGHT_TEXT}>
              {t.appTitle}
            </M.Text>
          </Row>
        </M.AppShell.Header>

        <M.AppShell.Navbar className={classes.shellSurface}>
          <Sidebar
            compact={isCompact}
            onNavigate={() => setMobileNavOpened(false)}
          />
        </M.AppShell.Navbar>

        <M.AppShell.Main
          id="main-content"
          tabIndex={-1}
          h="100vh"
          className={classes.main}
        >
          <M.Stack gap={0} className={classes.shellStack}>
            <HealthBanner />
            <div className={classes.contentViewport}>
              <ErrorBoundary
                FallbackComponent={ErrorFallback}
                resetKeys={[activePage]}
              >
                <div key={activePage} className={classes.pageTransition}>
                  {renderActivePage(
                    activePage,
                    librarySearchRef,
                    discoverSearchRef,
                  )}
                </div>
              </ErrorBoundary>
            </div>
          </M.Stack>
        </M.AppShell.Main>

        <M.AppShell.Aside
          aria-label={t.ariaGameInspector}
          className={classes.shellSurface}
          visibleFrom="sm"
        >
          {!useInspectorDrawer && showInspector && <GameInspectorAside />}
        </M.AppShell.Aside>

        <M.AppShell.Footer
          aria-label={t.ariaStatusFooter}
          className={classes.shellSurface}
        >
          <StatusFooter onFocusSearch={focusSearchInput} />
        </M.AppShell.Footer>
      </M.AppShell>

      <M.Drawer
        opened={useInspectorDrawer && showInspector}
        onClose={closeInspector}
        position="right"
        size={isCompact ? "100%" : 400}
        withCloseButton={false}
        padding={0}
        aria-label={t.ariaGameInspector}
      >
        {useInspectorDrawer && showInspector && <GameInspectorAside />}
      </M.Drawer>
    </>
  );
}
