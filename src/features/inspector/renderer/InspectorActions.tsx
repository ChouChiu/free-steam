import { useUninstallGameMutation } from "@features/library/renderer";
import { useExportPackageMutation } from "@features/packages/renderer";
import { useSourcesQuery } from "@features/sources/renderer";
import { useInstallGameMutation } from "@features/tasks/renderer";
import {
  ActionIcon,
  Button,
  Group,
  Menu,
  Select,
  Stack,
  Text,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { useI18n } from "@shared/renderer/i18n";
import {
  IconDotsVertical,
  IconDownload,
  IconFileExport,
  IconRefresh,
  IconTrash,
} from "@tabler/icons-react";

export function InspectorActions({
  appId,
  title,
  installed,
  selectedSource,
  onSelectSource,
}: {
  appId: number;
  title: string;
  installed: boolean;
  selectedSource: string;
  onSelectSource: (source: string) => void;
}) {
  const t = useI18n();
  const { data: sources = [] } = useSourcesQuery();
  const installGame = useInstallGameMutation();
  const exportPkg = useExportPackageMutation();
  const uninstallGame = useUninstallGameMutation();

  const sourceOptions = [
    { value: "auto", label: t.inspSourceAuto },
    ...sources
      .filter((s) => s.enabled)
      .map((s) => ({ value: s.id, label: s.name })),
  ];

  const handleInstallOrUpdate = (action: "install" | "update") => {
    installGame.mutate({
      appId,
      gameName: title,
      action,
      preferredSourceId: selectedSource === "auto" ? null : selectedSource,
    });
  };

  const handleUninstall = () => {
    modals.openConfirmModal({
      title: t.inspUninstallTitle,
      children: (
        <Stack gap="xs">
          <Text size="sm" fw={600}>
            {title} ({appId})
          </Text>
          <Text size="sm">{t.inspUninstallBody}</Text>
        </Stack>
      ),
      labels: { confirm: t.inspConfirmRemove, cancel: t.inspCancel },
      confirmProps: { color: "red" },
      onConfirm: () => uninstallGame.mutate(appId),
    });
  };

  return (
    <>
      <Select
        label={t.inspSourceLabel}
        data={sourceOptions}
        value={selectedSource}
        onChange={(v) => onSelectSource(v ?? "auto")}
      />

      <Group gap="xs" wrap="nowrap">
        {installed ? (
          <>
            <Button
              size="sm"
              flex={1}
              loading={installGame.isPending}
              leftSection={<IconRefresh size={15} aria-hidden="true" />}
              onClick={() => handleInstallOrUpdate("update")}
            >
              {t.inspUpdate}
            </Button>
            <Button
              size="sm"
              variant="default"
              loading={exportPkg.isPending}
              leftSection={<IconFileExport size={15} aria-hidden="true" />}
              onClick={() => exportPkg.mutate(appId)}
            >
              {t.inspExport}
            </Button>
            <Menu position="bottom-end" withinPortal floatingStrategy="fixed">
              <Menu.Target>
                <ActionIcon
                  variant="default"
                  size="input-sm"
                  aria-label={t.inspMore}
                >
                  <IconDotsVertical size={16} aria-hidden="true" />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  color="red"
                  leftSection={<IconTrash size={14} aria-hidden="true" />}
                  onClick={handleUninstall}
                >
                  {t.inspUninstall}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </>
        ) : (
          <Button
            size="sm"
            flex={1}
            loading={installGame.isPending}
            leftSection={<IconDownload size={15} aria-hidden="true" />}
            onClick={() => handleInstallOrUpdate("install")}
          >
            {t.inspInstall}
          </Button>
        )}
      </Group>
    </>
  );
}
