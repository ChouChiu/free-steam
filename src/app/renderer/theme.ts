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
const OVERLAY_PROPS = { backgroundOpacity: 0.48 };
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const DARK_PAGE_SURFACE = "oklch(0.168 0.01 245)";
const DARK_PANEL_SURFACE = "oklch(0.204 0.011 245)";
const DARK_SUNKEN_SURFACE = "oklch(0.146 0.009 245)";
const LIGHT_SURFACE = "#ffffff";
const RADIUS_CONTROL = { radius: "sm" };
const RADIUS_SURFACE = { radius: "md" };
const RADIUS_OVERLAY = { radius: "lg" };
const CRISP_POP: M.MantineTransition = {
  in: { opacity: 1, transform: "none" },
  out: { opacity: 0, transform: "scale(0.97) translateY(4px)" },
  common: { transformOrigin: "center center" },
  transitionProperty: "transform, opacity",
};
const POP_TRANSITION = {
  transition: CRISP_POP,
  duration: 150,
  timingFunction: EASE_OUT_EXPO,
};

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
  "oklch(0.985 0.002 245)",
  "oklch(0.962 0.003 245)",
  "oklch(0.932 0.005 245)",
  "oklch(0.892 0.007 245)",
  "oklch(0.835 0.008 245)",
  "oklch(0.73 0.01 245)",
  "oklch(0.6 0.011 245)",
  "oklch(0.46 0.011 245)",
  "oklch(0.36 0.01 245)",
  "oklch(0.26 0.009 245)",
];

const darkPalette: M.MantineColorsTuple = [
  "oklch(0.88 0.009 245)",
  "oklch(0.76 0.01 245)",
  "oklch(0.66 0.01 245)",
  "oklch(0.5 0.011 245)",
  "oklch(0.4 0.011 245)",
  "oklch(0.32 0.011 245)",
  "oklch(0.27 0.011 245)",
  "oklch(0.235 0.011 245)",
  "oklch(0.198 0.011 245)",
  "oklch(0.168 0.01 245)",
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
        sunken: "oklch(0.972 0.003 245)",
      },
      dark: {
        page: DARK_PAGE_SURFACE,
        panel: DARK_PANEL_SURFACE,
        sunken: DARK_SUNKEN_SURFACE,
      },
    },
    spacing: {
      xs: "0.5rem",
      sm: "0.75rem",
      md: "1rem",
      lg: "1.5rem",
      xl: "2rem",
    },
    radius: {
      xs: "4px",
      sm: "6px",
      md: "10px",
      lg: "12px",
      xl: "16px",
    },
    defaultRadius: "sm",
    focusRing: "auto",
    cursorType: "pointer",
    respectReducedMotion: true,
    fontFamily: FONT_FAMILY,
    fontFamilyMonospace: MONO_FONT_FAMILY,
    headings: {
      fontFamily: FONT_FAMILY,
      fontWeight: "600",
      sizes: {
        h3: { fontSize: "1.125rem", lineHeight: "1.35", fontWeight: "700" },
        h4: { fontSize: "1rem", lineHeight: "1.4", fontWeight: "600" },
      },
    },
    shadows: {
      xs: "0 1px 2px rgba(15, 23, 42, 0.04)",
      sm: "0 1px 2px rgba(15, 23, 42, 0.04), 0 2px 6px rgba(15, 23, 42, 0.05)",
      md: "0 2px 4px rgba(15, 23, 42, 0.04), 0 6px 16px rgba(15, 23, 42, 0.07)",
      lg: "0 4px 8px rgba(15, 23, 42, 0.05), 0 12px 28px rgba(15, 23, 42, 0.09)",
      xl: "0 8px 16px rgba(15, 23, 42, 0.06), 0 20px 40px rgba(15, 23, 42, 0.11)",
    },
    components: {
      Card: extendComponent(
        M.Card,
        { withBorder: true, ...RADIUS_SURFACE },
        { root: classes.card },
      ),
      Paper: extendComponent(M.Paper, RADIUS_SURFACE, { root: classes.paper }),
      Alert: extendComponent(M.Alert, RADIUS_CONTROL),
      Button: extendComponent(M.Button, RADIUS_CONTROL, {
        root: classes.button,
      }),
      ActionIcon: extendComponent(M.ActionIcon, RADIUS_CONTROL, {
        root: classes.actionIcon,
      }),
      TextInput: extendComponent(M.TextInput, RADIUS_CONTROL),
      PasswordInput: extendComponent(M.PasswordInput, RADIUS_CONTROL),
      Textarea: extendComponent(M.Textarea, RADIUS_CONTROL),
      NavLink: extendComponent(
        M.NavLink,
        { variant: "rail" },
        { root: classes.navLink },
      ),
      Badge: extendComponent(
        M.Badge,
        { radius: "xs", tt: "none", fw: 500 },
        { root: classes.badge },
      ),
      Modal: extendComponent(
        M.Modal,
        {
          centered: true,
          ...RADIUS_OVERLAY,
          padding: "lg",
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
          radius: "xs",
          openDelay: 280,
          transitionProps: { transition: "fade-up", duration: 120 },
        },
        { tooltip: classes.tooltip, arrow: classes.tooltipArrow },
      ),
      Menu: extendComponent(
        M.Menu,
        {
          radius: "md",
          shadow: "md",
          transitionProps: { transition: "pop-top-right", duration: 150 },
        },
        { dropdown: classes.dropdown, item: classes.menuItem },
      ),
      Popover: extendComponent(
        M.Popover,
        { radius: "md", shadow: "md", transitionProps: POP_TRANSITION },
        { dropdown: classes.dropdown },
      ),
      Select: extendComponent(M.Select, {
        ...RADIUS_CONTROL,
        comboboxProps: {
          transitionProps: POP_TRANSITION,
          shadow: "md",
        },
      }),
      SegmentedControl: extendComponent(M.SegmentedControl, RADIUS_CONTROL),
      Code: extendComponent(M.Code, { fw: 500, radius: "xs" }),
      Kbd: extendComponent(M.Kbd, { fw: 500 }),
      Notification: extendComponent(M.Notification, {
        ...RADIUS_OVERLAY,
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

const DARK_OUTLINE_COLORS = [
  "brand",
  "blue",
  "cyan",
  "teal",
  "green",
  "yellow",
  "orange",
  "red",
  "indigo",
  "violet",
  "grape",
] as const;

const DARK_OUTLINE_VARS = Object.fromEntries(
  DARK_OUTLINE_COLORS.map((name) => [
    `--mantine-color-${name}-outline`,
    `var(--mantine-color-${name}-4)`,
  ]),
);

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
    "--mantine-color-border": "oklch(0.875 0.007 245)",
    "--mantine-color-default-border": "oklch(0.855 0.008 245)",
    "--mantine-color-surface-page": LIGHT_SURFACE,
    "--mantine-color-surface-panel": LIGHT_SURFACE,
    "--mantine-color-surface-input": LIGHT_SURFACE,
    "--fs-text-secondary": "oklch(0.455 0.012 245)",
    "--fs-hairline": "oklch(0.925 0.005 245)",
    "--mantine-color-yellow-text": "oklch(0.49 0.135 72)",
    "--mantine-color-yellow-outline": "oklch(0.51 0.135 72)",
  },
  dark: {
    "--mantine-color-body": DARK_PAGE_SURFACE,
    "--mantine-color-default": "oklch(0.222 0.011 245)",
    "--mantine-color-border": "oklch(0.325 0.012 245)",
    "--mantine-color-default-border": "oklch(0.34 0.012 245)",
    "--mantine-color-surface-page": DARK_PAGE_SURFACE,
    "--mantine-color-surface-panel": DARK_PANEL_SURFACE,
    "--mantine-color-surface-input": "oklch(0.186 0.01 245)",
    "--fs-text-secondary": "oklch(0.715 0.011 245)",
    "--fs-hairline": "oklch(0.265 0.011 245)",
    ...DARK_OUTLINE_VARS,
    "--mantine-shadow-xs": "0 1px 2px rgba(0, 0, 0, 0.2)",
    "--mantine-shadow-sm":
      "0 1px 2px rgba(0, 0, 0, 0.22), 0 3px 8px rgba(0, 0, 0, 0.2)",
    "--mantine-shadow-md":
      "0 2px 6px rgba(0, 0, 0, 0.24), 0 8px 20px rgba(0, 0, 0, 0.26)",
    "--mantine-shadow-lg":
      "0 4px 10px rgba(0, 0, 0, 0.28), 0 14px 32px rgba(0, 0, 0, 0.32)",
    "--mantine-shadow-xl":
      "0 8px 18px rgba(0, 0, 0, 0.32), 0 22px 44px rgba(0, 0, 0, 0.36)",
  },
});
