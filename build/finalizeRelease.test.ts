import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { dump, load } from "js-yaml";
import {
  correctUpdateMetadata,
  finalizeRelease,
  prepareStaging,
  verifyAppImageBlockmap,
} from "../scripts/finalize-release.mjs";
import { digestArtifact, recordArtifact } from "./artifactInfo.mjs";
import {
  assertDebEquivalent,
  recompressDebWithBcjXz,
} from "./recompressDeb.mjs";

const temporary: string[] = [];
afterEach(async () => {
  for (const dir of temporary.splice(0))
    await fs.rm(dir, { recursive: true, force: true });
});

async function fixture() {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), "free-steam-finalize-test-"),
  );
  temporary.push(root);
  const staging = await prepareStaging(root);
  return { root, staging };
}

async function appImage(staging: string) {
  const payload = Buffer.from("ELF-builder-squashfs-payload");
  const map = {
    version: "2",
    files: [
      {
        name: "file",
        offset: 0,
        sizes: [payload.length],
        checksums: ["builder-checksum"],
      },
    ],
  };
  const compressed = deflateRawSync(Buffer.from(JSON.stringify(map)));
  const footer = Buffer.alloc(4);
  footer.writeUInt32BE(compressed.length);
  const file = path.join(staging, "Free Steam-1.0.0.AppImage");
  await fs.writeFile(file, Buffer.concat([payload, compressed, footer]), {
    mode: 0o755,
  });
  const digest = await digestArtifact(file);
  await recordArtifact({
    file,
    safeArtifactName: "Free-Steam-1.0.0.AppImage",
    updateInfo: { ...digest, blockMapSize: compressed.length },
  });
  return { file, digest, blockMapSize: compressed.length };
}

async function metadata(staging: string, entries: object[]) {
  await fs.writeFile(
    path.join(staging, "latest-linux.yml"),
    dump({
      version: "1.0.0",
      files: entries,
      path: "Free-Steam-1.0.0.AppImage",
      sha512: "stale",
      releaseNotes: "unchanged notes",
    }),
  );
}

async function debFixture(
  root: string,
  name: string,
  { mode = 0o755, target = "app" } = {},
) {
  const pkg = path.join(root, name);
  await fs.mkdir(path.join(pkg, "DEBIAN"), { recursive: true });
  await fs.mkdir(path.join(pkg, "usr/lib/fixture"), { recursive: true });
  await fs.writeFile(
    path.join(pkg, "DEBIAN/control"),
    [
      "Package: fixture",
      "Version: 1.0.0",
      "Architecture: amd64",
      "Maintainer: Fixture <fixture@example.test>",
      "Description: fixture",
      "",
    ].join(String.fromCharCode(10)),
  );
  await fs.writeFile(
    path.join(pkg, "usr/lib/fixture/app"),
    Buffer.alloc(8192, 0xe8),
    { mode },
  );
  await fs.symlink(target, path.join(pkg, "usr/lib/fixture/link"));
  const deb = path.join(root, `${name}.deb`);
  execFileSync(
    "dpkg-deb",
    ["--root-owner-group", "-Zgzip", "--build", pkg, deb],
    { stdio: "pipe" },
  );
  return deb;
}

describe("finalize release", () => {
  test("preserves AppImage bytes and blockmap, fixes all hashes and publishes safe filenames", async () => {
    const { root, staging } = await fixture();
    const image = await appImage(staging);
    await metadata(staging, [
      {
        url: "Free-Steam-1.0.0.AppImage",
        sha512: "stale",
        sha2: "stale",
        size: 1,
        blockMapSize: 1,
      },
    ]);
    const result = await finalizeRelease({ root });
    expect(result.artifacts[0].sha512).toBe(image.digest.sha512);
    const published = path.join(result.directory, "Free-Steam-1.0.0.AppImage");
    expect(await fs.readFile(published)).toEqual(await fs.readFile(image.file));
    expect((await fs.stat(published)).mode & 0o777).toBe(0o755);
    const info = load(
      await fs.readFile(
        path.join(result.directory, "latest-linux.yml"),
        "utf8",
      ),
    ) as {
      files: {
        sha512: string;
        sha2: string;
        size: number;
        blockMapSize: number;
      }[];
      path: string;
      sha512: string;
      releaseNotes: string;
    };
    expect(info.files[0].sha512).toBe(image.digest.sha512);
    expect(info.files[0].sha2).toBe(image.digest.sha256);
    expect(info.files[0].size).toBe(image.digest.size);
    expect(info.files[0].blockMapSize).toBe(image.blockMapSize);
    expect(info.path).toBe("Free-Steam-1.0.0.AppImage");
    expect(info.sha512).toBe(image.digest.sha512);
    expect(info.releaseNotes).toBe("unchanged notes");
    await expect(finalizeRelease({ root })).rejects.toThrow("already exists");
    expect(await digestArtifact(published)).toEqual(image.digest);
  });

  test("rejects changed builder bytes and leaves no finalized directory", async () => {
    const { root, staging } = await fixture();
    const image = await appImage(staging);
    await metadata(staging, [{ url: "Free-Steam-1.0.0.AppImage" }]);
    await fs.appendFile(image.file, "corruption");
    await expect(finalizeRelease({ root })).rejects.toThrow(
      "changed after builder",
    );
    await expect(
      fs.stat(path.join(root, "release/finalized")),
    ).rejects.toThrow();
    expect(
      (await fs.readdir(path.join(root, "release"))).filter((name) =>
        name.startsWith(".finalizing-"),
      ),
    ).toEqual([]);
  });

  test("preserves Windows sidecars and signed macOS artifact bytes", async () => {
    const { root, staging } = await fixture();
    for (const filename of [
      "Setup.exe",
      "Setup.exe.blockmap",
      "Portable.exe",
      "App.dmg",
      "App.zip",
    ]) {
      const file = path.join(staging, filename);
      await fs.writeFile(file, `builder-signed-bytes-${filename}`);
      const source = filename.endsWith(".blockmap")
        ? await digestArtifact(path.join(staging, "Setup.exe"))
        : undefined;
      await recordArtifact({ file, updateInfo: source });
    }
    await fs.writeFile(
      path.join(staging, "latest.yml"),
      dump({
        version: "1.0.0",
        files: [
          { url: "Setup.exe", sha512: "stale" },
          { url: "Portable.exe", sha512: "stale" },
        ],
      }),
    );
    await fs.writeFile(
      path.join(staging, "latest-mac.yml"),
      dump({
        version: "1.0.0",
        files: [
          { url: "App.zip", sha512: "stale" },
          { url: "App.dmg", sha512: "stale" },
        ],
      }),
    );
    const result = await finalizeRelease({ root });
    expect(result.artifacts).toHaveLength(5);
    for (const artifact of result.artifacts) {
      expect(
        await fs.readFile(path.join(result.directory, artifact.publishedName)),
      ).toEqual(await fs.readFile(path.join(staging, artifact.filename)));
    }
  });

  test("Debian recompression failure never publishes a partial release", async () => {
    const { root, staging } = await fixture();
    const image = await appImage(staging);
    const file = path.join(staging, "broken.deb");
    await fs.writeFile(file, "fixture-deb");
    await recordArtifact({ file });
    await metadata(staging, [{ url: "Free-Steam-1.0.0.AppImage" }]);
    await expect(
      finalizeRelease({
        root,
        recompressDeb: async () => {
          throw new Error("compression failure");
        },
      }),
    ).rejects.toThrow("compression failure");
    await expect(
      fs.stat(path.join(root, "release/finalized")),
    ).rejects.toThrow();
    expect(await digestArtifact(image.file)).toEqual(image.digest);
    expect(
      (await fs.readdir(path.join(root, "release"))).filter((name) =>
        name.startsWith(".finalizing-"),
      ),
    ).toEqual([]);
  });

  test("rejects sidecars whose owner metadata is stale", async () => {
    const { root, staging } = await fixture();
    const image = await appImage(staging);
    const file = path.join(staging, "Free Steam-1.0.0.AppImage.blockmap");
    await fs.writeFile(file, "sidecar");
    await recordArtifact({
      file,
      updateInfo: { sha512: "stale-owner", size: image.digest.size },
    });
    await metadata(staging, [{ url: "Free-Steam-1.0.0.AppImage" }]);
    await expect(finalizeRelease({ root })).rejects.toThrow(
      "Sidecar source metadata differs",
    );
    await expect(
      fs.stat(path.join(root, "release/finalized")),
    ).rejects.toThrow();
    expect(await digestArtifact(image.file)).toEqual(image.digest);
    expect(
      (await fs.readdir(path.join(root, "release"))).filter((name) =>
        name.startsWith(".finalizing-"),
      ),
    ).toEqual([]);
  });

  test("rejects missing embedded map even with a matching new hash", async () => {
    const { staging } = await fixture();
    const file = path.join(staging, "truncated.AppImage");
    await fs.writeFile(file, "ELF-payload-without-blockmap");
    await expect(verifyAppImageBlockmap(file, 10)).rejects.toThrow(
      "footer differs",
    );
  });

  test("rejects unresolved names and traversal in update metadata", () => {
    expect(() =>
      correctUpdateMetadata({ files: [{ url: "missing.AppImage" }] }, []),
    ).toThrow("Unresolved");
    expect(() =>
      correctUpdateMetadata({ files: [{ url: "../artifact" }] }, []),
    ).toThrow("Invalid artifact filename");
    const artifact = {
      filename: "Archive old.7z",
      publishedName: "Archive-old.7z",
      sha512: "final",
      sha256: "final256",
      size: 123,
    };
    const info = correctUpdateMetadata(
      {
        files: [{ url: "Archive-old.7z" }],
        packages: {
          x64: {
            path: "Archive old.7z",
            file: "Archive old.7z",
            size: 1,
            sha512: "stale",
          },
        },
      },
      [artifact],
    );
    expect(info.packages.x64).toEqual({
      path: "Archive-old.7z",
      file: "Archive-old.7z",
      size: 123,
      sha512: "final",
    });
    expect(() =>
      correctUpdateMetadata(
        {
          files: [{ url: "Archive-old.7z" }],
          packages: { x64: { path: "missing.7z" } },
        },
        [artifact],
      ),
    ).toThrow("Unresolved");
  });

  test("prepares staging by archiving previous inputs without deleting them", async () => {
    const { root, staging } = await fixture();
    await fs.writeFile(path.join(staging, "previous"), "keep");
    await prepareStaging(root);
    const release = path.join(root, "release");
    const archived = (await fs.readdir(release)).find((name) =>
      name.startsWith("staging-previous-"),
    );
    expect(archived).toBeTruthy();
    if (!archived) throw new Error("Expected archived staging");
    expect(
      await fs.readFile(path.join(release, archived, "previous"), "utf8"),
    ).toBe("keep");
    expect(await fs.readdir(staging)).toEqual([]);
  });

  test("recompresses Debian without changing data/control tar bytes, file mode or symlinks", async () => {
    const { root } = await fixture();
    const original = await debFixture(root, "original");
    const candidate = path.join(root, "candidate.deb");
    await fs.copyFile(original, candidate);
    const result = await recompressDebWithBcjXz(candidate);
    await expect(assertDebEquivalent(original, candidate)).resolves.toEqual(
      result.tarDigests,
    );
    expect(result.size).toBeLessThanOrEqual(result.originalSize);
  }, 30_000);

  test("Debian semantic check catches mode changes and symlink retargeting", async () => {
    const { root } = await fixture();
    const original = await debFixture(root, "original");
    const changedMode = await debFixture(root, "changed-mode", { mode: 0o644 });
    const changedLink = await debFixture(root, "changed-link", {
      target: "other",
    });
    await expect(assertDebEquivalent(original, changedMode)).rejects.toThrow(
      "metadata changed",
    );
    await expect(assertDebEquivalent(original, changedLink)).rejects.toThrow(
      "metadata changed",
    );
  });

  test("generates deterministic app-update.json and verified gzipped ASAR when unpacked app.asar exists", async () => {
    const { root, staging } = await fixture();
    await fs.writeFile(
      path.join(root, "package.json"),
      JSON.stringify({
        name: "free-steam",
        version: "1.2.3",
        devDependencies: { electron: "^45.8.2" },
      }),
    );
    const headerJson = Buffer.from(
      JSON.stringify({ files: { "package.json": { size: 2, offset: "0" } } }),
      "utf8",
    );
    const headerBuf = Buffer.alloc(16 + headerJson.length + 2);
    headerBuf.writeUInt32LE(4, 0);
    headerBuf.writeUInt32LE(8 + headerJson.length, 4);
    headerBuf.writeUInt32LE(4 + headerJson.length, 8);
    headerBuf.writeUInt32LE(headerJson.length, 12);
    headerJson.copy(headerBuf, 16);
    headerBuf.write("{}", 16 + headerJson.length);

    const resourcesDir = path.join(staging, "linux-unpacked", "resources");
    await fs.mkdir(resourcesDir, { recursive: true });
    await fs.writeFile(path.join(resourcesDir, "app.asar"), headerBuf);

    const image = await appImage(staging);
    await metadata(staging, [{ url: "Free-Steam-1.0.0.AppImage" }]);
    const result = await finalizeRelease({ root });

    expect(result.asarUpdate).toBeTruthy();
    expect(result.asarUpdate?.version).toBe("1.2.3");
    expect(result.asarUpdate?.electronVersion).toBe("45.8.2");
    expect(result.asarUpdate?.asar.file).toBe("app-update-1.2.3.asar.gz");
    expect(result.asarUpdate?.asar.uncompressedSize).toBe(headerBuf.length);

    const manifestOnDisk = JSON.parse(
      await fs.readFile(path.join(result.directory, "app-update.json"), "utf8"),
    );
    expect(manifestOnDisk).toEqual(result.asarUpdate);

    const gzBytes = await fs.readFile(
      path.join(result.directory, "app-update-1.2.3.asar.gz"),
    );
    expect(gzBytes.length).toBe(manifestOnDisk.asar.size);
    expect(image.digest.size).toBeGreaterThan(0);
  });
});
