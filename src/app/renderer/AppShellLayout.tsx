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
import { AppUpdateRow, useUpdateNotifier } from "@features/updater/renderer";
import * as M from "@mantine/core";
import {
  type HotkeyItem,
  useHotkeys,
  useMediaQuery,
  useReducedMotion,
} from "@mantine/hooks";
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
import {
  lazy,
  type RefObject,
  Suspense,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import classes from "./AppShellLayout.module.css";

const GlobalSpotlight = lazy(() =>
  import("./GlobalSpotlight").then((mod) => ({ default: mod.GlobalSpotlight })),
);
const NAV_ID = "main-navigation";
const ESCAPE_LAYER =
  '[aria-modal="true"], [data-mantine-escape-popover], [data-mantine-stop-propagation="true"]';
const HOTKEY_OPTIONS = { preventDefault: false };

function shellHotkey(action: () => void) {
  return (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.repeat ||
      document.querySelector("[data-mantine-overlay-opened]") ||
      (event.target instanceof Element && event.target.closest(ESCAPE_LAYER))
    )
      return;
    event.preventDefault();
    action();
  };
}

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
      return <SettingsPage aboutExtra={<AppUpdateRow />} />;
  }
}

export function AppShellLayout() {
  useUpdateNotifier();
  const t = useI18n();
  const isCompact = useMediaQuery("(max-width: 48em)") ?? false;
  const useInspectorDrawer = useMediaQuery("(max-width: 68em)") ?? false;
  const reduceMotion = useReducedMotion();
  const isOverlayElectron =
    typeof navigator !== "undefined" &&
    navigator.userAgent.includes("Electron") &&
    (navigator.userAgent.includes("Windows") ||
      navigator.userAgent.includes("Linux"));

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
  const focusLibraryOnMount = useRef(false);
  const showInspector =
    inspectorOpen &&
    selectedAppId !== null &&
    (activePage === "library" || activePage === "discover");
  const drawerOpened = useInspectorDrawer && showInspector;
  const asideDocked = !useInspectorDrawer && showInspector;
  const immersiveTitleBar = isOverlayElectron && !isCompact;
  const [drawerRetained, setDrawerRetained] = useState(false);
  const drawerOpenedRef = useRef(false);

  useLayoutEffect(() => {
    drawerOpenedRef.current = drawerOpened;
    if (drawerOpened) setDrawerRetained(true);
    else if (!useInspectorDrawer) setDrawerRetained(false);
  }, [drawerOpened, useInspectorDrawer]);

  useLayoutEffect(() => {
    if (activePage !== "library" || !focusLibraryOnMount.current) return;
    focusLibraryOnMount.current = false;
    librarySearchRef.current?.focus();
  }, [activePage]);

  const focusSearchInput = useCallback(() => {
    const page = useShellStore.getState().activePage;
    if (page === "discover") {
      discoverSearchRef.current?.focus();
      return;
    }
    if (page === "library") {
      librarySearchRef.current?.focus();
      return;
    }
    focusLibraryOnMount.current = true;
    setActivePage("library");
  }, [setActivePage]);

  useHotkeys(
    [
      ...NAV_ITEMS.map<HotkeyItem>(({ page, shortcut }) => [
        `mod+${shortcut}`,
        shellHotkey(() => setActivePage(page)),
        HOTKEY_OPTIONS,
      ]),
      ["mod+K", shellHotkey(openSpotlight), HOTKEY_OPTIONS],
      ["mod+F", shellHotkey(focusSearchInput), HOTKEY_OPTIONS],
      ["mod+R", shellHotkey(() => void refreshAll()), HOTKEY_OPTIONS],
    ],
    [],
  );
  useHotkeys([
    [
      "Escape",
      (event) => {
        if (
          !showInspector ||
          useInspectorDrawer ||
          document.querySelector("[data-library-batch-open]")
        )
          return;
        shellHotkey(closeInspector)(event);
      },
      HOTKEY_OPTIONS,
    ],
  ]);

  return (
    <div
      className={classes.shellRoot}
      data-titlebar-overlay={isOverlayElectron ? "true" : undefined}
      data-immersive-titlebar={immersiveTitleBar ? "true" : undefined}
      data-aside-docked={asideDocked ? "true" : undefined}
    >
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
        header={{
          height: 52,
          collapsed: !isCompact,
        }}
        navbar={{
          width: 244,
          breakpoint: "sm",
          collapsed: { mobile: !mobileNavOpened, desktop: false },
        }}
        aside={{
          width: 380,
          breakpoint: "sm",
          collapsed: {
            desktop: !asideDocked,
            mobile: true,
          },
        }}
        footer={{ height: 36 }}
        transitionDuration={reduceMotion ? 0 : 200}
        transitionTimingFunction="cubic-bezier(0.22, 1, 0.36, 1)"
        padding={0}
      >
        <M.AppShell.Header
          withBorder
          className={`${classes.shellSurface} ${classes.header} ${isOverlayElectron ? classes.titleBar : ""}`}
        >
          <Row className={classes.noDrag}>
            <M.Burger
              opened={mobileNavOpened}
              onClick={toggleMobileNav}
              size="sm"
              aria-label={t.ariaToggleNav}
              aria-controls={NAV_ID}
            />
            <AppLogo size={22} />
            <M.Text fw={700} size="sm" c={BRIGHT_TEXT}>
              {t.appTitle}
            </M.Text>
          </Row>
        </M.AppShell.Header>

        <M.AppShell.Navbar
          className={classes.shellSurface}
          id={NAV_ID}
          aria-label={t.ariaMainNav}
          inert={isCompact && !mobileNavOpened}
        >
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
            <HealthBanner />
          </M.Stack>
        </M.AppShell.Main>

        <M.AppShell.Aside
          aria-label={t.ariaGameInspector}
          className={classes.shellSurface}
          visibleFrom="sm"
        >
          {asideDocked && (
            <GameInspectorAside immersiveTitleBar={isOverlayElectron} />
          )}
        </M.AppShell.Aside>

        <M.AppShell.Footer
          aria-label={t.ariaStatusFooter}
          className={classes.shellSurface}
        >
          <StatusFooter onFocusSearch={focusSearchInput} />
        </M.AppShell.Footer>
      </M.AppShell>

      <M.Drawer
        opened={drawerOpened}
        onClose={closeInspector}
        onExitTransitionEnd={() => {
          if (!drawerOpenedRef.current) setDrawerRetained(false);
        }}
        closeOnEscape={false}
        onKeyDown={(event) => {
          if (
            event.key !== "Escape" ||
            event.defaultPrevented ||
            event.nativeEvent.isComposing ||
            event.repeat ||
            !(event.target instanceof Element) ||
            !event.target
              .closest(ESCAPE_LAYER)
              ?.matches('[aria-modal="true"]') ||
            !event.currentTarget.contains(event.target.closest(ESCAPE_LAYER))
          )
            return;
          event.preventDefault();
          closeInspector();
        }}
        position="right"
        size={isCompact ? "100%" : 400}
        withCloseButton={false}
        padding={0}
        aria-label={t.ariaGameInspector}
      >
        {useInspectorDrawer && (drawerOpened || drawerRetained) && (
          <GameInspectorAside immersiveTitleBar={isOverlayElectron} />
        )}
      </M.Drawer>
    </div>
  );
}
