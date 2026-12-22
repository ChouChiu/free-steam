import {
  DEFAULT_SETTINGS,
  useHealthReportQuery,
  useSettingsQuery,
} from "@features/settings/renderer";
import { useShellStore } from "@features/shell/renderer";
import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  CategoryIcon,
  CopyActionIcon,
  EmptyState,
  PageFrame,
  Row,
  SearchInput,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import type { BackendId } from "@shared/types/index.ts";
import {
  IconCheck,
  IconCloudDownload,
  IconPower,
  IconRefresh,
  IconServer,
  IconServerOff,
  IconSettings,
} from "@tabler/icons-react";
import { useCallback, useMemo, useState } from "react";
import {
  useActivateBackendMutation,
  useBackendsQuery,
  useBackendsStore,
  useCheckAllBackendUpdatesMutation,
  useCheckBackendUpdateMutation,
  useInstallOrUpdateBackendMutation,
  useRedetectSteamMutation,
  useRestartSteamMutation,
  useSteamEnvQuery,
} from ".";
import { BackendCard } from "./BackendCard";

export function BackendsPage() {
  const t = useI18n();
  const { data: backends = [], isLoading } = useBackendsQuery();
  const { data: steamEnv = null } = useSteamEnvQuery();
  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const { data: health = null } = useHealthReportQuery();
  const { updates, checkingAll } = useBackendsStore();
  const setActivePage = useShellStore((state) => state.setActivePage);

  const activateBackend = useActivateBackendMutation();
  const redetectSteam = useRedetectSteamMutation();
  const restartSteam = useRestartSteamMutation();
  const checkUpdate = useCheckBackendUpdateMutation();
  const checkAllUpdates = useCheckAllBackendUpdatesMutation();
  const installBackend = useInstallOrUpdateBackendMutation();

  const [filter, setFilter] = useState<"all" | "ready">("all");
  const [query, setQuery] = useState("");

  const visibleBackends = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return backends
      .filter(
        (backend) =>
          (filter !== "ready" || backend.ready) &&
          (!keyword ||
            `${backend.display_name}\0${backend.id}\0${backend.summary}\0${backend.details}`
              .toLowerCase()
              .includes(keyword)),
      )
      .sort(
        (a, b) =>
          Number(b.id === settings.active_backend) -
            Number(a.id === settings.active_backend) ||
          Number(b.ready) - Number(a.ready),
      );
  }, [backends, filter, query, settings.active_backend]);

  const readyCount = useMemo(
    () => backends.filter((backend) => backend.ready).length,
    [backends],
  );

  const detectedComponents = [
    { label: "SLSsteam.so", present: Boolean(steamEnv?.slssteam_so) },
    { label: "wrapper", present: Boolean(steamEnv?.slssteam_wrapper) },
    { label: "Lumen", present: Boolean(steamEnv?.lumen_dir) },
    { label: "CloudRedirect", present: Boolean(steamEnv?.cloudredirect_dir) },
    { label: "Millennium", present: Boolean(steamEnv?.millennium_plugins_dir) },
  ].sort((a, b) => Number(b.present) - Number(a.present));

  const { mutate: activateMutate } = activateBackend;
  const { mutate: checkUpdateMutate } = checkUpdate;
  const { mutate: installMutate } = installBackend;

  const handleActivate = useCallback(
    (id: BackendId) => activateMutate(id),
    [activateMutate],
  );
  const handleCheckUpdate = useCallback(
    (id: BackendId) => checkUpdateMutate(id),
    [checkUpdateMutate],
  );
  const handleInstall = useCallback(
    (id: BackendId) => installMutate(id),
    [installMutate],
  );

  return (
    <PageFrame
      icon={IconServer}
      color="orange"
      title={t.backendsTitle}
      subtitle={t.backendsSubtitle}
      maw={1120}
      actions={
        <>
          <ActionButton
            secondary
            size="sm"
            icon={IconCloudDownload}
            loading={checkingAll}
            onClick={() => checkAllUpdates.mutate()}
          >
            {t.backendsCheckAllUpdates}
          </ActionButton>
          <ActionButton
            secondary
            size="sm"
            icon={IconRefresh}
            loading={redetectSteam.isPending}
            onClick={() => redetectSteam.mutate()}
          >
            {t.backendsRedetect}
          </ActionButton>
          <ActionButton
            size="sm"
            icon={IconPower}
            loading={restartSteam.isPending}
            onClick={() => restartSteam.mutate()}
          >
            {t.actionRestartSteam}
          </ActionButton>
        </>
      }
      top={
        <>
          <M.Paper withBorder p="md">
            <M.Group justify="space-between" align="center" gap="sm">
              <Row gap="sm" miw={0} flex="1 1 240px">
                <CategoryIcon
                  icon={IconServer}
                  color={health?.steam_detected ? "teal" : "orange"}
                  size={34}
                  iconSize={18}
                />
                <M.Stack gap={2} miw={0}>
                  <M.Group gap="xs">
                    <M.Text fw={600} size="sm" c={BRIGHT_TEXT}>
                      {t.backendsSteamRoot}
                    </M.Text>
                    <StatusBadge
                      variant="dot"
                      color={health?.steam_running ? "teal" : "gray"}
                    >
                      {health?.steam_running ? t.steamRunning : t.steamStopped}
                    </StatusBadge>
                    {steamEnv?.is_flatpak && (
                      <StatusBadge color="brand">
                        {t.backendsFlatpak}
                      </StatusBadge>
                    )}
                  </M.Group>
                  <Row gap={6}>
                    <M.Text
                      size="xs"
                      ff="monospace"
                      lineClamp={1}
                      className="selectable"
                    >
                      {steamEnv?.root_dir || t.backendsNotDetected}
                    </M.Text>
                    {steamEnv?.root_dir ? (
                      <CopyActionIcon
                        value={steamEnv.root_dir}
                        label={t.backendsCopyPath}
                        copiedLabel={t.backendsPathCopied}
                      />
                    ) : (
                      <ActionButton
                        secondary
                        size="compact-xs"
                        icon={IconSettings}
                        iconSize={12}
                        onClick={() => setActivePage("settings")}
                      >
                        {t.backendsConfigurePath}
                      </ActionButton>
                    )}
                  </Row>
                </M.Stack>
              </Row>
              <M.Group gap={6} aria-label={t.backendsDetectedComponents}>
                {detectedComponents.map((component) => (
                  <StatusBadge
                    key={component.label}
                    variant={component.present ? "outline" : "dot"}
                    color={component.present ? "teal" : "gray"}
                    leftSection={
                      component.present && (
                        <AppIcon icon={IconCheck} size={10} />
                      )
                    }
                  >
                    {component.label}
                  </StatusBadge>
                ))}
              </M.Group>
            </M.Group>
          </M.Paper>

          <M.Group justify="space-between" gap="xs">
            <M.SegmentedControl
              size="sm"
              value={filter}
              onChange={(value) => setFilter(value as "all" | "ready")}
              data={[
                {
                  label: `${t.backendsFilterAll} (${backends.length})`,
                  value: "all",
                },
                {
                  label: `${t.backendsFilterReady} (${readyCount})`,
                  value: "ready",
                },
              ]}
            />
            <SearchInput
              w={240}
              value={query}
              onChange={setQuery}
              placeholder={t.backendsSearchPlaceholder}
              aria-label={t.backendsSearchPlaceholder}
            />
          </M.Group>
        </>
      }
    >
      {isLoading ? (
        <M.SimpleGrid cols={{ base: 1, lg: 2 }} spacing="sm" pb="md">
          {[0, 1, 2, 3].map((index) => (
            <M.Skeleton key={index} height={156} radius="md" />
          ))}
        </M.SimpleGrid>
      ) : !visibleBackends.length ? (
        <EmptyState
          icon={IconServerOff}
          color="orange"
          title={t.backendsEmptyTitle}
          description={t.backendsEmptyDesc}
          actions={
            <ActionButton
              secondary
              size="sm"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              {t.backendsResetFilter}
            </ActionButton>
          }
        />
      ) : (
        <M.SimpleGrid
          cols={{ base: 1, lg: 2 }}
          spacing="md"
          px={2}
          pt={3}
          pb="md"
        >
          {visibleBackends.map((backend) => (
            <BackendCard
              key={backend.id}
              backend={backend}
              isActive={backend.id === settings.active_backend}
              updateInfo={updates[backend.id]}
              isChecking={
                checkingAll ||
                (checkUpdate.isPending && checkUpdate.variables === backend.id)
              }
              isActivating={
                activateBackend.isPending &&
                activateBackend.variables === backend.id
              }
              isInstalling={
                installBackend.isPending &&
                installBackend.variables === backend.id
              }
              onActivate={handleActivate}
              onCheckUpdate={handleCheckUpdate}
              onInstall={handleInstall}
            />
          ))}
        </M.SimpleGrid>
      )}
    </PageFrame>
  );
}
