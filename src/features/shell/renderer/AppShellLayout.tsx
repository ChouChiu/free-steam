import { useInspectorStore } from "@features/inspector/renderer";
import { LibraryPage } from "@features/library/renderer";
import { PackagesHost } from "@features/packages/renderer";
import {
  AppShell,
  Burger,
  Center,
  Drawer,
  Group,
  Loader,
  Stack,
  Text,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { ErrorFallback } from "@shared/renderer/components/ErrorFallback";
import { useI18n } from "@shared/renderer/i18n";
import { lazy, Suspense, useCallback, useRef } from "react";
import { ErrorBoundary } from "react-error-boundary";
import classes from "./AppShellLayout.module.css";
import { HealthBanner } from "./HealthBanner";
import { Sidebar } from "./Sidebar";
import { StatusFooter } from "./StatusFooter";
import { useShellStore } from "./store";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { useModifierHold } from "./useModifierHold";

const GlobalSpotlight = lazy(() =>
  import("./GlobalSpotlight").then((mod) => ({
    default: mod.GlobalSpotlight,
  })),
);
const GameInspectorAside = lazy(() =>
  import("@features/inspector/renderer/GameInspectorAside").then((mod) => ({
    default: mod.GameInspectorAside,
  })),
);
const DiscoverPage = lazy(() =>
  import("@features/discover/renderer/DiscoverPage").then((mod) => ({
    default: mod.DiscoverPage,
  })),
);
const TasksPage = lazy(() =>
  import("@features/tasks/renderer/TasksPage").then((mod) => ({
    default: mod.TasksPage,
  })),
);
const SourcesPage = lazy(() =>
  import("@features/sources/renderer/SourcesPage").then((mod) => ({
    default: mod.SourcesPage,
  })),
);
const BackendsPage = lazy(() =>
  import("@features/backends/renderer/BackendsPage").then((mod) => ({
    default: mod.BackendsPage,
  })),
);
const SettingsPage = lazy(() =>
  import("@features/settings/renderer/SettingsPage").then((mod) => ({
    default: mod.SettingsPage,
  })),
);

function PageFallback() {
  return (
    <Center h="100%">
      <Loader size="sm" />
    </Center>
  );
}

function SidebarWithShortcuts({
  isCompact,
  onNavigate,
}: {
  isCompact: boolean;
  onNavigate: () => void;
}) {
  const heldModifier = useModifierHold();
  return (
    <Sidebar
      showShortcuts={!isCompact && heldModifier !== null}
      onNavigate={onNavigate}
    />
  );
}

export function AppShellLayout() {
  const t = useI18n();
  const isCompact = useMediaQuery("(max-width: 48em)") ?? false;
  const isInspectorDrawer = useMediaQuery("(max-width: 68em)") ?? false;

  const activePage = useShellStore((s) => s.activePage);
  const mobileNavOpened = useShellStore((s) => s.mobileNavOpened);
  const spotlightMounted = useShellStore((s) => s.spotlightMounted);
  const setActivePage = useShellStore((s) => s.setActivePage);
  const toggleMobileNav = useShellStore((s) => s.toggleMobileNav);
  const setMobileNavOpened = useShellStore((s) => s.setMobileNavOpened);

  const inspectorOpen = useInspectorStore((s) => s.inspectorOpen);
  const selectedAppId = useInspectorStore((s) => s.selectedAppId);
  const closeInspector = useInspectorStore((s) => s.closeInspector);

  const librarySearchRef = useRef<HTMLInputElement | null>(null);
  const discoverSearchRef = useRef<HTMLInputElement | null>(null);

  const focusSearch = useCallback(() => {
    if (useShellStore.getState().activePage === "discover") {
      discoverSearchRef.current?.focus();
    } else {
      setActivePage("library");
      setTimeout(() => librarySearchRef.current?.focus(), 0);
    }
  }, [setActivePage]);

  const handleNavigate = useCallback(() => {
    setMobileNavOpened(false);
  }, [setMobileNavOpened]);

  useGlobalShortcuts({ librarySearchRef, discoverSearchRef });

  const inspectorAllowed =
    activePage === "library" || activePage === "discover";
  const showDesktopAside =
    !isInspectorDrawer &&
    inspectorOpen &&
    selectedAppId !== null &&
    inspectorAllowed;
  const showDrawerInspector =
    isInspectorDrawer &&
    inspectorOpen &&
    selectedAppId !== null &&
    inspectorAllowed;

  const pageNode =
    activePage === "library" ? (
      <LibraryPage searchInputRef={librarySearchRef} />
    ) : activePage === "discover" ? (
      <DiscoverPage searchInputRef={discoverSearchRef} />
    ) : activePage === "tasks" ? (
      <TasksPage />
    ) : activePage === "sources" ? (
      <SourcesPage />
    ) : activePage === "backends" ? (
      <BackendsPage />
    ) : (
      <SettingsPage />
    );

  return (
    <>
      <a href="#main-content" className="skip-link">
        {t.skipToMain}
      </a>

      {spotlightMounted ? (
        <Suspense fallback={null}>
          <GlobalSpotlight />
        </Suspense>
      ) : null}
      <PackagesHost />

      <AppShell
        header={{ height: 48, collapsed: !isCompact }}
        navbar={{
          width: 244,
          breakpoint: "sm",
          collapsed: { mobile: !mobileNavOpened, desktop: false },
        }}
        aside={{
          width: 380,
          breakpoint: "sm",
          collapsed: { desktop: !showDesktopAside, mobile: true },
        }}
        footer={{ height: 36 }}
        transitionDuration={200}
        transitionTimingFunction="cubic-bezier(0.22, 1, 0.36, 1)"
        padding={0}
      >
        <AppShell.Header className={classes.mobileHeader} hiddenFrom="sm">
          <Group gap="xs" wrap="nowrap">
            <Burger
              opened={mobileNavOpened}
              onClick={toggleMobileNav}
              size="sm"
              aria-label={t.ariaToggleNav}
            />
            <Text fw={700} size="sm" c="var(--mantine-color-bright)">
              {t.appTitle}
            </Text>
          </Group>
        </AppShell.Header>

        <AppShell.Navbar className={classes.navbar}>
          <SidebarWithShortcuts
            isCompact={isCompact}
            onNavigate={handleNavigate}
          />
        </AppShell.Navbar>

        <AppShell.Main
          id="main-content"
          tabIndex={-1}
          h="100vh"
          className={classes.main}
        >
          <Stack gap={0} className={classes.mainStack}>
            <HealthBanner />
            <div className={classes.content}>
              <ErrorBoundary
                FallbackComponent={ErrorFallback}
                resetKeys={[activePage]}
              >
                <div key={activePage} className={classes.pageMotion}>
                  <Suspense fallback={<PageFallback />}>{pageNode}</Suspense>
                </div>
              </ErrorBoundary>
            </div>
          </Stack>
        </AppShell.Main>

        <AppShell.Aside
          aria-label={t.ariaGameInspector}
          className={classes.aside}
          visibleFrom="sm"
        >
          {showDesktopAside ? (
            <Suspense fallback={<PageFallback />}>
              <GameInspectorAside />
            </Suspense>
          ) : null}
        </AppShell.Aside>

        <AppShell.Footer
          aria-label={t.ariaStatusFooter}
          className={classes.footer}
        >
          <StatusFooter onFocusSearch={focusSearch} />
        </AppShell.Footer>
      </AppShell>

      <Drawer
        opened={showDrawerInspector}
        onClose={closeInspector}
        position="right"
        size={isCompact ? "100%" : 400}
        withCloseButton={false}
        padding={0}
        aria-label={t.ariaGameInspector}
      >
        {showDrawerInspector ? (
          <Suspense fallback={<PageFallback />}>
            <GameInspectorAside />
          </Suspense>
        ) : null}
      </Drawer>
    </>
  );
}
