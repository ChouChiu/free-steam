import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createProfile,
  isolatedEnv,
  observeChild,
  ownedPids,
  parseArgs,
  parseStat,
  readStat,
  removeProfile,
  sleep,
  stopChild,
  summarize,
} from "./bench-helpers.mjs";
import {
  probeRuntime,
  resolveElectron,
  sampleTree,
  startupParser,
} from "./bench-runtime.mjs";
import { collectBundleMetrics, collectCodeMetrics } from "./bench-static.mjs";

function fixture() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "bench-test-"));
}
function stat(pid, ticks = 10, start = 99) {
  const fields = Array(22).fill("0");
  fields[0] = "S";
  fields[11] = String(ticks);
  fields[12] = "2";
  fields[19] = String(start);
  return `${pid} (name with ) spaces) ${fields.join(" ")}`;
}
function proc(root, pid, children = "") {
  const dir = path.join(root, String(pid));
  fs.mkdirSync(path.join(dir, "task", String(pid)), { recursive: true });
  fs.writeFileSync(path.join(dir, "stat"), stat(pid));
  fs.writeFileSync(path.join(dir, "status"), "VmRSS: 2048 kB\n");
  fs.writeFileSync(path.join(dir, "task", String(pid), "children"), children);
  return dir;
}

describe("benchmark CLI and reporting", () => {
  test("validates flags, units, root and packaged does not need separate electron flag", () => {
    const args = parseArgs([
      "--runs",
      "3",
      "--sample-duration",
      "900",
      "--packaged",
      "--root",
      ".",
    ]);
    expect(args.runs).toBe(3);
    expect(args.sampleDuration).toBe(900);
    expect(args.withElectron).toBe(true);
    expect(() => parseArgs(["--runs", "0"])).toThrow();
    expect(() => parseArgs(["--runs"])).toThrow();
    expect(() => parseArgs(["--unknown"])).toThrow();
    expect(
      parseArgs(["--electron-bin", "/fixture/electron"]).withElectron,
    ).toBe(true);
  });
  test("quantiles filter missing data without fabricated zeros", () => {
    expect(summarize([1, 2, 3, null])).toEqual({
      count: 3,
      missing: 1,
      min: 1,
      p50: 2,
      p95: 2.9,
      max: 3,
    });
    expect(summarize([null]).p50).toBeNull();
  });
  test("static counts are observations and absent builds stay null", () => {
    const root = fixture();
    try {
      fs.mkdirSync(path.join(root, "src"));
      fs.writeFileSync(path.join(root, "package.json"), "{}");
      expect(collectCodeMetrics(root).auditStatus).toBe("not-run");
      expect(collectCodeMetrics(root).mantineErrors).toBeNull();
      expect(collectBundleMetrics(root).outMainBytes).toBeNull();
      fs.mkdirSync(path.join(root, "node_modules/electron/dist"), {
        recursive: true,
      });
      fs.writeFileSync(
        path.join(root, "node_modules/electron/dist/electron"),
        "fixture",
      );
      expect(resolveElectron({ root, packaged: true }).status).toBe(
        "unavailable",
      );
      const explicit = path.join(root, "node_modules/electron/dist/electron");
      expect(
        resolveElectron({ root, packaged: true, electronBin: explicit }).args,
      ).toEqual(["--host-resolver-rules=MAP * ~NOTFOUND"]);
      const staged = path.join(root, "release/staging/linux-unpacked");
      fs.mkdirSync(path.join(staged, "resources"), { recursive: true });
      fs.writeFileSync(path.join(staged, "free-steam"), "staged-executable");
      fs.writeFileSync(path.join(staged, "resources/app.asar"), "staged-asar");
      fs.mkdirSync(path.join(root, "release/finalized"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "release/finalized/app.deb"),
        "published",
      );
      expect(resolveElectron({ root, packaged: true }).executable).toBe(
        path.join(staged, "free-steam"),
      );
      const bundle = collectBundleMetrics(root);
      expect(bundle.appAsarBytes).toBe(11);
      expect(bundle.standaloneDebBytes).toBe(9);
      expect(bundle.unpackedHash).toMatch(/^[a-f0-9]{64}$/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  test("startup parser handles split stdout, stages and malformed markers", () => {
    const records = [];
    const parser = startupParser((record) => records.push(record));
    parser.push("unrelated\n[bench:start");
    parser.push(
      'up] {"stage":"window-shown","showReason":"fallback-timeout"}\n[bench:startup] broken\n',
    );
    expect(records[0].showReason).toBe("fallback-timeout");
    expect(records[0].stage).toBe("window-shown");
    expect(parser.errors).toBe(1);
  });
});

describe("owned process tree metrics", () => {
  test("stat parser tolerates spaces and closing parentheses", () => {
    expect(parseStat(stat(101))).toMatchObject({
      ticks: 12,
      startTime: "99",
      state: "S",
    });
    expect(parseStat("broken")).toBeNull();
  });
  test("traverses own task children only and reports unavailable PSS/USS as null", () => {
    const root = fixture();
    try {
      const dir = proc(root, 101, "102");
      proc(root, 102);
      proc(root, 999);
      fs.writeFileSync(
        path.join(dir, "smaps_rollup"),
        "Pss: 1024 kB\nPrivate_Clean: 100 kB\nPrivate_Dirty: 200 kB\n",
      );
      fs.mkdirSync(path.join(dir, "fdinfo"));
      fs.writeFileSync(
        path.join(dir, "fdinfo", "1"),
        "drm-driver: i915\ndrm-client-id: 7\ndrm-engine-render: 300 ns\n",
      );
      expect(ownedPids(101, root)).toEqual([101, 102]);
      const sample = sampleTree(101, null, 100, root);
      expect(sample.processCount).toBe(2);
      expect(sample.totalRssMb).toBe(4);
      expect(sample.totalPssMb).toBeNull();
      expect(sample.totalUssMb).toBeNull();
      expect(sample.processes[0].pssMb).toBe(1);
      expect(sample.processes[0].drm[0].engines[0].busyNs).toBe("300");
      expect(sample.cpuPercent).toBeNull();
      fs.writeFileSync(path.join(dir, "stat"), stat(101, 20));
      const next = sampleTree(101, sample, 100, root);
      expect(next.cpuMs).toBe(100);
      fs.writeFileSync(path.join(dir, "task", "101", "children"), "");
      expect(sampleTree(101, next, 100, root).cpuMs).toBeNull();
      expect(sampleTree(888, null, 100, root).totalRssMb).toBeNull();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("launch isolation and teardown", () => {
  test("sanitizes runtime switches and profiles remain on uncertain teardown", () => {
    const home = createProfile();
    const env = isolatedEnv(home, {
      ELECTRON_RUN_AS_NODE: "1",
      NODE_OPTIONS: "--inspect",
      ELECTRON_RENDERER_URL: "https://example.org",
      XDG_RUNTIME_DIR: "/run/user/1000",
    });
    expect(env.ELECTRON_RUN_AS_NODE).toBeUndefined();
    expect(env.NODE_OPTIONS).toBeUndefined();
    expect(env.HOME).toBe(home);
    expect(env.XDG_RUNTIME_DIR).toBe("/run/user/1000");
    expect(removeProfile(home, { confirmed: false }).profileRemoved).toBe(
      false,
    );
    expect(fs.existsSync(home)).toBe(true);
    removeProfile(home, { confirmed: true });
    expect(fs.existsSync(home)).toBe(false);
  });
  test("captures failing stderr and waits exit before removing profile", async () => {
    const home = createProfile();
    const state = observeChild(
      process.execPath,
      ["-e", 'console.error("failure fixture"); process.exit(7)'],
      { env: isolatedEnv(home) },
    );
    await state.exitPromise;
    const cleanup = removeProfile(home, await stopChild(state));
    expect(state.exit.code).toBe(7);
    expect(state.stderr).toContain("failure fixture");
    expect(cleanup.confirmed).toBe(true);
    expect(fs.existsSync(home)).toBe(false);
  });
  test("timeouts and missing executables are explicit failures", async () => {
    const home = createProfile();
    const options = {
      root: process.cwd(),
      startupTimeout: 80,
      sampleInterval: 25,
      sampleDuration: 50,
    };
    const timed = await probeRuntime(options, home, "cold-profile", 1, {
      status: "available",
      executable: process.execPath,
      args: ["-e", "setInterval(()=>{},1000)"],
    });
    expect(timed.status).toBe("timeout");
    expect(timed.startup).toBeNull();
    expect(timed.externalSpawnToStartupMs).toBeNull();
    expect(timed.cleanup.confirmed).toBe(true);
    const failed = await probeRuntime(options, home, "cold-profile", 1, {
      status: "available",
      executable: "/fixture-missing-executable",
      args: [],
    });
    expect(failed.status).toBe("failed");
    expect(failed.reason).toContain("ENOENT");
    expect(failed.totalRssMb).toBeNull();
    removeProfile(home, failed.cleanup);
  });
  test("successful fake runtime reports spawn timing and startup showReason", async () => {
    const home = createProfile();
    const record = JSON.stringify({
      stage: "window-shown",
      showReason: "ready-to-show",
      windowShownMs: 1,
    });
    const result = await probeRuntime(
      {
        root: process.cwd(),
        startupTimeout: 500,
        sampleInterval: 25,
        sampleDuration: 50,
      },
      home,
      "cold-profile",
      1,
      {
        status: "available",
        executable: process.execPath,
        args: [
          "-e",
          `console.log('[bench:startup] {"stage":"app-ready"}'); console.log(${JSON.stringify(`[bench:startup] ${record}`)}); setInterval(()=>{},1000)`,
        ],
      },
    );
    expect(result.status).toBe("ok");
    expect(result.startup.showReason).toBe("ready-to-show");
    expect(result.startupStages).toHaveLength(2);
    expect(result.externalSpawnToStartupMs).toBeGreaterThan(0);
    expect(result.cleanup.confirmed).toBe(true);
    expect(result.steadyWindow.summary.cpuPercent.count).toBe(0);
    removeProfile(home, result.cleanup);
  });
  test("graceful teardown signals root before its descendants", async () => {
    const home = createProfile();
    const code = [
      "const {spawn}=require('node:child_process');",
      "const child=spawn(process.execPath,['-e',\"process.on('SIGTERM',()=>process.exit(0));setInterval(()=>{},1000)\"],{stdio:'ignore'});",
      "process.on('SIGTERM',()=>setTimeout(()=>{console.log('root-only='+(child.exitCode===null));child.once('exit',()=>process.exit(0));child.kill('SIGTERM');},100));",
      "setTimeout(()=>console.log('READY'),50);setInterval(()=>{},1000);",
    ].join("\n");
    const state = observeChild(process.execPath, ["-e", code], {
      env: isolatedEnv(home),
    });
    const deadline = performance.now() + 1000;
    while (!state.stdout.includes("READY") && performance.now() < deadline)
      await sleep(25);
    const identities = new Map(
      ownedPids(state.child.pid).map((pid) => [pid, readStat(pid).startTime]),
    );
    const cleanup = removeProfile(
      home,
      await stopChild(state, identities, 500),
    );
    expect(state.stdout).toContain("root-only=true");
    expect(cleanup.confirmed).toBe(true);
  });
  test("stops an owned live process identity before cleanup", async () => {
    const home = createProfile();
    const state = observeChild(
      process.execPath,
      ["-e", "setInterval(()=>{},1000)"],
      { env: isolatedEnv(home) },
    );
    await sleep(25);
    const identity = readStat(state.child.pid);
    const cleanup = removeProfile(
      home,
      await stopChild(
        state,
        new Map([[state.child.pid, identity.startTime]]),
        50,
      ),
    );
    expect(cleanup.confirmed).toBe(true);
    expect(state.closed).toBe(true);
    expect(fs.existsSync(home)).toBe(false);
  });
});
