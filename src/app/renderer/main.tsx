import "./mantineStyles";
import "@mantine/notifications/styles.css";
import "./global.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppShellLayout } from "./AppShellLayout";
import { AppProviders } from "./providers";

const ua = navigator.userAgent;
document.documentElement.dataset.platform = ua.includes("Windows")
  ? "win32"
  : ua.includes("Linux")
    ? "linux"
    : "darwin";

const app = (
  <AppProviders>
    <AppShellLayout />
  </AppProviders>
);

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    import.meta.env.DEV ? <StrictMode>{app}</StrictMode> : app,
  );
}
