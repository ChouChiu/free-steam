import * as M from "@mantine/core";
import { DEFAULT_ACCENT_HEX } from "@shared/renderer/themeTokens";
import classes from "./theme.module.css";

const SHADE_LIGHTNESS = [
  0.965, 0.915, 0.84, 0.75, 0.665, 0.59, 0.52, 0.45, 0.39, 0.33,
];
const SHADE_CHROMA_SCALE = [
  0.22, 0.42, 0.64, 0.82, 0.94, 1, 1, 0.94, 0.86, 0.78,
];

function srgbToLinear(channel: number): number {
  return channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

function hexToOklch(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = srgbToLinear(((n >> 16) & 0xff) / 255);
  const g = srgbToLinear(((n >> 8) & 0xff) / 255);
  const b = srgbToLinear((n & 0xff) / 255);

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bVal = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const C = Math.hypot(a, bVal);
  const H = C < 1e-4 ? 0 : ((Math.atan2(bVal, a) * 180) / Math.PI + 360) % 360;
  return [L, C, H];
}

function generateOklchPalette(hex: string): M.MantineColorsTuple {
  const [baseL, baseC, baseH] = hexToOklch(hex);
  const anchorL = Math.max(0.36, Math.min(0.68, baseL));
  const hueStr = baseH.toFixed(1);
  const shadeAt = (i: number): string => {
    let L: number;
    if (i === 6) {
      L = anchorL;
    } else if (i < 6) {
      const t = i / 6;
      L = SHADE_LIGHTNESS[0] + (anchorL - SHADE_LIGHTNESS[0]) * t;
    } else {
      const t = (i - 6) / 3;
      const darkFloor = Math.max(0.22, anchorL * 0.56);
      L = anchorL + (darkFloor - anchorL) * t;
    }
    const C = Math.min(0.32, baseC * SHADE_CHROMA_SCALE[i]);
    return `oklch(${L.toFixed(3)} ${C.toFixed(3)} ${hueStr})`;
  };

  return [
    shadeAt(0),
    shadeAt(1),
    shadeAt(2),
    shadeAt(3),
    shadeAt(4),
    shadeAt(5),
    shadeAt(6),
    shadeAt(7),
    shadeAt(8),
    shadeAt(9),
  ];
}

const FONT_FAMILY =
  '"MiSans","MiSans VF",-apple-system,BlinkMacSystemFont,"Segoe UI Variable","Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei UI","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
const MONO_FONT_FAMILY =
  '"JetBrains Mono","MiSans","MiSans VF","Fira Code","Cascadia Mono",ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace';
const EASE_OUT_EXPO = "cubic-bezier(0.22, 1, 0.36, 1)";
const SPRING_SNAPPY =
  "linear(0, 0.402 7.4%, 0.711 15.3%, 0.929 23.7%, 1.008 28.2%, 1.067 33%, 1.099 36.9%, 1.12 41%, 1.13 45.4%, 1.13 50.1%, 1.111 58.5%, 1.019 83.2%, 1.004 91.3%, 1)";
const SPRING_GENTLE =
  "linear(0, 0.234 7.7%, 0.562 17.5%, 0.806 27.6%, 0.954 37.9%, 1.028 48.2%, 1.045 58.1%, 1.024 72.8%, 1.004 88.2%, 1)";
const OVERLAY_PROPS = { backgroundOpacity: 0.52 };
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const DARK_PAGE_SURFACE = "oklch(0.172 0.012 255)";
const DARK_PANEL_SURFACE = "oklch(0.208 0.013 255)";
const LIGHT_SURFACE = "#ffffff";
const RADIUS_MD = { radius: "md" };
const CRISP_POP: M.MantineTransition = {
  in: { opacity: 1, transform: "none" },
  out: { opacity: 0, transform: "scale(0.96) translateY(6px)" },
  common: { transformOrigin: "center center" },
  transitionProperty: "transform, opacity",
};
const POP_TRANSITION = {
  transition: CRISP_POP,
  duration: 160,
  timingFunction: EASE_OUT_EXPO,
};

const buildShadow = (blurSm: number, offsetY: number, blurLg: number) =>
  `0 1px ${blurSm}px 0 rgba(0,0,0,0.08), 0 ${offsetY}px ${blurLg}px 0 rgba(0,0,0,0.16)`;

function extendComponent(
  component: { extend: (config: Record<string, unknown>) => unknown },
  defaultProps: Record<string, unknown>,
  classNames?: Record<string, string>,
) {
  return component.extend(
    classNames ? { defaultProps, classNames } : { defaultProps },
  );
}

export { DEFAULT_ACCENT_HEX };
export const DEFAULT_BRAND_PALETTE: M.MantineColorsTuple =
  generateOklchPalette(DEFAULT_ACCENT_HEX);

const grayPalette: M.MantineColorsTuple = [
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

const darkPalette: M.MantineColorsTuple = [
  "oklch(0.84 0.012 255)",
  "oklch(0.75 0.012 255)",
  "oklch(0.65 0.012 255)",
  "oklch(0.5 0.012 255)",
  "oklch(0.4 0.012 255)",
  "oklch(0.32 0.012 255)",
  "oklch(0.28 0.012 255)",
  "oklch(0.24 0.012 255)",
  "oklch(0.2 0.012 255)",
  "oklch(0.17 0.012 255)",
];

export function buildBrandPalette(hex?: string | null): M.MantineColorsTuple {
  const trimmed = hex?.trim();
  if (!trimmed || !HEX_COLOR_RE.test(trimmed)) return DEFAULT_BRAND_PALETTE;
  return generateOklchPalette(trimmed);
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
        { root: classes.card },
      ),
      Paper: extendComponent(M.Paper, RADIUS_MD, { root: classes.paper }),
      Button: extendComponent(M.Button, RADIUS_MD, { root: classes.button }),
      ActionIcon: extendComponent(M.ActionIcon, RADIUS_MD, {
        root: classes.actionIcon,
      }),
      NavLink: extendComponent(
        M.NavLink,
        { variant: "rail" },
        { root: classes.navLink },
      ),
      Badge: extendComponent(
        M.Badge,
        { radius: "sm", tt: "none", fw: 500 },
        { root: classes.badge },
      ),
      Modal: extendComponent(
        M.Modal,
        {
          centered: true,
          ...RADIUS_MD,
          transitionProps: {
            transition: CRISP_POP,
            duration: 180,
            timingFunction: EASE_OUT_EXPO,
          },
          overlayProps: OVERLAY_PROPS,
        },
        {
          title: classes.title,
          header: classes.modalHeader,
          body: classes.modalBody,
        },
      ),
      Drawer: extendComponent(
        M.Drawer,
        { overlayProps: OVERLAY_PROPS },
        { title: classes.title, header: classes.modalHeader },
      ),
      Tooltip: extendComponent(
        M.Tooltip,
        {
          withArrow: true,
          openDelay: 280,
          transitionProps: { transition: "fade-up", duration: 120 },
        },
        { tooltip: classes.tooltip, arrow: classes.tooltipArrow },
      ),
      Menu: extendComponent(
        M.Menu,
        {
          shadow: "md",
          transitionProps: { transition: "pop-top-right", duration: 150 },
        },
        { dropdown: classes.dropdown },
      ),
      Popover: extendComponent(
        M.Popover,
        { shadow: "md", transitionProps: POP_TRANSITION },
        { dropdown: classes.dropdown },
      ),
      Select: extendComponent(M.Select, {
        comboboxProps: {
          transitionProps: POP_TRANSITION,
          shadow: "md",
        },
      }),
      SegmentedControl: extendComponent(M.SegmentedControl, RADIUS_MD),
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
    "--motion-base": "200ms",
    "--motion-slow": "280ms",
    "--motion-ease-out": EASE_OUT_EXPO,
    "--motion-spring-snappy": SPRING_SNAPPY,
    "--motion-spring-gentle": SPRING_GENTLE,
  },
  light: {
    "--mantine-color-body": LIGHT_SURFACE,
    "--mantine-color-default": LIGHT_SURFACE,
    "--mantine-color-border": "oklch(0.85 0.009 255)",
    "--mantine-color-default-border": "oklch(0.85 0.009 255)",
    "--mantine-color-surface-page": LIGHT_SURFACE,
    "--mantine-color-surface-panel": LIGHT_SURFACE,
    "--mantine-color-surface-input": LIGHT_SURFACE,
  },
  dark: {
    "--mantine-color-body": DARK_PAGE_SURFACE,
    "--mantine-color-default": "oklch(0.22 0.013 255)",
    "--mantine-color-border": "oklch(0.37 0.014 255)",
    "--mantine-color-default-border": "oklch(0.37 0.014 255)",
    "--mantine-color-surface-page": DARK_PAGE_SURFACE,
    "--mantine-color-surface-panel": DARK_PANEL_SURFACE,
    "--mantine-color-surface-input": "oklch(0.19 0.012 255)",
  },
});
