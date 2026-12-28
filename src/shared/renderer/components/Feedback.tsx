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
  color = "brand",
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
        w="100%"
        maw={440}
        className={classes.emptyCard}
      >
        <M.Stack align="center" gap="sm">
          <CategoryIcon
            icon={icon}
            color={color}
            size={56}
            iconSize={26}
            radius="xl"
          />
          <M.Text fw={600} size="md" ta="center" mt={4} c={BRIGHT_TEXT}>
            {title}
          </M.Text>
          {description && (
            <M.Text size="sm" ta="center" maw={420} lh={1.55}>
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
    <M.SimpleGrid cols={{ base: 2, sm: items.length }} spacing="xs">
      {items.map((item) => {
        const isActive = item.active ?? activeKey === item.key;
        return (
          <M.UnstyledButton
            key={item.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelect(item.key)}
            className={classes.statButton}
          >
            <M.Paper
              withBorder
              px="sm"
              py="xs"
              className={`${classes.statCard} ${isActive ? classes.statCardActive : ""}`}
              style={
                {
                  "--ring-color": `var(--mantine-color-${item.color}-filled)`,
                } as CSSProperties
              }
            >
              <M.Stat size="sm">
                <M.Stat.Icon>
                  <CategoryIcon
                    icon={item.icon}
                    color={item.color}
                    variant={isActive ? "filled" : "default"}
                  />
                </M.Stat.Icon>
                <M.Stat.Label>{item.label}</M.Stat.Label>
                <M.Stat.Value ff="monospace">{item.value}</M.Stat.Value>
              </M.Stat>
            </M.Paper>
          </M.UnstyledButton>
        );
      })}
    </M.SimpleGrid>
  );
}
