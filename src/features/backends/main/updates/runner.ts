import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AppError, formatError } from "@shared/main/error.ts";
import type { AppConfig } from "@shared/types/index.ts";
import { truncateChars } from "./releaseChecker.ts";

const COMMAND_TIMEOUT_MS = 60_000;
const COMMAND_MAX_OUTPUT_BYTES = 256 * 1024;

export function runCommandAsync(
  command: string,
  args: string[],
  env?: NodeJS.ProcessEnv,
  timeoutMs = COMMAND_TIMEOUT_MS,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: env ?? process.env });
    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeoutMs);

    const appendCapped = (current: string, chunk: Buffer): string => {
      if (current.length >= COMMAND_MAX_OUTPUT_BYTES) return current;
      const next = current + chunk.toString("utf8");
      return next.length > COMMAND_MAX_OUTPUT_BYTES
        ? next.slice(0, COMMAND_MAX_OUTPUT_BYTES)
        : next;
    };

    child.stdout?.on("data", (chunk: Buffer) => {
      stdout = appendCapped(stdout, chunk);
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr = appendCapped(stderr, chunk);
    });
    child.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`Command timed out after ${timeoutMs}ms: ${command}`));
        return;
      }
      resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

export async function runInstallScript(
  bytes: Uint8Array,
  prefix: string,
  cfg: AppConfig,
): Promise<string> {
  const scriptPath = path.join(
    os.tmpdir(),
    `freesteam-${prefix}-${crypto.randomUUID()}.sh`,
  );
  await fsp.writeFile(scriptPath, bytes);
  const env: NodeJS.ProcessEnv = { ...process.env };
  const proxy = cfg.proxy_url?.trim();
  if (proxy) {
    env.HTTP_PROXY = proxy;
    env.HTTPS_PROXY = proxy;
    env.http_proxy = proxy;
    env.https_proxy = proxy;
  }
  try {
    const result = await runCommandAsync("bash", [scriptPath], env);
    const combined = [result.stdout, result.stderr].filter(Boolean).join("\n");
    if (result.code !== 0) {
      throw AppError.backend(
        `安装脚本退出码 ${result.code}: ${truncateChars(combined, 500)}`,
      );
    }
    return combined;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw AppError.backend(`执行安装脚本失败: ${formatError(err)}`);
  } finally {
    await fsp.unlink(scriptPath).catch(() => {});
  }
}
