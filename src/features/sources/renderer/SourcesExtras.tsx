import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  ExternalLinkBadge,
  Row,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import {
  IconActivity,
  IconBolt,
  IconExternalLink,
  IconPlus,
  IconRotate,
  IconUpload,
} from "@tabler/icons-react";
import classes from "./SourcesPage.module.css";
import { EXTERNAL_MANIFEST_SITES } from "./sourceGuides";

export function SourcesHeaderActions({
  pingingAll,
  autoSorting,
  resetting,
  onPingAll,
  onAutoSort,
  onReset,
  onAdd,
}: {
  pingingAll: boolean;
  autoSorting: boolean;
  resetting: boolean;
  onPingAll: () => void;
  onAutoSort: () => void;
  onReset: () => void;
  onAdd: () => void;
}) {
  const t = useI18n();
  return (
    <>
      <ActionButton
        secondary
        size="sm"
        icon={IconActivity}
        loading={pingingAll}
        onClick={onPingAll}
      >
        {t.sourcesPingAll}
      </ActionButton>
      <ActionButton
        secondary
        size="sm"
        icon={IconBolt}
        loading={autoSorting}
        onClick={onAutoSort}
      >
        {t.sourcesAutoSort}
      </ActionButton>
      <ActionButton
        secondary
        size="sm"
        icon={IconRotate}
        loading={resetting}
        onClick={onReset}
      >
        {t.sourcesReset}
      </ActionButton>
      <ActionButton size="sm" icon={IconPlus} onClick={onAdd}>
        {t.sourcesAdd}
      </ActionButton>
    </>
  );
}

export function ExternalSitesCard({ onImport }: { onImport: () => void }) {
  const t = useI18n();
  return (
    <M.Paper withBorder p="md">
      <M.Stack gap="sm">
        <M.Group justify="space-between" gap="sm">
          <Row gap="xs" miw={0} flex={1}>
            <span className={classes.mutedIcon}>
              <AppIcon icon={IconExternalLink} size={16} color="teal" />
            </span>
            <M.Text fw={600} size="sm" c={BRIGHT_TEXT}>
              {t.sourcesExternalTitle}
            </M.Text>
          </Row>
          <ActionButton
            secondary
            size="sm"
            className={classes.noShrink}
            icon={IconUpload}
            iconSize={16}
            onClick={onImport}
          >
            {t.actionImport}
          </ActionButton>
        </M.Group>
        <M.Group gap="xs">
          {EXTERNAL_MANIFEST_SITES.map((site) => (
            <ExternalLinkBadge
              key={site.url}
              href={site.url}
              size="sm"
              variant="default"
            >
              {site.label}
            </ExternalLinkBadge>
          ))}
        </M.Group>
      </M.Stack>
    </M.Paper>
  );
}
