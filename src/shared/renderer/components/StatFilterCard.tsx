import { Paper, Stat, ThemeIcon, UnstyledButton } from "@mantine/core";
import {
  type CategoryColorName,
  iconColor,
} from "@shared/renderer/lib/categoryColors";
import {
  type CSSProperties,
  cloneElement,
  isValidElement,
  type ReactNode,
} from "react";
import classes from "./StatFilterCard.module.css";

export function StatFilterCard({
  label,
  value,
  icon,
  color = "brand",
  active,
  onClick,
}: {
  label: string;
  value: string | number;
  icon: ReactNode;
  color?: CategoryColorName | "gray";
  active: boolean;
  onClick: () => void;
}) {
  const accentColor: CategoryColorName = color === "gray" ? "blue" : color;
  const style = {
    "--stat-accent": `var(--mantine-color-${accentColor}-filled)`,
  } as CSSProperties;

  const renderedIcon =
    !active && isValidElement<{ color?: string }>(icon)
      ? cloneElement(icon, { color: iconColor(accentColor) })
      : icon;

  return (
    <UnstyledButton
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={classes.button}
    >
      <Paper
        withBorder
        px="sm"
        py="xs"
        className={`${classes.card} ${active ? classes.active : ""}`}
        style={style}
      >
        <Stat size="sm">
          <Stat.Icon>
            <ThemeIcon
              size={28}
              variant={active ? "filled" : "default"}
              color={accentColor}
              aria-hidden="true"
            >
              {renderedIcon}
            </ThemeIcon>
          </Stat.Icon>
          <Stat.Label>{label}</Stat.Label>
          <Stat.Value ff="monospace">{value}</Stat.Value>
        </Stat>
      </Paper>
    </UnstyledButton>
  );
}
