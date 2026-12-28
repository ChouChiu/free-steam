import * as M from "@mantine/core";
import {
  AppIcon,
  AppLogo,
  BRIGHT_TEXT,
  Row,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { formatShortcut, openExternalLink } from "@shared/renderer/lib/utils";
import {
  IconBrandGithub,
  IconExternalLink,
  IconKeyboard,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import classes from "./SettingsPage.module.css";
import { SettingsSection } from "./SettingsSections";

const REPO_URL = "https://github.com/ChouChiu/free-steam";
const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`;

export function ShortcutsSection() {
  const t = useI18n();
  const shortcuts = [
    { keyLabel: formatShortcut("K"), description: t.spotlightButton },
    { keyLabel: formatShortcut("F"), description: t.shortcutFocusSearch },
    { keyLabel: formatShortcut("R"), description: t.actionRefresh },
    { keyLabel: `${formatShortcut("1")}–6`, description: t.spotlightGroupNav },
    { keyLabel: "Esc", description: t.shortcutCloseInspector },
  ];

  return (
    <SettingsSection
      fullHeight
      icon={IconKeyboard}
      color="violet"
      title={t.settingsSectionShortcuts}
    >
      <M.SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        {shortcuts.map((shortcut) => (
          <Split
            key={shortcut.keyLabel}
            px={8}
            py={6}
            className={classes.shortcutChip}
          >
            <M.Text size="xs" lineClamp={1}>
              {shortcut.description}
            </M.Text>
            <M.Kbd
              size="xs"
              className={`${classes.noShrink} ${classes.nowrap}`}
            >
              {shortcut.keyLabel}
            </M.Kbd>
          </Split>
        ))}
      </M.SimpleGrid>
    </SettingsSection>
  );
}

export function AboutSection({ extra }: { extra?: ReactNode }) {
  const t = useI18n();
  return (
    <SettingsSection
      icon={IconBrandGithub}
      color="brand"
      title={t.settingsSectionAbout}
    >
      <Split gap="sm">
        <Row gap="sm">
          <AppLogo size={28} />
          <M.Text fw={600} size="sm" c={BRIGHT_TEXT}>
            {t.appTitle}
          </M.Text>
          <StatusBadge variant="default">v{__APP_VERSION__}</StatusBadge>
        </Row>
        <StatusBadge variant="default" color="brand">
          AGPL-3.0
        </StatusBadge>
      </Split>
      {extra && (
        <>
          <M.Divider />
          {extra}
        </>
      )}
      <M.Divider />
      <Split gap="sm">
        <M.Text size="xs" className={classes.noShrink}>
          {t.settingsAboutRepo}
        </M.Text>
        <M.Anchor
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => openExternalLink(REPO_URL, event)}
          size="xs"
          ff="monospace"
          className={classes.externalAnchor}
        >
          {REPO_URL}
          <AppIcon icon={IconExternalLink} size={11} />
        </M.Anchor>
      </Split>
      <M.Divider />
      <Split gap="sm">
        <M.Text size="xs" className={classes.noShrink}>
          {t.settingsAboutLicense}
        </M.Text>
        <M.Anchor
          href={LICENSE_URL}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => openExternalLink(LICENSE_URL, event)}
          size="xs"
          className={classes.externalAnchor}
        >
          GNU AGPL-3.0-or-later
          <AppIcon icon={IconExternalLink} size={11} />
        </M.Anchor>
      </Split>
    </SettingsSection>
  );
}
