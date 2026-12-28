import fs from "node:fs/promises";
import path from "node:path";
import { FuseV1Options, FuseVersion, flipFuses } from "@electron/fuses";
import { pruneResourcesPakFile } from "./prunePak.mjs";

const KEEP_LOCALES = new Set(["en-US.pak", "zh-CN.pak"]);
const KEEP_MAC_LPROJ = new Set(["en.lproj", "zh_CN.lproj"]);

async function removeIfExists(targetPath) {
  try {
    await fs.rm(targetPath, { recursive: true, force: true });
  } catch {}
}

async function pruneDir(dirPath, shouldKeep) {
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return;
  }
  await Promise.all(
    entries
      .filter((entry) => !shouldKeep(entry.name))
      .map((entry) => removeIfExists(path.join(dirPath, entry.name))),
  );
}

function resolveBinaryPath(context) {
  const { appOutDir, electronPlatformName, packager } = context;
  const productFilename = packager.appInfo.productFilename;
  if (electronPlatformName === "darwin") {
    return path.join(appOutDir, `${productFilename}.app`);
  }
  if (electronPlatformName === "win32") {
    return path.join(appOutDir, `${productFilename}.exe`);
  }
  return path.join(appOutDir, packager.executableName);
}

export default async function afterPack(context) {
  const { appOutDir, electronPlatformName } = context;
  const binaryPath = resolveBinaryPath(context);

  await flipFuses(binaryPath, {
    version: FuseVersion.V1,
    resetAdHocDarwinSignature: electronPlatformName === "darwin",
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });

  if (electronPlatformName === "darwin") {
    const resourcesDir = path.join(binaryPath, "Contents", "Resources");
    await removeIfExists(path.join(resourcesDir, "LICENSES.chromium.html"));
    await pruneDir(
      resourcesDir,
      (name) => !name.endsWith(".lproj") || KEEP_MAC_LPROJ.has(name),
    );
    const macPak = path.join(
      binaryPath,
      "Contents",
      "Frameworks",
      "Electron Framework.framework",
      "Versions",
      "A",
      "Resources",
      "resources.pak",
    );
    await pruneResourcesPakFile(macPak);
    return;
  }

  await removeIfExists(path.join(appOutDir, "LICENSES.chromium.html"));
  await pruneDir(path.join(appOutDir, "locales"), (name) =>
    KEEP_LOCALES.has(name),
  );

  const pakResult = await pruneResourcesPakFile(
    path.join(appOutDir, "resources.pak"),
  );
  if (pakResult && pakResult.bytesSaved > 0) {
    console.log(
      `[afterPack] Pruned resources.pak: stripped ${pakResult.flacStripped} FLAC + ${pakResult.devtoolsStripped} DevTools entries (-${(pakResult.bytesSaved / 1024 / 1024).toFixed(2)} MiB)`,
    );
  }

  if (electronPlatformName === "linux") {
    // Do not remove libffmpeg.so: it is a DT_NEEDED ELF dependency of the Electron binary and removing it breaks startup.
    await Promise.all([
      removeIfExists(path.join(appOutDir, "libvulkan.so.1")),
      removeIfExists(path.join(appOutDir, "libvk_swiftshader.so")),
      removeIfExists(path.join(appOutDir, "vk_swiftshader_icd.json")),
      removeIfExists(path.join(appOutDir, "chrome_crashpad_handler")),
    ]);
  }

  if (electronPlatformName === "win32") {
    // Do not remove d3dcompiler_47.dll (required by ANGLE D3D11) or ffmpeg.dll (delay-imported by electron.exe).
    await Promise.all([
      removeIfExists(path.join(appOutDir, "dxcompiler.dll")),
      removeIfExists(path.join(appOutDir, "vk_swiftshader.dll")),
      removeIfExists(path.join(appOutDir, "vulkan-1.dll")),
      removeIfExists(path.join(appOutDir, "vk_swiftshader_icd.json")),
      removeIfExists(path.join(appOutDir, "electron_wer.dll")),
    ]);
  }
}
