import * as M from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import type { CategoryColorName } from "@shared/renderer/lib/utils";
import { IconAlertCircle, IconRefresh } from "@tabler/icons-react";
import type { CSSProperties, ReactNode } from "react";
import type { ErrorFallbackProps } from "./ErrorBoundary";
import classes from "./Feedback.module.css";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  CategoryIcon,
  SECONDARY_TEXT,
  type TablerIcon,
} from "./primitives";

export function ErrorFallback({
  error,
  resetErrorBoundary,
}: ErrorFallbackProps) {
  const t = useI18n();
  const message = error instanceof Error ? error.message : String(error);
  return (
    <M.Center h="100%" p="lg">
      <M.Paper withBorder p="lg" maw={520} w="100%">
        <M.Stack gap="md">
          <M.Alert
            color="red"
            variant="outline"
            icon={<AppIcon icon={IconAlertCircle} size={18} />}
            title={t.errorBoundaryTitle}
          >
            <M.Text size="sm">{t.errorBoundaryDesc}</M.Text>
          </M.Alert>
          {message && (
            <M.Code block className="selectable">
              {message}
            </M.Code>
          )}
          <ActionButton icon={IconRefresh} onClick={resetErrorBoundary}>
            {t.errorBoundaryRetry}
          </ActionButton>
        </M.Stack>
      </M.Paper>
    </M.Center>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actions,
  color,
}: {
  icon: TablerIcon;
  title: string;
  description?: string;
  actions?: ReactNode;
  color?: CategoryColorName;
}) {
  return (
    <M.Center my="auto" py="xl" px="md" role="status">
      <M.Paper
        withBorder
        p="xl"
        radius="lg"
        w="100%"
        maw={440}
        className={classes.emptyCard}
      >
        <M.Stack align="center" gap="sm">
          <CategoryIcon
            icon={icon}
            color={color ?? "brand"}
            size={44}
            iconSize={22}
            radius="md"
          />
          <M.Text fw={600} size="md" ta="center" mt={4} c={BRIGHT_TEXT}>
            {title}
          </M.Text>
          {description && (
            <M.Text
              size="sm"
              c={SECONDARY_TEXT}
              ta="center"
              maw={380}
              lh={1.55}
            >
              {description}
            </M.Text>
          )}
          {actions && (
            <M.Group mt="xs" justify="center" gap="xs">
              {actions}
            </M.Group>
          )}
        </M.Stack>
      </M.Paper>
    </M.Center>
  );
}

export interface StatFilterItem<K extends string> {
  key: K;
  label: string;
  value: string | number;
  color: CategoryColorName;
  icon: TablerIcon;
  active?: boolean;
}

export function StatFilterRow<K extends string>({
  items,
  activeKey,
  onSelect,
}: {
  items: ReadonlyArray<StatFilterItem<K>>;
  activeKey: K;
  onSelect: (key: K) => void;
}) {
  return (
    <M.Paper
      withBorder
      className={classes.statBar}
      style={{ "--stat-cols": items.length } as CSSProperties}
    >
      {items.map((item) => {
        const isActive = item.active ?? activeKey === item.key;
        return (
          <M.UnstyledButton
            key={item.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelect(item.key)}
            className={`${classes.statCell} ${isActive ? classes.statCellActive : ""}`}
            style={
              {
                "--stat-accent": `var(--mantine-color-${item.color}-filled)`,
                "--stat-text": `var(--mantine-color-${item.color}-text)`,
              } as CSSProperties
            }
          >
            <M.Group
              justify="space-between"
              align="center"
              gap="xs"
              wrap="nowrap"
            >
              <M.Stack gap={4} miw={0}>
                <M.Group gap={6} wrap="nowrap">
                  <span className={classes.statIcon}>
                    <AppIcon icon={item.icon} size={15} color={item.color} />
                  </span>
                  <M.Text
                    size="xs"
                    fw={isActive ? 600 : 500}
                    c={isActive ? BRIGHT_TEXT : SECONDARY_TEXT}
                    lineClamp={1}
                  >
                    {item.label}
                  </M.Text>
                </M.Group>
                <M.Text
                  className={classes.statValue}
                  ff="monospace"
                  fw={700}
                  c={isActive ? "var(--stat-text)" : BRIGHT_TEXT}
                >
                  {item.value}
                </M.Text>
              </M.Stack>
              {isActive && (
                <span className={classes.activeMark} aria-hidden="true" />
              )}
            </M.Group>
          </M.UnstyledButton>
        );
      })}
    </M.Paper>
  );
}
