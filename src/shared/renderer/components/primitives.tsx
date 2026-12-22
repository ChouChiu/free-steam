import * as M from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import {
  type CategoryColorName,
  iconColor,
  openExternalLink,
} from "@shared/renderer/lib/utils";
import {
  IconAlertCircle,
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconFolderOpen,
  IconRefresh,
  IconSearch,
} from "@tabler/icons-react";
import type {
  ComponentType,
  CSSProperties,
  MouseEvent,
  ReactNode,
  Ref,
} from "react";
import type { FallbackProps } from "react-error-boundary";
import appLogoUrl from "../../../../build/icon.svg";

export type TablerIcon = ComponentType<{
  size?: number | string;
  stroke?: number | string;
  color?: string;
  "aria-hidden"?: boolean | "true" | "false";
}>;

export const BRIGHT_TEXT = "var(--mantine-color-bright)";

export function AppLogo({ size = 28 }: { size?: number }) {
  return (
    <img
      src={appLogoUrl}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      draggable={false}
      style={{ display: "block", flexShrink: 0 }}
    />
  );
}

export function AppIcon({
  icon: Icon,
  size = 15,
  color,
}: {
  icon: TablerIcon;
  size?: number;
  color?: CategoryColorName;
}) {
  return (
    <Icon size={size} color={color && iconColor(color)} aria-hidden="true" />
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
  iconSize = 15,
  variant = "default",
  radius,
}: {
  icon: TablerIcon;
  color: CategoryColorName;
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
      type="scroll"
      scrollbarSize={6}
      scrollHideDelay={400}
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
}

export function ActionButton({
  icon,
  iconSize = 15,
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
  iconSize = 15,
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

export function ErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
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
    <M.Center py={56} px="md" role="status">
      <M.Paper withBorder p="xl" w="100%" maw={440} className="anim-enter">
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
    <M.SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
      {items.map((item) => {
        const isActive = item.active ?? activeKey === item.key;
        return (
          <M.UnstyledButton
            key={item.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelect(item.key)}
            w="100%"
            style={{ borderRadius: "var(--mantine-radius-md)" }}
          >
            <M.Paper
              withBorder
              px="sm"
              py="xs"
              className={`card-hover ${isActive ? "ring-active" : ""}`}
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

export function PathPickerInput({
  value = "",
  onChange,
  label,
  ...rest
}: Omit<M.TextInputProps, "value" | "onChange" | "rightSection"> & {
  value?: string;
  onChange: (value: string) => void;
}) {
  const t = useI18n();
  const browseAriaLabel =
    typeof label === "string" && label
      ? `${t.settingsBrowseDir}: ${label}`
      : t.settingsBrowseDir;

  return (
    <M.TextInput
      {...rest}
      label={label}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      rightSection={
        <IconButton
          icon={IconFolderOpen}
          label={browseAriaLabel}
          tooltip={t.settingsBrowseDir}
          onClick={() =>
            void window.api.system
              .openDialog({
                multiple: false,
                directory: true,
                defaultPath: value || undefined,
              })
              .then((selected) => selected && onChange(selected))
          }
        />
      }
    />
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
          className="no-shrink"
        />
      )}
    </M.CopyButton>
  );
}

export function SearchInput({
  value,
  onChange,
  onClear,
  inputRef,
  ...rest
}: Omit<M.TextInputProps, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const t = useI18n();
  return (
    <M.TextInput
      ref={inputRef}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      leftSection={<AppIcon icon={IconSearch} />}
      rightSection={
        value && (
          <M.CloseButton
            size="sm"
            aria-label={t.ariaClearSearch}
            onClick={() => {
              onChange("");
              onClear?.();
            }}
          />
        )
      }
      {...rest}
    />
  );
}

export function ExternalLinkBadge({
  href,
  children,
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
      rightSection={<AppIcon icon={IconExternalLink} size={11} />}
      className="clickable-badge"
      {...rest}
    >
      {children}
    </M.Badge>
  );
}
