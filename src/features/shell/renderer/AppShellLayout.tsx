import { useInspectorStore } from "@features/inspector/renderer";
import { LibraryPage } from "@features/library/renderer";
import { PackagesHost } from "@features/packages/renderer";
import * as M from "@mantine/core";
import { useHotkeys, useMediaQuery } from "@mantine/hooks";
import {
  AppLogo,
  BRIGHT_TEXT,
  ErrorFallback,
  Row,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { useRefreshAll } from "@shared/renderer/lib/query";
import { type ComponentType, lazy, Suspense, useCallback, useRef } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { NAV_ITEMS, useShellStore } from ".";
import { HealthBanner } from "./HealthBanner";
import { Sidebar } from "./Sidebar";
import { StatusFooter } from "./StatusFooter";

function lazyNamed<K extends string, Props>(
  loader: () => Promise<Record<K, ComponentType<Props>>>,
  exportName: K,
) {
  return lazy(() => loader().then((mod) => ({ default: mod[exportName] })));
}

const GlobalSpotlight = lazyNamed(
  () => import("./GlobalSpotlight"),
  "GlobalSpotlight",
);
const GameInspectorAside = lazyNamed(
  () => import("@features/inspector/renderer/GameInspectorAside"),
  "GameInspectorAside",
);
const DiscoverPage = lazyNamed(
  () => import("@features/discover/renderer/DiscoverPage"),
  "DiscoverPage",
);
const TasksPage = lazyNamed(
  () => import("@features/tasks/renderer/TasksPage"),
  "TasksPage",
);
const SourcesPage = lazyNamed(
  () => import("@features/sources/renderer/SourcesPage"),
  "SourcesPage",
);
const BackendsPage = lazyNamed(
  () => import("@features/backends/renderer/BackendsPage"),
  "BackendsPage",
);
const SettingsPage = lazyNamed(
  () => import("@features/settings/renderer/SettingsPage"),
  "SettingsPage",
);

function PageLoadingFallback() {
  return (
    <M.Center h="100%">
      <M.Loader size="sm" />
    </M.Center>
  );
}

export function AppShellLayout() {
  const t = useI18n();
  const isCompact = useMediaQuery("(max-width: 48em)") ?? false;
  const useInspectorDrawer = useMediaQuery("(max-width: 68em)") ?? false;

  const {
    activePage,
    mobileNavOpened,
    spotlightMounted,
    setActivePage,
    toggleMobileNav,
    setMobileNavOpened,
    openSpotlight,
  } = useShellStore();
  const { inspectorOpen, selectedAppId, closeInspector } = useInspectorStore();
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

  const pageContent = {
    library: <LibraryPage searchInputRef={librarySearchRef} />,
    discover: <DiscoverPage searchInputRef={discoverSearchRef} />,
    tasks: <TasksPage />,
    sources: <SourcesPage />,
    backends: <BackendsPage />,
    settings: <SettingsPage />,
  };

  const inspectorNode = (
    <Suspense fallback={<PageLoadingFallback />}>
      <GameInspectorAside />
    </Suspense>
  );

  return (
    <>
      <a href="#main-content" className="skip-link">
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
          className="fs-shell-surface"
          style={{
            display: "flex",
            alignItems: "center",
            paddingInline: "var(--mantine-spacing-sm)",
          }}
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

        <M.AppShell.Navbar className="fs-shell-surface">
          <Sidebar
            compact={isCompact}
            onNavigate={() => setMobileNavOpened(false)}
          />
        </M.AppShell.Navbar>

        <M.AppShell.Main
          id="main-content"
          tabIndex={-1}
          h="100vh"
          style={{
            overflow: "hidden",
            outline: "none",
            backgroundColor: "var(--mantine-color-surface-page)",
          }}
        >
          <M.Stack gap={0} className="fs-shell-stack">
            <HealthBanner />
            <div
              style={{
                overflow: "hidden",
                position: "relative",
                flex: 1,
                minHeight: 0,
              }}
            >
              <ErrorBoundary
                FallbackComponent={ErrorFallback}
                resetKeys={[activePage]}
              >
                <div
                  key={activePage}
                  className="anim-enter"
                  style={{ height: "100%", minHeight: 0 }}
                >
                  <Suspense fallback={<PageLoadingFallback />}>
                    {pageContent[activePage]}
                  </Suspense>
                </div>
              </ErrorBoundary>
            </div>
          </M.Stack>
        </M.AppShell.Main>

        <M.AppShell.Aside
          aria-label={t.ariaGameInspector}
          className="fs-shell-surface"
          visibleFrom="sm"
        >
          {!useInspectorDrawer && showInspector && inspectorNode}
        </M.AppShell.Aside>

        <M.AppShell.Footer
          aria-label={t.ariaStatusFooter}
          className="fs-shell-surface"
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
        {useInspectorDrawer && showInspector && inspectorNode}
      </M.Drawer>
    </>
  );
}
