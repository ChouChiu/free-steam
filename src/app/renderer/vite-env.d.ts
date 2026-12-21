/// <reference types="vite/client" />
import type { DesktopApi } from "@shared/ipc/contract.ts";

declare global {
  const __APP_VERSION__: string;

  interface Window {
    api: DesktopApi;
  }
}
