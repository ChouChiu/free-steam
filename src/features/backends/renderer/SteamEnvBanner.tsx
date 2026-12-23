import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  CategoryIcon,
  CopyActionIcon,
  Row,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import type { HealthReport, SteamEnvironment } from "@shared/types/index.ts";
import { IconCheck, IconServer, IconSettings } from "@tabler/icons-react";

export function SteamEnvBanner({
  steamEnv,
  health,
  onOpenSettings,
}: {
  steamEnv: SteamEnvironment | null;
  health: HealthReport | null;
  onOpenSettings: () => void;
}) {
  const t = useI18n();
  const detectedComponents = [
    { label: "SLSsteam.so", present: Boolean(steamEnv?.slssteam_so) },
    { label: "wrapper", present: Boolean(steamEnv?.slssteam_wrapper) },
    { label: "Lumen", present: Boolean(steamEnv?.lumen_dir) },
    { label: "CloudRedirect", present: Boolean(steamEnv?.cloudredirect_dir) },
    { label: "Millennium", present: Boolean(steamEnv?.millennium_plugins_dir) },
  ].sort((a, b) => Number(b.present) - Number(a.present));

  return (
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
                <StatusBadge color="brand">{t.backendsFlatpak}</StatusBadge>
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
                  onClick={onOpenSettings}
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
                component.present && <AppIcon icon={IconCheck} size={10} />
              }
            >
              {component.label}
            </StatusBadge>
          ))}
        </M.Group>
      </M.Group>
    </M.Paper>
  );
}
