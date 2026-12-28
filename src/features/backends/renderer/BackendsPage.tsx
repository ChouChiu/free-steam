import * as M from "@mantine/core";
import {
  ActionButton,
  EmptyState,
  PageFrame,
  SearchInput,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import {
  DEFAULT_SETTINGS,
  useActivateBackendMutation,
  useBackendsQuery,
  useHealthReportQuery,
  useRestartSteamMutation,
  useSettingsQuery,
  useSteamEnvQuery,
} from "@shared/renderer/queries";
import { useShellStore } from "@shared/renderer/state";
import type { BackendId } from "@shared/types/index.ts";
import {
  IconCloudDownload,
  IconPower,
  IconRefresh,
  IconServer,
  IconServerOff,
} from "@tabler/icons-react";
import { useCallback, useMemo, useState } from "react";
import { BackendCard } from "./BackendCard";
import {
  useBackendsStore,
  useCheckAllBackendUpdatesMutation,
  useCheckBackendUpdateMutation,
  useInstallOrUpdateBackendMutation,
  useRedetectSteamMutation,
} from "./queries";
import { SteamEnvBanner } from "./SteamEnvBanner";

export function BackendsPage() {
  const t = useI18n();
  const { data: backends = [], isLoading } = useBackendsQuery();
  const { data: steamEnv = null } = useSteamEnvQuery();
  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const { data: health = null } = useHealthReportQuery();
  const updates = useBackendsStore((state) => state.updates);
  const checkingAll = useBackendsStore((state) => state.checkingAll);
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
          <SteamEnvBanner
            steamEnv={steamEnv}
            health={health}
            onOpenSettings={() => setActivePage("settings")}
          />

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
