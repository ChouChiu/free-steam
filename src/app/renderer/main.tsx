import "./mantineStyles";
import "@mantine/notifications/styles.css";
import "./global.css";

import { AppShellLayout } from "@features/shell/renderer";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppProviders } from "./providers";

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
