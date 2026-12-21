import { Badge, Group, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import type { ReactNode } from "react";
import classes from "./PageHeader.module.css";

export function PageHeader({
  icon,
  color,
  title,
  subtitle,
  badge,
  actions,
}: {
  icon: ReactNode;
  color?: string;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className={classes.header}>
      <div className={classes.titleGroup}>
        <ThemeIcon size={36} variant="default" color={color} aria-hidden="true">
          {icon}
        </ThemeIcon>
        <Stack gap={2} className={classes.titleText}>
          <Group gap="xs" wrap="nowrap">
            <Title order={3} c="var(--mantine-color-bright)" lineClamp={1}>
              {title}
            </Title>
            {badge ? (
              typeof badge === "string" || typeof badge === "number" ? (
                <Badge variant="outline" color={color}>
                  {badge}
                </Badge>
              ) : (
                badge
              )
            ) : null}
          </Group>
          {subtitle ? (
            <Text size="sm" lineClamp={2}>
              {subtitle}
            </Text>
          ) : null}
        </Stack>
      </div>
      {actions ? <div className={classes.actions}>{actions}</div> : null}
    </header>
  );
}
