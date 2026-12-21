import {
  DEFAULT_SETTINGS,
  useHealthReportQuery,
  useSettingsQuery,
} from "@features/settings/renderer";
import { useShellStore } from "@features/shell/renderer";
import {
  ActionIcon,
  Badge,
  Button,
  CloseButton,
  CopyButton,
  Group,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
  Tooltip,
} from "@mantine/core";
import { EmptyState } from "@shared/renderer/components/EmptyState";
import { PageHeader } from "@shared/renderer/components/PageHeader";
import { SmoothScrollArea } from "@shared/renderer/components/SmoothScrollArea";
import { useI18n } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
import type { BackendId } from "@shared/types/index.ts";
import {
  IconCheck,
  IconCloudDownload,
  IconCopy,
  IconPower,
  IconRefresh,
  IconSearch,
  IconServer,
  IconServerOff,
  IconSettings,
} from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { BackendCard } from "./BackendCard";
import {
  useActivateBackendMutation,
  useBackendsQuery,
  useCheckAllBackendUpdatesMutation,
  useCheckBackendUpdateMutation,
  useInstallOrUpdateBackendMutation,
  useRedetectSteamMutation,
  useRestartSteamMutation,
  useSteamEnvQuery,
} from "./queries";
import { useBackendsStore } from "./store";

type BackendFilter = "all" | "ready";

export function BackendsPage() {
  const t = useI18n();
  const { data: backends = [], isLoading } = useBackendsQuery();
  const { data: steamEnv = null } = useSteamEnvQuery();
  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const { data: healthReport = null } = useHealthReportQuery();

  const backendUpdates = useBackendsStore((s) => s.updates);
  const checkingAll = useBackendsStore((s) => s.checkingAll);
  const setActivePage = useShellStore((s) => s.setActivePage);

  const activateBackend = useActivateBackendMutation();
  const redetectSteam = useRedetectSteamMutation();
  const restartSteam = useRestartSteamMutation();
  const checkOne = useCheckBackendUpdateMutation();
  const checkAll = useCheckAllBackendUpdatesMutation();
  const installOrUpdate = useInstallOrUpdateBackendMutation();

  const [filter, setFilter] = useState<BackendFilter>("all");
  const [query, setQuery] = useState("");
  const [checkingId, setCheckingId] = useState<BackendId | null>(null);
  const [installingId, setInstallingId] = useState<BackendId | null>(null);

  const sortedAndFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = backends.filter((b) => {
      if (filter === "ready" && !b.ready) return false;
      if (!q) return true;
      return (
        b.display_name.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q) ||
        b.summary.toLowerCase().includes(q) ||
        b.details.toLowerCase().includes(q)
      );
    });
    return [...filtered].sort((a, b) => {
      const aActive = a.id === settings.active_backend ? 1 : 0;
      const bActive = b.id === settings.active_backend ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      const aReady = a.ready ? 1 : 0;
      const bReady = b.ready ? 1 : 0;
      return bReady - aReady;
    });
  }, [backends, filter, query, settings.active_backend]);

  const readyCount = useMemo(
    () => backends.filter((b) => b.ready).length,
    [backends],
  );

  const handleCheckOne = async (id: BackendId) => {
    setCheckingId(id);
    try {
      await checkOne.mutateAsync(id);
    } finally {
      setCheckingId(null);
    }
  };

  const handleInstall = async (id: BackendId) => {
    setInstallingId(id);
    try {
      await installOrUpdate.mutateAsync(id);
    } finally {
      setInstallingId(null);
    }
  };

  const components = [
    { label: "SLSsteam.so", present: Boolean(steamEnv?.slssteam_so) },
    { label: "wrapper", present: Boolean(steamEnv?.slssteam_wrapper) },
    { label: "Lumen", present: Boolean(steamEnv?.lumen_dir) },
    { label: "CloudRedirect", present: Boolean(steamEnv?.cloudredirect_dir) },
    {
      label: "Millennium",
      present: Boolean(steamEnv?.millennium_plugins_dir),
    },
  ].sort((a, b) => Number(b.present) - Number(a.present));

  return (
    <Stack
      h="100%"
      gap="md"
      pt="md"
      px="md"
      pb={0}
      maw={1120}
      w="100%"
      mx="auto"
    >
      <PageHeader
        icon={<IconServer size={18} color={iconColor("orange")} />}
        color="orange"
        title={t.backendsTitle}
        subtitle={t.backendsSubtitle}
        actions={
          <>
            <Button
              size="sm"
              variant="default"
              loading={checkingAll}
              leftSection={<IconCloudDownload size={15} aria-hidden="true" />}
              onClick={() => checkAll.mutate()}
            >
              {t.backendsCheckAllUpdates}
            </Button>
            <Button
              size="sm"
              variant="default"
              loading={redetectSteam.isPending}
              leftSection={<IconRefresh size={15} aria-hidden="true" />}
              onClick={() => redetectSteam.mutate()}
            >
              {t.backendsRedetect}
            </Button>
            <Button
              size="sm"
              loading={restartSteam.isPending}
              leftSection={<IconPower size={15} aria-hidden="true" />}
              onClick={() => restartSteam.mutate()}
            >
              {t.actionRestartSteam}
            </Button>
          </>
        }
      />

      <Paper withBorder p="md">
        <Group justify="space-between" align="center" gap="sm">
          <Group gap="sm" wrap="nowrap" miw={0} flex="1 1 240px">
            <ThemeIcon
              size={34}
              variant="default"
              color={healthReport?.steam_detected ? "teal" : "orange"}
              aria-hidden="true"
            >
              <IconServer
                size={18}
                color={iconColor(
                  healthReport?.steam_detected ? "teal" : "orange",
                )}
              />
            </ThemeIcon>
            <Stack gap={2} miw={0}>
              <Group gap="xs">
                <Text fw={600} size="sm" c="var(--mantine-color-bright)">
                  {t.backendsSteamRoot}
                </Text>
                <Badge
                  size="xs"
                  variant="dot"
                  color={healthReport?.steam_running ? "teal" : "gray"}
                >
                  {healthReport?.steam_running
                    ? t.steamRunning
                    : t.steamStopped}
                </Badge>
                {steamEnv?.is_flatpak ? (
                  <Badge size="xs" variant="outline" color="brand">
                    {t.backendsFlatpak}
                  </Badge>
                ) : null}
              </Group>
              <Group gap={6} wrap="nowrap">
                <Text
                  size="xs"
                  ff="monospace"
                  lineClamp={1}
                  className="selectable"
                >
                  {steamEnv?.root_dir || t.backendsNotDetected}
                </Text>
                {steamEnv?.root_dir ? (
                  <CopyButton value={steamEnv.root_dir}>
                    {({ copied, copy }) => (
                      <Tooltip
                        label={
                          copied ? t.backendsPathCopied : t.backendsCopyPath
                        }
                      >
                        <ActionIcon
                          size="xs"
                          variant="default"
                          color={copied ? "teal" : undefined}
                          aria-label={t.backendsCopyPath}
                          onClick={copy}
                        >
                          {copied ? (
                            <IconCheck size={12} aria-hidden="true" />
                          ) : (
                            <IconCopy size={12} aria-hidden="true" />
                          )}
                        </ActionIcon>
                      </Tooltip>
                    )}
                  </CopyButton>
                ) : (
                  <Button
                    size="compact-xs"
                    variant="default"
                    leftSection={<IconSettings size={12} aria-hidden="true" />}
                    onClick={() => setActivePage("settings")}
                  >
                    {t.backendsConfigurePath}
                  </Button>
                )}
              </Group>
            </Stack>
          </Group>

          <Group gap={6} aria-label={t.backendsDetectedComponents}>
            {components.map((c) => (
              <Badge
                key={c.label}
                size="xs"
                variant={c.present ? "outline" : "dot"}
                color={c.present ? "teal" : "gray"}
                leftSection={
                  c.present ? (
                    <IconCheck size={10} aria-hidden="true" />
                  ) : undefined
                }
              >
                {c.label}
              </Badge>
            ))}
          </Group>
        </Group>
      </Paper>

      <Group justify="space-between" gap="xs">
        <SegmentedControl
          size="sm"
          value={filter}
          onChange={(v) => setFilter(v as BackendFilter)}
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
        <TextInput
          w={240}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          placeholder={t.backendsSearchPlaceholder}
          aria-label={t.backendsSearchPlaceholder}
          leftSection={<IconSearch size={14} aria-hidden="true" />}
          rightSection={
            query ? (
              <CloseButton
                size="xs"
                aria-label={t.backendsResetFilter}
                onClick={() => setQuery("")}
              />
            ) : null
          }
        />
      </Group>

      <SmoothScrollArea flex={1} mih={0}>
        {isLoading ? (
          <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="sm" pb="md">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} height={156} radius="md" />
            ))}
          </SimpleGrid>
        ) : sortedAndFiltered.length === 0 ? (
          <EmptyState
            icon={
              <IconServerOff
                size={28}
                stroke={1.6}
                color={iconColor("orange")}
              />
            }
            title={t.backendsEmptyTitle}
            description={t.backendsEmptyDesc}
            color="orange"
            actions={
              <Button
                size="sm"
                variant="default"
                onClick={() => {
                  setFilter("all");
                  setQuery("");
                }}
              >
                {t.backendsResetFilter}
              </Button>
            }
          />
        ) : (
          <SimpleGrid
            cols={{ base: 1, lg: 2 }}
            spacing="md"
            px={2}
            pt={3}
            pb="md"
          >
            {sortedAndFiltered.map((backend) => (
              <BackendCard
                key={backend.id}
                backend={backend}
                isActive={backend.id === settings.active_backend}
                updateInfo={backendUpdates[backend.id]}
                checking={checkingId === backend.id || checkingAll}
                activating={
                  activateBackend.isPending &&
                  activateBackend.variables === backend.id
                }
                installing={installingId === backend.id}
                onActivate={() => activateBackend.mutate(backend.id)}
                onCheckUpdate={() => void handleCheckOne(backend.id)}
                onInstallOrUpdate={() => void handleInstall(backend.id)}
              />
            ))}
          </SimpleGrid>
        )}
      </SmoothScrollArea>
    </Stack>
  );
}
