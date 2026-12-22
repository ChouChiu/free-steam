import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPackage } from "@electron/asar";

const ROOT = path.resolve(import.meta.dirname, "..");
const pkg = JSON.parse(
  fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
);
const version = pkg.version;
const outDir = path.join(ROOT, "release");
fs.mkdirSync(outDir, { recursive: true });

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "fs-lite-deb-"));
try {
  // 1. Stage minimal app payload (out/* + minimal package.json) and pack app.asar
  const asarSrc = path.join(workDir, "asar-src");
  fs.mkdirSync(asarSrc, { recursive: true });
  fs.cpSync(path.join(ROOT, "out"), path.join(asarSrc, "out"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(asarSrc, "package.json"),
    JSON.stringify({
      name: pkg.name,
      version: pkg.version,
      description: pkg.description,
      main: pkg.main,
      type: pkg.type,
      license: pkg.license,
    }),
  );

  const pkgRoot = path.join(workDir, "pkg");
  const libDir = path.join(pkgRoot, "usr/lib/free-steam");
  const binDir = path.join(pkgRoot, "usr/bin");
  const appsDir = path.join(pkgRoot, "usr/share/applications");
  const svgDir = path.join(pkgRoot, "usr/share/icons/hicolor/scalable/apps");
  const pngDir = path.join(pkgRoot, "usr/share/icons/hicolor/512x512/apps");
  const debianDir = path.join(pkgRoot, "DEBIAN");
  for (const dir of [libDir, binDir, appsDir, svgDir, pngDir, debianDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const asarDest = path.join(libDir, "app.asar");
  await createPackage(asarSrc, asarDest);

  // 2. Launcher script locating system Electron cleanly
  const launcher = `#!/bin/sh
set -e
ELECTRON_BIN=""
for candidate in electron electron45 electron44 electron43 electron42 electron41 electron40 electron39 electron38 electron37 electron36 electron35 electron34; do
  if command -v "$candidate" >/dev/null 2>&1; then
    ELECTRON_BIN="$(command -v "$candidate")"
    break
  fi
done
if [ -z "$ELECTRON_BIN" ]; then
  echo "Free Steam (lite) requires a system Electron binary in PATH." >&2
  exit 1
fi
exec "$ELECTRON_BIN" /usr/lib/free-steam/app.asar "$@"
`;
  const binPath = path.join(binDir, "free-steam");
  fs.writeFileSync(binPath, launcher, { mode: 0o755 });

  // 3. Desktop entry + icons
  const desktop = `[Desktop Entry]
Name=Free Steam
Comment=Steam manifest & depot manager
Exec=/usr/bin/free-steam %U
Icon=free-steam
Terminal=false
Type=Application
Categories=Game;Utility;
StartupWMClass=Free Steam
`;
  fs.writeFileSync(path.join(appsDir, "free-steam.desktop"), desktop);
  fs.copyFileSync(
    path.join(ROOT, "build/icon.svg"),
    path.join(svgDir, "free-steam.svg"),
  );
  fs.copyFileSync(
    path.join(ROOT, "build/icon.png"),
    path.join(pngDir, "free-steam.png"),
  );

  // 4. DEBIAN/control
  const installedKb = Math.ceil(
    (fs.statSync(asarDest).size +
      fs.statSync(path.join(ROOT, "build/icon.png")).size) /
      1024,
  );
  const control = `Package: free-steam-lite
Version: ${version}
Section: games
Priority: optional
Architecture: all
Installed-Size: ${installedKb}
Depends: electron | electron45 | electron44 | electron43 | electron42 | electron41 | electron40 | electron39 | electron38 | electron37 | electron36 | electron35 | electron34
Maintainer: ${pkg.author}
Homepage: ${pkg.homepage}
Description: ${pkg.description} (system Electron lightweight package)
 Uses the system-installed Electron runtime instead of bundling Chromium.
`;
  fs.writeFileSync(path.join(debianDir, "control"), control);

  // 5. Build maximum xz-compressed .deb
  const debPath = path.join(outDir, `free-steam-lite_${version}_all.deb`);
  execFileSync(
    "dpkg-deb",
    ["--root-owner-group", "-Zxz", "-z9", "--build", pkgRoot, debPath],
    { stdio: "inherit" },
  );
  const sizeKb = (fs.statSync(debPath).size / 1024).toFixed(1);
  console.log(`Built ${debPath} (${sizeKb} KiB)`);
} finally {
  fs.rmSync(workDir, { recursive: true, force: true });
}
