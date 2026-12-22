import { generateColors } from "@mantine/colors-generator";
import * as M from "@mantine/core";

const FONT_FAMILY =
  '"MiSans","MiSans VF",-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
const MONO_FONT_FAMILY =
  '"JetBrains Mono","MiSans","MiSans VF","Fira Code",ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace';
const EASE_OUT_EXPO = "cubic-bezier(0.22, 1, 0.36, 1)";
const OVERLAY_PROPS = { backgroundOpacity: 0.45, blur: 3 };
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const DARK_PAGE_SURFACE = "oklch(0.175 0.012 255)";
const DARK_PANEL_SURFACE = "oklch(0.21 0.013 255)";
const LIGHT_SURFACE = "#ffffff";
const RADIUS_MD = { radius: "md" };
const POP_TRANSITION = { transition: "pop", duration: 140 };

const buildShadow = (blurSm: number, offsetY: number, blurLg: number) =>
  `0 1px ${blurSm}px 0 rgba(0,0,0,0.09), 0 ${offsetY}px ${blurLg}px 0 rgba(0,0,0,0.18)`;

function extendComponent(
  component: { extend: (config: Record<string, unknown>) => unknown },
  defaultProps: Record<string, unknown>,
  classNames?: Record<string, string>,
) {
  return component.extend(
    classNames ? { defaultProps, classNames } : { defaultProps },
  );
}

export const DEFAULT_ACCENT_HEX = "#147c94";
export const DEFAULT_BRAND_PALETTE: M.MantineColorsTuple = generateColors(
  DEFAULT_ACCENT_HEX,
  { baseShade: 6 },
);

const grayPalette = [
  [0.98, 0.003],
  [0.96, 0.004],
  [0.93, 0.006],
  [0.89, 0.008],
  [0.84, 0.01],
  [0.74, 0.012],
  [0.61, 0.012],
  [0.47, 0.012],
  [0.38, 0.011],
  [0.3, 0.01],
].map(
  ([lightness, chroma]) => `oklch(${lightness} ${chroma} 255)`,
) as unknown as M.MantineColorsTuple;

const darkPalette = [
  0.83, 0.74, 0.65, 0.5, 0.4, 0.32, 0.28, 0.24, 0.2, 0.17,
].map(
  (lightness) => `oklch(${lightness} 0.012 255)`,
) as unknown as M.MantineColorsTuple;

export function buildBrandPalette(hex?: string | null): M.MantineColorsTuple {
  const trimmed = hex?.trim();
  if (!trimmed || !HEX_COLOR_RE.test(trimmed)) return DEFAULT_BRAND_PALETTE;
  try {
    return generateColors(trimmed, { baseShade: 6 });
  } catch {
    return DEFAULT_BRAND_PALETTE;
  }
}

function buildTheme(brand: M.MantineColorsTuple): M.MantineThemeOverride {
  return M.createTheme({
    primaryColor: "brand",
    primaryShade: { light: 6, dark: 5 },
    colors: { brand, gray: grayPalette, dark: darkPalette },
    surfaces: {
      light: {
        page: LIGHT_SURFACE,
        panel: LIGHT_SURFACE,
        sunken: "oklch(0.97 0.004 255)",
      },
      dark: {
        page: DARK_PAGE_SURFACE,
        panel: DARK_PANEL_SURFACE,
        sunken: "oklch(0.145 0.011 255)",
      },
    },
    defaultRadius: "md",
    focusRing: "auto",
    cursorType: "pointer",
    respectReducedMotion: true,
    fontFamily: FONT_FAMILY,
    fontFamilyMonospace: MONO_FONT_FAMILY,
    headings: { fontFamily: FONT_FAMILY, fontWeight: "600" },
    shadows: {
      xs: buildShadow(2, 0.3, 1.5),
      sm: buildShadow(2, 0.6, 3),
      md: buildShadow(2, 1.2, 6),
      lg: buildShadow(2, 2.4, 12),
      xl: buildShadow(3, 4, 20),
    },
    components: {
      Card: extendComponent(
        M.Card,
        { withBorder: true, ...RADIUS_MD },
        { root: "t-card" },
      ),
      Paper: extendComponent(M.Paper, RADIUS_MD, { root: "t-paper" }),
      Button: extendComponent(M.Button, RADIUS_MD, { root: "t-btn" }),
      ActionIcon: extendComponent(M.ActionIcon, RADIUS_MD, { root: "t-ai" }),
      NavLink: extendComponent(
        M.NavLink,
        { variant: "rail" },
        { root: "t-nav" },
      ),
      Badge: extendComponent(
        M.Badge,
        { radius: "sm", tt: "none", fw: 500 },
        { root: "t-badge" },
      ),
      Modal: extendComponent(
        M.Modal,
        {
          centered: true,
          ...RADIUS_MD,
          transitionProps: {
            transition: "pop",
            duration: 180,
            timingFunction: EASE_OUT_EXPO,
          },
          overlayProps: OVERLAY_PROPS,
        },
        { title: "t-title" },
      ),
      Drawer: extendComponent(
        M.Drawer,
        { overlayProps: OVERLAY_PROPS },
        { title: "t-title" },
      ),
      Tooltip: extendComponent(
        M.Tooltip,
        {
          withArrow: true,
          openDelay: 320,
          transitionProps: { transition: "fade-up", duration: 120 },
        },
        { tooltip: "t-tip", arrow: "t-tipa" },
      ),
      Menu: extendComponent(
        M.Menu,
        {
          shadow: "md",
          transitionProps: { transition: "pop-top-right", duration: 140 },
        },
        { dropdown: "t-dd" },
      ),
      Popover: extendComponent(
        M.Popover,
        { shadow: "md", transitionProps: POP_TRANSITION },
        { dropdown: "t-dd" },
      ),
      Select: extendComponent(M.Select, {
        comboboxProps: {
          transitionProps: { ...POP_TRANSITION, timingFunction: EASE_OUT_EXPO },
          shadow: "md",
        },
      }),
      SegmentedControl: extendComponent(M.SegmentedControl, RADIUS_MD),
      Tabs: extendComponent(M.Tabs, RADIUS_MD),
      Stepper: extendComponent(M.Stepper, { size: "sm" }),
      Code: extendComponent(M.Code, { fw: 500 }),
      Kbd: extendComponent(M.Kbd, { fw: 500 }),
      Notification: extendComponent(M.Notification, {
        ...RADIUS_MD,
        withBorder: true,
      }),
      Loader: extendComponent(M.Loader, { type: "oval" }),
    } as M.MantineThemeOverride["components"],
  });
}

export const theme = buildTheme(DEFAULT_BRAND_PALETTE);

export function createAppTheme(hex?: string | null): M.MantineThemeOverride {
  const normalized = hex?.trim().toLowerCase();
  return !normalized ||
    !HEX_COLOR_RE.test(normalized) ||
    normalized === DEFAULT_ACCENT_HEX
    ? theme
    : buildTheme(buildBrandPalette(normalized));
}

export const cssVariablesResolver: M.CSSVariablesResolver = () => ({
  variables: {
    "--motion-fast": "120ms",
    "--motion-base": "180ms",
    "--motion-slow": "240ms",
    "--motion-ease-out": EASE_OUT_EXPO,
  },
  light: {
    "--mantine-color-body": LIGHT_SURFACE,
    "--mantine-color-default": LIGHT_SURFACE,
    "--mantine-color-border": "oklch(0.91 0.007 255)",
    "--mantine-color-surface-page": LIGHT_SURFACE,
    "--mantine-color-surface-panel": LIGHT_SURFACE,
    "--mantine-color-surface-input": LIGHT_SURFACE,
  },
  dark: {
    "--mantine-color-body": DARK_PAGE_SURFACE,
    "--mantine-color-default": "oklch(0.22 0.013 255)",
    "--mantine-color-border": "oklch(0.30 0.013 255)",
    "--mantine-color-surface-page": DARK_PAGE_SURFACE,
    "--mantine-color-surface-panel": DARK_PANEL_SURFACE,
    "--mantine-color-surface-input": "oklch(0.19 0.012 255)",
  },
});
