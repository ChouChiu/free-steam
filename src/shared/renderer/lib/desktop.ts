import type {
  DesktopApi,
  OpenDialogOptions,
  SaveDialogOptions,
} from "@shared/ipc/contract.ts";

export function getDesktopApi(): DesktopApi {
  return window.api;
}

export function openDialog(
  options?: OpenDialogOptions,
): Promise<string | null> {
  return window.api.system.openDialog(options);
}

export function saveDialog(
  options?: SaveDialogOptions,
): Promise<string | null> {
  return window.api.system.saveDialog(options);
}

export function openExternalLink(
  url: string,
  event?: { preventDefault: () => void; stopPropagation?: () => void },
): void {
  event?.preventDefault();
  event?.stopPropagation?.();
  void window.api.system.openExternalUrl(url).catch(() => {
    window.open(url, "_blank", "noopener,noreferrer");
  });
}
