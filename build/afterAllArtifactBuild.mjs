import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

function bcjFilterForArch(filePath) {
  const lower = path.basename(filePath).toLowerCase();
  if (
    lower.includes("amd64") ||
    lower.includes("x86_64") ||
    lower.includes("x64")
  ) {
    return "x86";
  }
  if (lower.includes("arm64") || lower.includes("aarch64")) {
    return "arm";
  }
  return process.arch === "x64"
    ? "x86"
    : process.arch === "arm64"
      ? "arm"
      : null;
}

function findSquashfsOffset(buf) {
  let off = buf.indexOf("hsqs", 0, "ascii");
  while (off !== -1) {
    if (
      off + 32 <= buf.byteLength &&
      buf.readUInt16LE(off + 28) === 4 &&
      buf.readUInt16LE(off + 30) === 0
    ) {
      return off;
    }
    off = buf.indexOf("hsqs", off + 4, "ascii");
  }
  return -1;
}

async function resolveMksquashfs() {
  try {
    await execFileAsync("mksquashfs", ["-version"]);
    return "mksquashfs";
  } catch {
    // Fall back to electron-builder's cached AppImage tooling
  }
  const cacheRoot = path.join(
    process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"),
    "electron-builder",
  );
  const archDir =
    process.arch === "arm64"
      ? "linux-arm64"
      : process.arch === "ia32"
        ? "linux-ia32"
        : "linux-x64";
  try {
    const entries = await fs.readdir(cacheRoot);
    for (const dir of entries.filter((name) => name.startsWith("appimage-"))) {
      const subdirs = await fs
        .readdir(path.join(cacheRoot, dir))
        .catch(() => []);
      for (const sub of subdirs) {
        const candidate = path.join(cacheRoot, dir, sub, archDir, "mksquashfs");
        try {
          await fs.access(candidate);
          return candidate;
        } catch {
          // Try next cached candidate
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function recompressDebWithBcjXz(debPath) {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "fs-deb-repack-"));
  try {
    const origStat = await fs.stat(debPath);
    await execFileAsync("ar", ["x", debPath], { cwd: workDir });

    const files = await fs.readdir(workDir);
    const dataArchive = files.find((f) => f.startsWith("data.tar."));
    const controlArchive = files.find((f) => f.startsWith("control.tar."));
    if (!dataArchive || !controlArchive) return;

    const dataPath = path.join(workDir, dataArchive);
    const rawTarPath = path.join(workDir, "data.tar");
    if (dataArchive.endsWith(".xz")) {
      await execFileAsync("xz", ["-dk", dataPath], { cwd: workDir });
    } else if (dataArchive.endsWith(".gz")) {
      await execFileAsync("gzip", ["-dk", dataPath], { cwd: workDir });
    } else {
      return;
    }

    const bcj = bcjFilterForArch(debPath);
    const xzBcjFlag =
      bcj === "x86" ? "--x86" : bcj === "arm" ? "--arm64" : null;
    const xzArgs = [
      "-T0",
      ...(xzBcjFlag ? [xzBcjFlag] : []),
      "--lzma2=preset=9e,dict=64MiB",
      "-f",
      rawTarPath,
    ];
    await execFileAsync("xz", xzArgs, { cwd: workDir });

    const repackedDeb = path.join(workDir, "repacked.deb");
    await execFileAsync(
      "ar",
      ["rcs", repackedDeb, "debian-binary", controlArchive, "data.tar.xz"],
      { cwd: workDir },
    );

    // Validate the repacked .deb before replacing the original artifact
    await execFileAsync("dpkg-deb", ["--info", repackedDeb], { cwd: workDir });

    const nextStat = await fs.stat(repackedDeb);
    if (nextStat.size > 0 && nextStat.size < origStat.size) {
      await fs.copyFile(repackedDeb, debPath);
      const savedMb = ((origStat.size - nextStat.size) / 1024 / 1024).toFixed(
        2,
      );
      console.log(
        `[afterAllArtifactBuild] Recompressed ${path.basename(debPath)}: ${(origStat.size / 1024 / 1024).toFixed(2)} MiB -> ${(nextStat.size / 1024 / 1024).toFixed(2)} MiB (-${savedMb} MiB)`,
      );
    }
  } catch (error) {
    console.warn(
      `[afterAllArtifactBuild] Skipping .deb recompression for ${path.basename(debPath)}:`,
      error instanceof Error ? error.message : String(error),
    );
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

export async function recompressAppImageWithBcjXz(appImagePath) {
  const mksquashfs = await resolveMksquashfs();
  if (!mksquashfs) return;

  const workDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "fs-appimage-repack-"),
  );
  try {
    const origBuf = await fs.readFile(appImagePath);
    const sqOffset = findSquashfsOffset(origBuf);
    if (sqOffset <= 0) return;

    await execFileAsync(appImagePath, ["--appimage-extract"], { cwd: workDir });

    const sqOut = path.join(workDir, "repacked.squashfs");
    const bcj = bcjFilterForArch(appImagePath);
    const sqArgs = [
      path.join(workDir, "squashfs-root"),
      sqOut,
      "-comp",
      "xz",
      ...(bcj ? ["-Xbcj", bcj] : []),
      "-Xdict-size",
      "100%",
      "-b",
      "1M",
      "-noappend",
      "-all-root",
    ];
    await execFileAsync(mksquashfs, sqArgs, { cwd: workDir });

    const nextSq = await fs.readFile(sqOut);
    const repackedPath = path.join(workDir, "repacked.AppImage");
    await fs.writeFile(
      repackedPath,
      Buffer.concat([origBuf.subarray(0, sqOffset), nextSq]),
      { mode: 0o755 },
    );

    // Verify self-extraction succeeds before replacing the original AppImage
    const verifyDir = path.join(workDir, "verify");
    await fs.mkdir(verifyDir, { recursive: true });
    await execFileAsync(repackedPath, ["--appimage-extract", "AppRun"], {
      cwd: verifyDir,
    });
    await fs.access(path.join(verifyDir, "squashfs-root", "AppRun"));

    const nextSize = sqOffset + nextSq.byteLength;
    if (nextSize > 0 && nextSize < origBuf.byteLength) {
      await fs.copyFile(repackedPath, appImagePath);
      await fs.chmod(appImagePath, 0o755);
      const savedMb = ((origBuf.byteLength - nextSize) / 1024 / 1024).toFixed(
        2,
      );
      console.log(
        `[afterAllArtifactBuild] Recompressed ${path.basename(appImagePath)}: ${(origBuf.byteLength / 1024 / 1024).toFixed(2)} MiB -> ${(nextSize / 1024 / 1024).toFixed(2)} MiB (-${savedMb} MiB)`,
      );
    }
  } catch (error) {
    console.warn(
      `[afterAllArtifactBuild] Skipping AppImage recompression for ${path.basename(appImagePath)}:`,
      error instanceof Error ? error.message : String(error),
    );
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

export default async function afterAllArtifactBuild(buildResult) {
  const artifacts = buildResult?.artifactPaths ?? [];
  for (const artifactPath of artifacts) {
    if (artifactPath.endsWith(".deb") && !artifactPath.includes("-lite")) {
      await recompressDebWithBcjXz(artifactPath);
    } else if (artifactPath.endsWith(".AppImage")) {
      await recompressAppImageWithBcjXz(artifactPath);
    }
  }
  return [];
}
