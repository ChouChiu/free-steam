import { generateColors } from "@mantine/colors-generator";
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Code,
  type CSSVariablesResolver,
  createTheme,
  Drawer,
  Kbd,
  Loader,
  type MantineColorsTuple,
  type MantineThemeOverride,
  Menu,
  Modal,
  NavLink,
  Notification,
  Paper,
  Popover,
  SegmentedControl,
  Select,
  Stepper,
  Tabs,
  Tooltip,
} from "@mantine/core";
import classes from "./theme.module.css";

const APP_FONT_FAMILY =
  '"MiSans", "MiSans VF", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

const APP_MONO_FAMILY =
  '"JetBrains Mono", "MiSans", "MiSans VF", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

export const DEFAULT_ACCENT_HEX = "#147c94";

// Quarry preset fallback (#147c94 brand, cold neutrals).
export const DEFAULT_BRAND_PALETTE: MantineColorsTuple = generateColors(
  DEFAULT_ACCENT_HEX,
  { baseShade: 6 },
);

const gray: MantineColorsTuple = [
  "oklch(0.98 0.003 255)",
  "oklch(0.96 0.004 255)",
  "oklch(0.93 0.006 255)",
  "oklch(0.89 0.008 255)",
  "oklch(0.84 0.01 255)",
  "oklch(0.74 0.012 255)",
  "oklch(0.61 0.012 255)",
  "oklch(0.47 0.012 255)",
  "oklch(0.38 0.011 255)",
  "oklch(0.3 0.01 255)",
];

const dark: MantineColorsTuple = [
  "oklch(0.83 0.012 255)",
  "oklch(0.74 0.012 255)",
  "oklch(0.65 0.012 255)",
  "oklch(0.5 0.012 255)",
  "oklch(0.4 0.012 255)",
  "oklch(0.32 0.012 255)",
  "oklch(0.28 0.012 255)",
  "oklch(0.24 0.012 255)",
  "oklch(0.2 0.012 255)",
  "oklch(0.17 0.012 255)",
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function buildBrandPalette(
  accentHex?: string | null,
): MantineColorsTuple {
  const normalized = accentHex?.trim();
  if (!normalized || !HEX_COLOR_RE.test(normalized)) {
    return DEFAULT_BRAND_PALETTE;
  }
  try {
    return generateColors(normalized, { baseShade: 6 });
  } catch {
    return DEFAULT_BRAND_PALETTE;
  }
}

function buildAppTheme(brand: MantineColorsTuple): MantineThemeOverride {
  return createTheme({
    primaryColor: "brand",
    primaryShade: { light: 6, dark: 5 },
    colors: { brand, gray, dark },
    surfaces: {
      light: {
        page: "#ffffff",
        panel: "#ffffff",
        sunken: "oklch(0.97 0.004 255)",
      },
      dark: {
        page: "oklch(0.175 0.012 255)",
        panel: "oklch(0.21 0.013 255)",
        sunken: "oklch(0.145 0.011 255)",
      },
    },
    defaultRadius: "md",
    focusRing: "auto",
    cursorType: "pointer",
    respectReducedMotion: true,
    fontFamily: APP_FONT_FAMILY,
    fontFamilyMonospace: APP_MONO_FAMILY,
    headings: {
      fontFamily: APP_FONT_FAMILY,
      fontWeight: "600",
    },
    // Generated via mantine-theming generate-shadows.mjs --preset crisp.
    shadows: {
      xs: "0 1px 2px 0 rgba(0, 0, 0, 0.09), 0 0.3px 1.5px 0 rgba(0, 0, 0, 0.18)",
      sm: "0 1px 2px 0 rgba(0, 0, 0, 0.09), 0 0.6px 3px 0 rgba(0, 0, 0, 0.18)",
      md: "0 1px 2px 0 rgba(0, 0, 0, 0.09), 0 1.2px 6px 0 rgba(0, 0, 0, 0.18)",
      lg: "0 1px 2px 0 rgba(0, 0, 0, 0.09), 0 2.4px 12px 0 rgba(0, 0, 0, 0.18)",
      xl: "0 1px 3px 0 rgba(0, 0, 0, 0.09), 0 4px 20px 0 rgba(0, 0, 0, 0.18)",
    },
    components: {
      Card: Card.extend({
        defaultProps: { withBorder: true, radius: "md" },
        classNames: { root: classes.card },
      }),
      Paper: Paper.extend({
        defaultProps: { radius: "md" },
        classNames: { root: classes.paper },
      }),
      Button: Button.extend({
        defaultProps: { radius: "md" },
        classNames: { root: classes.button },
      }),
      ActionIcon: ActionIcon.extend({
        defaultProps: { radius: "md" },
        classNames: { root: classes.actionIcon },
      }),
      NavLink: NavLink.extend({
        defaultProps: { variant: "rail" },
        classNames: { root: classes.navLink },
      }),
      Badge: Badge.extend({
        defaultProps: { radius: "sm", tt: "none", fw: 500 },
        classNames: { root: classes.badge },
      }),
      Modal: Modal.extend({
        defaultProps: {
          centered: true,
          radius: "md",
          transitionProps: {
            transition: "pop",
            duration: 180,
            timingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
          },
          overlayProps: { backgroundOpacity: 0.45, blur: 3 },
        },
        classNames: { title: classes.modalTitle },
      }),
      Drawer: Drawer.extend({
        defaultProps: {
          overlayProps: { backgroundOpacity: 0.45, blur: 3 },
        },
        classNames: { title: classes.drawerTitle },
      }),
      Tooltip: Tooltip.extend({
        defaultProps: {
          withArrow: true,
          openDelay: 320,
          transitionProps: { transition: "fade-up", duration: 120 },
        },
        classNames: {
          tooltip: classes.tooltip,
          arrow: classes.tooltipArrow,
        },
      }),
      Menu: Menu.extend({
        defaultProps: {
          shadow: "md",
          transitionProps: { transition: "pop-top-right", duration: 140 },
        },
        classNames: { dropdown: classes.dropdown },
      }),
      Popover: Popover.extend({
        defaultProps: {
          shadow: "md",
          transitionProps: { transition: "pop", duration: 140 },
        },
        classNames: { dropdown: classes.dropdown },
      }),
      Select: Select.extend({
        defaultProps: {
          comboboxProps: {
            transitionProps: {
              transition: "pop",
              duration: 140,
              timingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
            },
            shadow: "md",
          },
        },
      }),
      SegmentedControl: SegmentedControl.extend({
        defaultProps: { radius: "md" },
      }),
      Tabs: Tabs.extend({
        defaultProps: { radius: "md" },
      }),
      Stepper: Stepper.extend({
        defaultProps: { size: "sm" },
      }),
      Code: Code.extend({
        defaultProps: { fw: 500 },
      }),
      Kbd: Kbd.extend({
        defaultProps: { fw: 500 },
      }),
      Notification: Notification.extend({
        defaultProps: { radius: "md", withBorder: true },
      }),
      Loader: Loader.extend({
        defaultProps: { type: "oval" },
      }),
    },
  });
}

const DEFAULT_THEME: MantineThemeOverride = buildAppTheme(
  DEFAULT_BRAND_PALETTE,
);

export function createAppTheme(
  accentHex?: string | null,
): MantineThemeOverride {
  const normalized = accentHex?.trim().toLowerCase();
  if (
    !normalized ||
    !HEX_COLOR_RE.test(normalized) ||
    normalized === DEFAULT_ACCENT_HEX
  ) {
    return DEFAULT_THEME;
  }
  return buildAppTheme(buildBrandPalette(normalized));
}

export const theme = DEFAULT_THEME;

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {
    "--motion-fast": "120ms",
    "--motion-base": "180ms",
    "--motion-slow": "240ms",
    "--motion-ease-out": "cubic-bezier(0.22, 1, 0.36, 1)",
  },
  light: {
    "--mantine-color-body": "#ffffff",
    "--mantine-color-default": "#ffffff",
    "--mantine-color-border": "oklch(0.91 0.007 255)",
    "--mantine-color-surface-page": "#ffffff",
    "--mantine-color-surface-panel": "#ffffff",
    "--mantine-color-surface-input": "#ffffff",
  },
  dark: {
    "--mantine-color-body": "oklch(0.175 0.012 255)",
    "--mantine-color-default": "oklch(0.22 0.013 255)",
    "--mantine-color-border": "oklch(0.30 0.013 255)",
    "--mantine-color-surface-page": "oklch(0.175 0.012 255)",
    "--mantine-color-surface-panel": "oklch(0.21 0.013 255)",
    "--mantine-color-surface-input": "oklch(0.19 0.012 255)",
  },
});
