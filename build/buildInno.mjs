import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dump, JSON_SCHEMA } from "js-yaml";
import { digestArtifact, recordArtifact } from "./artifactInfo.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const ISS_REL_PATH = path.join("build", "windows", "inno", "setup.iss");

async function exists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

function hasCommand(cmd) {
  try {
    execFileSync(process.platform === "win32" ? "where" : "which", [cmd], {
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

async function resolveInnoRunner() {
  if (process.env.ISCC_PATH) {
    return { kind: "native", cmd: process.env.ISCC_PATH };
  }
  if (process.platform === "win32") {
    if (hasCommand("iscc")) return { kind: "native", cmd: "iscc" };
    const candidates = [
      path.join(
        process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
        "Inno Setup 7",
        "ISCC.exe",
      ),
      path.join(
        process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
        "Inno Setup 6",
        "ISCC.exe",
      ),
      path.join(
        process.env.ProgramFiles || "C:\\Program Files",
        "Inno Setup 7",
        "ISCC.exe",
      ),
      path.join(
        process.env.ProgramFiles || "C:\\Program Files",
        "Inno Setup 6",
        "ISCC.exe",
      ),
      path.join(
        process.env.LOCALAPPDATA || "",
        "Programs",
        "Inno Setup 7",
        "ISCC.exe",
      ),
      path.join(
        process.env.LOCALAPPDATA || "",
        "Programs",
        "Inno Setup 6",
        "ISCC.exe",
      ),
    ];
    for (const candidate of candidates) {
      if (candidate && (await exists(candidate))) {
        return { kind: "native", cmd: candidate };
      }
    }
    throw new Error(
      "Inno Setup 6 (ISCC.exe) not found. Install Inno Setup 6 or set ISCC_PATH.",
    );
  }
  if (hasCommand("iscc")) return { kind: "native", cmd: "iscc" };
  if (hasCommand("wine")) {
    for (const dir of ["Inno Setup 7", "Inno Setup 6"]) {
      const wineIscc = path.join(
        os.homedir(),
        ".wine",
        "drive_c",
        "Program Files (x86)",
        dir,
        "ISCC.exe",
      );
      if (await exists(wineIscc)) {
        return { kind: "wine", cmd: wineIscc };
      }
    }
  }
  if (hasCommand("docker")) {
    return { kind: "docker", image: "amake/innosetup" };
  }
  throw new Error(
    "Inno Setup compiler not found. Set ISCC_PATH, install Inno Setup under Wine, or enable Docker.",
  );
}

function toWinPath(p) {
  return p.split(path.sep).join("\\");
}

function runInnoCompiler(runner, { version, sourceDir, outDir, baseName }) {
  const relFromIss = (target) =>
    toWinPath(
      path.relative(path.dirname(path.join(ROOT, ISS_REL_PATH)), target),
    );
  const args = [
    `/DMyAppVersion=${version}`,
    `/DSourceDir=${relFromIss(sourceDir)}`,
    `/DOutputDir=${relFromIss(outDir)}`,
    `/DOutputBaseFilename=${baseName}`,
    toWinPath(ISS_REL_PATH),
  ];

  if (runner.kind === "native") {
    execFileSync(runner.cmd, args, { cwd: ROOT, stdio: "inherit" });
    return;
  }
  if (runner.kind === "wine") {
    execFileSync("wine", [runner.cmd, ...args], {
      cwd: ROOT,
      stdio: "inherit",
    });
    return;
  }
  execFileSync(
    "docker",
    [
      "run",
      "--rm",
      "-i",
      "-v",
      `${ROOT}:/work`,
      "-w",
      "/work",
      runner.image,
      ...args,
    ],
    { cwd: ROOT, stdio: "inherit" },
  );
}

export default async function buildInno(buildResult) {
  const outDir = path.resolve(buildResult.outDir);
  const winUnpacked = path.join(outDir, "win-unpacked");
  if (!(await exists(winUnpacked))) {
    return [];
  }

  const pkg = JSON.parse(
    await fs.readFile(path.join(ROOT, "package.json"), "utf8"),
  );
  const version = pkg.version;
  const baseName = `Free-Steam-Setup-${version}`;
  const setupFile = path.join(outDir, `${baseName}.exe`);

  const runner = await resolveInnoRunner();
  console.log(`[inno] Building ${baseName}.exe via ${runner.kind}...`);
  runInnoCompiler(runner, {
    version,
    sourceDir: winUnpacked,
    outDir,
    baseName,
  });

  const digest = await digestArtifact(setupFile);
  await recordArtifact({
    file: setupFile,
    safeArtifactName: `${baseName}.exe`,
    updateInfo: { size: digest.size, sha512: digest.sha512 },
  });

  const latestYml = {
    version,
    files: [
      {
        url: `${baseName}.exe`,
        sha512: digest.sha512,
        size: digest.size,
      },
    ],
    path: `${baseName}.exe`,
    sha512: digest.sha512,
    releaseDate: new Date().toISOString(),
  };
  await fs.writeFile(
    path.join(outDir, "latest.yml"),
    dump(latestYml, { schema: JSON_SCHEMA, noRefs: true, lineWidth: -1 }),
  );

  return [setupFile];
}
