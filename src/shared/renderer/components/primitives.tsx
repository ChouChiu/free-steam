import * as M from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import {
  type CategoryColorName,
  iconColor,
  openExternalLink,
} from "@shared/renderer/lib/utils";
import { IconCheck, IconCopy, IconExternalLink } from "@tabler/icons-react";
import type { ComponentType, MouseEvent, ReactNode } from "react";
import appLogoUrl from "../../../../build/icon.svg";
import classes from "./primitives.module.css";

export type TablerIcon = ComponentType<{
  size?: number | string;
  stroke?: number | string;
  color?: string;
  "aria-hidden"?: boolean | "true" | "false";
}>;

export const BRIGHT_TEXT = "var(--mantine-color-bright)";
export const SECONDARY_TEXT = "var(--fs-text-secondary)";

export function AppLogo({ size = 28 }: { size?: number }) {
  return (
    <img
      src={appLogoUrl}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      draggable={false}
      className={classes.logo}
    />
  );
}

export function AppIcon({
  icon: Icon,
  size = 16,
  stroke = 1.75,
  color,
}: {
  icon: TablerIcon;
  size?: number;
  stroke?: number;
  color?: CategoryColorName;
}) {
  return (
    <Icon
      size={size}
      stroke={stroke}
      color={color && iconColor(color)}
      aria-hidden="true"
    />
  );
}

export function Row(props: M.GroupProps) {
  return <M.Group gap="xs" wrap="nowrap" {...props} />;
}

export function Split(props: M.GroupProps) {
  return <M.Group justify="space-between" gap="xs" wrap="nowrap" {...props} />;
}

export function StatusBadge({
  variant = "outline",
  ...rest
}: M.BadgeProps & { title?: string }) {
  return <M.Badge size="xs" variant={variant} {...rest} />;
}

export function CategoryIcon({
  icon,
  color,
  size = 28,
  iconSize = 16,
  variant = "default",
  radius = "sm",
}: {
  icon: TablerIcon;
  color?: CategoryColorName;
  size?: number;
  iconSize?: number;
  variant?: string;
  radius?: string;
}) {
  return (
    <M.ThemeIcon
      size={size}
      radius={radius}
      variant={variant}
      color={color}
      aria-hidden="true"
    >
      <AppIcon
        icon={icon}
        size={iconSize}
        color={variant === "filled" ? undefined : color}
      />
    </M.ThemeIcon>
  );
}

export function SmoothScrollArea(props: M.ScrollAreaProps) {
  return (
    <M.ScrollArea
      type="auto"
      scrollbars="y"
      scrollbarSize={10}
      offsetScrollbars="y"
      {...props}
    />
  );
}

export interface ActionButtonProps extends M.ButtonProps {
  icon?: TablerIcon;
  iconSize?: number;
  iconColor?: CategoryColorName;
  secondary?: boolean;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  type?: "button" | "submit" | "reset";
  form?: string;
}

export function ActionButton({
  icon,
  iconSize = 16,
  iconColor: color,
  secondary,
  variant,
  type = "button",
  ...rest
}: ActionButtonProps) {
  return (
    <M.Button
      type={type}
      variant={secondary ? "default" : variant}
      leftSection={
        icon && <AppIcon icon={icon} size={iconSize} color={color} />
      }
      {...rest}
    />
  );
}

export interface IconButtonProps extends Omit<M.ActionIconProps, "children"> {
  icon: TablerIcon;
  label: string;
  title?: string;
  tooltip?: string | boolean;
  iconSize?: number;
  iconColor?: CategoryColorName;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
}

export function IconButton({
  icon,
  label,
  tooltip,
  iconSize = 16,
  iconColor: color,
  ...rest
}: IconButtonProps) {
  const button = (
    <M.ActionIcon variant="default" aria-label={label} {...rest}>
      <AppIcon icon={icon} size={iconSize} color={color} />
    </M.ActionIcon>
  );
  if (!tooltip) return button;
  return (
    <M.Tooltip label={tooltip === true ? label : tooltip}>{button}</M.Tooltip>
  );
}

export function CopyActionIcon({
  value,
  label,
  copiedLabel,
  variant = "default",
}: {
  value: string;
  label: string;
  copiedLabel?: string;
  variant?: string;
}) {
  const t = useI18n();
  const resolvedCopiedLabel = copiedLabel ?? t.backendsHintCopied;
  return (
    <M.CopyButton value={value} timeout={1500}>
      {({ copied, copy }) => (
        <IconButton
          size="xs"
          variant={variant}
          color={copied ? "teal" : undefined}
          icon={copied ? IconCheck : IconCopy}
          iconSize={12}
          label={copied ? resolvedCopiedLabel : label}
          tooltip
          onClick={copy}
          className={classes.noShrink}
        />
      )}
    </M.CopyButton>
  );
}

export function ExternalLinkBadge({
  href,
  children,
  className,
  ...rest
}: Omit<M.BadgeProps, "component"> & { href: string; children: ReactNode }) {
  return (
    <M.Badge
      component="a"
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        event.stopPropagation();
        void openExternalLink(href, event);
      }}
      rightSection={<AppIcon icon={IconExternalLink} size={12} />}
      className={
        className
          ? `${classes.clickableBadge} ${className}`
          : classes.clickableBadge
      }
      {...rest}
    >
      {children}
    </M.Badge>
  );
}
