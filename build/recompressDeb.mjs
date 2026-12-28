import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

async function tarDigest(deb, option) {
  const child = spawn("dpkg-deb", [option, deb], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exit = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => resolve(code));
  });
  let stderr = "";
  child.stderr.on("data", (bytes) => {
    stderr += bytes.toString();
  });
  const hash = createHash("sha512");
  let size = 0;
  for await (const bytes of child.stdout) {
    hash.update(bytes);
    size += bytes.length;
  }
  if ((await exit) !== 0)
    throw new Error(`dpkg-deb ${option} failed: ${stderr}`);
  return `${size}:${hash.digest("hex")}`;
}

export async function debTarDigests(deb) {
  return {
    data: await tarDigest(deb, "--fsys-tarfile"),
    control: await tarDigest(deb, "--ctrl-tarfile"),
  };
}

export async function assertDebEquivalent(original, candidate) {
  const before = await debTarDigests(original);
  const after = await debTarDigests(candidate);
  if (before.data !== after.data || before.control !== after.control) {
    throw new Error("Repacked Debian tar content or metadata changed");
  }
  return before;
}

export async function recompressDebWithBcjXz(deb) {
  const original = await fs.stat(deb);
  await exec("dpkg-deb", ["--info", deb]);
  const { stdout } = await exec("ar", ["t", deb]);
  const members = stdout.trim().split(String.fromCharCode(10));
  const data = members.find((name) => /^data[.]tar[.](xz|gz)$/.test(name));
  const control = members.find((name) =>
    /^control[.]tar([.](xz|gz|zst))?$/.test(name),
  );
  if (
    members.length !== 3 ||
    members[0] !== "debian-binary" ||
    !data ||
    !control
  ) {
    throw new Error(
      `Unsupported Debian archive members: ${members.join(", ")}`,
    );
  }
  const work = await fs.mkdtemp(path.join(path.dirname(deb), ".deb-repack-"));
  try {
    await exec("ar", ["x", deb, ...members], { cwd: work });
    await exec(data.endsWith(".xz") ? "xz" : "gzip", [
      "-dk",
      path.join(work, data),
    ]);
    const { stdout: arch } = await exec("dpkg-deb", [
      "--field",
      deb,
      "Architecture",
    ]);
    const filter =
      arch.trim() === "amd64"
        ? ["--x86"]
        : arch.trim() === "arm64"
          ? ["--arm64"]
          : [];
    await exec("xz", [
      "-T1",
      ...filter,
      "--lzma2=preset=9e,dict=64MiB",
      "-k",
      "-f",
      path.join(work, "data.tar"),
    ]);
    const candidate = path.join(work, "repacked.deb");
    await exec(
      "ar",
      ["rcs", candidate, "debian-binary", control, "data.tar.xz"],
      { cwd: work },
    );
    await exec("dpkg-deb", ["--info", candidate]);
    const tarDigests = await assertDebEquivalent(deb, candidate);
    const next = await fs.stat(candidate);
    const replaced = next.size < original.size;
    if (replaced) {
      await fs.chmod(candidate, original.mode & 0o777);
      await fs.rename(candidate, deb);
    }
    return {
      replaced,
      originalSize: original.size,
      size: replaced ? next.size : original.size,
      tarDigests,
    };
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}
