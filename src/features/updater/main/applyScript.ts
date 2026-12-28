import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import type { AppUpdateFallbackReason } from "@shared/types/index.ts";

export interface UpdateRuntimeEnv {
  isPackaged: boolean;
  platform: NodeJS.Platform;
  appPath: string;
  execPath: string;
  pid: number;
  appImagePath: string | null;
  electronVersion: string;
  appVersion: string;
}

export interface IncrementalCapability {
  canApply: boolean;
  reason: AppUpdateFallbackReason | null;
}

async function isDirWritable(dir: string): Promise<boolean> {
  const probe = path.join(
    dir,
    `.freesteam-write-probe-${process.pid}-${Date.now()}.tmp`,
  );
  try {
    await fs.writeFile(probe, "1", { flag: "wx" });
    await fs.unlink(probe);
    return true;
  } catch {
    await fs.unlink(probe).catch(() => {});
    return false;
  }
}

export async function detectIncrementalCapability(
  env: Pick<
    UpdateRuntimeEnv,
    "isPackaged" | "platform" | "appPath" | "appImagePath"
  >,
): Promise<IncrementalCapability> {
  if (!env.isPackaged) {
    return { canApply: false, reason: "dev_mode" };
  }
  if (env.platform === "linux" && env.appImagePath) {
    return { canApply: false, reason: "appimage_readonly" };
  }
  if (!env.appPath.toLowerCase().endsWith(".asar")) {
    return { canApply: false, reason: "readonly_install" };
  }
  const resourcesDir = path.dirname(env.appPath);
  const writable = await isDirWritable(resourcesDir);
  if (!writable) {
    return { canApply: false, reason: "readonly_install" };
  }
  return { canApply: true, reason: null };
}

function escapeCmdValue(value: string): string {
  return value.replaceAll("%", "%%").replaceAll('"', "");
}

function escapePosixSingleQuoted(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

export function buildWindowsApplyScript(params: {
  pid: number;
  targetAsar: string;
  stagedAsar: string;
  execPath: string;
}): string {
  const target = escapeCmdValue(params.targetAsar);
  const backup = `${target}.bak`;
  const staged = escapeCmdValue(params.stagedAsar);
  const execPath = escapeCmdValue(params.execPath);
  return [
    "@echo off",
    "setlocal",
    `set "TARGET=${target}"`,
    `set "BACKUP=${backup}"`,
    `set "STAGED=${staged}"`,
    `set "EXEC=${execPath}"`,
    "set /a TRIES=0",
    ":wait_loop",
    `tasklist /FI "PID eq ${params.pid}" 2>nul | find /I "${params.pid}" >nul`,
    "if errorlevel 1 goto do_swap",
    "set /a TRIES+=1",
    "if %TRIES% GEQ 40 goto do_swap",
    "ping -n 2 127.0.0.1 >nul",
    "goto wait_loop",
    ":do_swap",
    'if exist "%BACKUP%" del /F /Q "%BACKUP%" >nul 2>&1',
    'move /Y "%TARGET%" "%BACKUP%" >nul 2>&1',
    "if errorlevel 1 goto relaunch",
    'move /Y "%STAGED%" "%TARGET%" >nul 2>&1',
    "if errorlevel 1 (",
    '  move /Y "%BACKUP%" "%TARGET%" >nul 2>&1',
    "  goto relaunch",
    ")",
    'del /F /Q "%BACKUP%" >nul 2>&1',
    ":relaunch",
    'start "" "%EXEC%"',
    'del /F /Q "%~f0" >nul 2>&1',
    "",
  ].join("\r\n");
}

export function buildPosixApplyScript(params: {
  pid: number;
  targetAsar: string;
  stagedAsar: string;
  execPath: string;
  isDarwin: boolean;
}): string {
  const target = escapePosixSingleQuoted(params.targetAsar);
  const backup = escapePosixSingleQuoted(`${params.targetAsar}.bak`);
  const staged = escapePosixSingleQuoted(params.stagedAsar);
  const execPath = escapePosixSingleQuoted(params.execPath);
  const appBundle = params.isDarwin
    ? escapePosixSingleQuoted(
        path.dirname(path.dirname(path.dirname(params.targetAsar))),
      )
    : null;

  const lines = [
    "#!/bin/sh",
    `PID=${params.pid}`,
    `TARGET=${target}`,
    `BACKUP=${backup}`,
    `STAGED=${staged}`,
    `EXEC=${execPath}`,
    "TRIES=0",
    'while kill -0 "$PID" 2>/dev/null; do',
    "  TRIES=$((TRIES + 1))",
    '  [ "$TRIES" -ge 40 ] && break',
    "  sleep 0.5",
    "done",
    'rm -f "$BACKUP"',
    'if mv -f "$TARGET" "$BACKUP"; then',
    '  if mv -f "$STAGED" "$TARGET"; then',
    '    rm -f "$BACKUP"',
    ...(appBundle
      ? [
          `    APP_BUNDLE=${appBundle}`,
          '    codesign --force --deep --sign - "$APP_BUNDLE" >/dev/null 2>&1 || true',
        ]
      : []),
    "  else",
    '    mv -f "$BACKUP" "$TARGET" 2>/dev/null || true',
    "  fi",
    "fi",
    ...(appBundle
      ? [`open -n ${appBundle} >/dev/null 2>&1 &`]
      : ['"$EXEC" >/dev/null 2>&1 &']),
    'rm -f "$0"',
    "",
  ];
  return lines.join("\n");
}

export async function spawnApplyHelper(params: {
  env: Pick<UpdateRuntimeEnv, "platform" | "appPath" | "execPath" | "pid">;
  stagedAsarPath: string;
  cacheDir: string;
}): Promise<void> {
  await fs.mkdir(params.cacheDir, { recursive: true });
  if (params.env.platform === "win32") {
    const scriptPath = path.join(
      params.cacheDir,
      `apply-update-${Date.now()}.cmd`,
    );
    const content = buildWindowsApplyScript({
      pid: params.env.pid,
      targetAsar: params.env.appPath,
      stagedAsar: params.stagedAsarPath,
      execPath: params.env.execPath,
    });
    await fs.writeFile(scriptPath, content, "utf8");
    const child = spawn(
      process.env.ComSpec || "cmd.exe",
      ["/d", "/s", "/c", scriptPath],
      {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      },
    );
    child.unref();
    return;
  }

  const scriptPath = path.join(
    params.cacheDir,
    `apply-update-${Date.now()}.sh`,
  );
  const content = buildPosixApplyScript({
    pid: params.env.pid,
    targetAsar: params.env.appPath,
    stagedAsar: params.stagedAsarPath,
    execPath: params.env.execPath,
    isDarwin: params.env.platform === "darwin",
  });
  await fs.writeFile(scriptPath, content, { mode: 0o700 });
  const child = spawn("/bin/sh", [scriptPath], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}
