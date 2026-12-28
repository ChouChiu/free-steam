import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dirBytes, fileBytes, walkFiles } from "./bench-helpers.mjs";

export function collectCodeMetrics(ROOT, checker = null) {
  const srcRoot = path.join(ROOT, "src");
  const files = walkFiles(
    srcRoot,
    (_full, name) =>
      /\.(ts|tsx|css)$/.test(name) &&
      !name.endsWith(".test.ts") &&
      !name.endsWith(".d.ts"),
  );
  const lineCounts = files.map((file) => ({
    file: path.relative(ROOT, file),
    lines: fs.readFileSync(file, "utf8").split("\n").length,
  }));
  const totalLines = lineCounts.reduce((a, b) => a + b.lines, 0);
  const over300 = lineCounts
    .filter((x) => x.lines > 300)
    .sort((a, b) => b.lines - a.lines);

  let crossFeatureImports = 0;
  let emptyCatches = 0;
  let asUnknownCasts = 0;
  for (const { file } of lineCounts) {
    const content = fs.readFileSync(path.join(ROOT, file), "utf8");
    const feat = file.match(/^src\/features\/([^/]+)\//)?.[1];
    if (feat) {
      for (const m of content.matchAll(/from\s+["']@features\/([^/"']+)/g)) {
        if (m[1] !== feat) crossFeatureImports++;
      }
    }
    emptyCatches += (content.match(/catch\s*(\([^)]*\))?\s*\{\s*\}/g) || [])
      .length;
    asUnknownCasts += (content.match(/as\s+unknown\s+as/g) || []).length;
  }

  let mantineErrors = null;
  let mantineWarnings = null;

  if (checker && fs.existsSync(checker)) {
    let out = "";
    try {
      out = execFileSync("node", [checker, "src"], {
        cwd: ROOT,
        encoding: "utf8",
        timeout: 30000,
        maxBuffer: 1024 * 1024,
      });
    } catch (err) {
      out = `${err.stdout ?? ""}${err.stderr ?? ""}`;
    }
    const m = out.match(
      /mantine-ui check:\s*(\d+)\s*error\(s\),\s*(\d+)\s*warning\(s\)/,
    );
    if (m) {
      mantineErrors = Number(m[1]);
      mantineWarnings = Number(m[2]);
    }
  }

  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
  );
  const depCount =
    Object.keys(pkg.dependencies ?? {}).length +
    Object.keys(pkg.devDependencies ?? {}).length;

  return {
    evidence:
      "static-regex-counts; architecture and UI quality require dedicated tests",
    auditStatus: "not-run",
    checker: {
      path: checker,
      status:
        mantineErrors !== null
          ? "parsed"
          : checker
            ? "unavailable-or-unparsed"
            : "not-configured",
    },
    prodFiles: files.length,
    totalProdLines: totalLines,
    avgLinesPerFile: files.length
      ? +(totalLines / files.length).toFixed(1)
      : null,
    maxFileLines: lineCounts.length
      ? Math.max(...lineCounts.map((x) => x.lines))
      : null,
    filesOver300Lines: over300.length,
    globalCssLines: fs.existsSync(
      path.join(ROOT, "src/app/renderer/global.css"),
    )
      ? fs
          .readFileSync(path.join(ROOT, "src/app/renderer/global.css"), "utf8")
          .split("\n").length
      : null,
    cssModuleCount: files.filter((f) => f.endsWith(".module.css")).length,
    crossFeatureImports,
    emptyCatches,
    asUnknownCasts,
    mantineErrors,
    mantineWarnings,
    depCount,
  };
}

export function collectBundleMetrics(ROOT) {
  const releaseDir = path.join(ROOT, "release/finalized");
  const releaseFiles = fs.existsSync(releaseDir)
    ? fs.readdirSync(releaseDir).sort()
    : [];
  const standaloneDeb = releaseFiles.find(
    (f) => f.endsWith(".deb") && !f.includes("-lite"),
  );
  const liteDeb = releaseFiles.find(
    (f) => f.endsWith(".deb") && f.includes("-lite"),
  );
  const appImage = releaseFiles.find((f) => f.endsWith(".AppImage"));
  const unpackedDir = path.join(ROOT, "release/staging/linux-unpacked");
  const asarPath = path.join(unpackedDir, "resources/app.asar");

  return {
    artifactRoot: releaseDir,
    unpackedRoot: unpackedDir,
    unpackedScope:
      "Unpublished staged payload; installer artifacts are finalized",
    unpackedHash: fs.existsSync(unpackedDir)
      ? createHash("sha256")
          .update(
            walkFiles(unpackedDir)
              .map(
                (file) =>
                  `${path.relative(unpackedDir, file)}:${createHash("sha256").update(fs.readFileSync(file)).digest("hex")}`,
              )
              .join("\n"),
          )
          .digest("hex")
      : null,
    outMainBytes: dirBytes(path.join(ROOT, "out/main")),
    outPreloadBytes: dirBytes(path.join(ROOT, "out/preload")),
    outRendererBytes: dirBytes(path.join(ROOT, "out/renderer")),
    appAsarBytes: fileBytes(asarPath),
    linuxUnpackedBytes: fs.existsSync(unpackedDir)
      ? dirBytes(unpackedDir)
      : null,
    standaloneDebBytes: standaloneDeb
      ? fileBytes(path.join(releaseDir, standaloneDeb))
      : null,
    appImageBytes: appImage ? fileBytes(path.join(releaseDir, appImage)) : null,
    liteDebBytes: liteDeb ? fileBytes(path.join(releaseDir, liteDeb)) : null,
  };
}

export function collectEnvironment(root) {
  const hashFiles = (files) => {
    const hash = createHash("sha256");
    for (const file of files) {
      hash.update(path.relative(root, file));
      hash.update("\0");
      hash.update(fs.readFileSync(file));
    }
    return {
      algorithm: "sha256(path + NUL + file bytes in sorted path order)",
      count: files.length,
      digest: files.length ? hash.digest("hex") : null,
    };
  };
  const installed = {};
  for (const name of ["electron", "electron-vite", "react", "@mantine/core"]) {
    try {
      installed[name] = JSON.parse(
        fs.readFileSync(
          path.join(root, "node_modules", name, "package.json"),
          "utf8",
        ),
      ).version;
    } catch {
      installed[name] = null;
    }
  }
  let gitHead = null;
  let gitDirty = null;
  try {
    gitHead = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: root,
      encoding: "utf8",
      timeout: 2000,
    }).trim();
    gitDirty = Boolean(
      execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], {
        cwd: root,
        encoding: "utf8",
        timeout: 2000,
      }).trim(),
    );
  } catch {}
  return {
    root,
    platform: process.platform,
    architecture: process.arch,
    kernel: os.release(),
    cpuModel: os.cpus()[0]?.model ?? null,
    logicalCpus: os.cpus().length,
    totalMemoryBytes: os.totalmem(),
    display: {
      DISPLAY: process.env.DISPLAY ?? null,
      WAYLAND_DISPLAY: process.env.WAYLAND_DISPLAY ?? null,
      XDG_SESSION_TYPE: process.env.XDG_SESSION_TYPE ?? null,
    },
    versions: { runner: { ...process.versions }, installed },
    git: { head: gitHead, dirty: gitDirty },
    hashes: {
      source: hashFiles(walkFiles(path.join(root, "src"))),
      built: hashFiles(walkFiles(path.join(root, "out"))),
      package: hashFiles(
        ["package.json", "bun.lock"]
          .map((file) => path.join(root, file))
          .filter(fs.existsSync),
      ),
    },
  };
}
