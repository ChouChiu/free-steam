import fs from "node:fs/promises";
import path from "node:path";
import { createCdpSession } from "./ui-smoke/cdp.mjs";
import { createFixture } from "./ui-smoke/fixture.mjs";
import { runScenarios } from "./ui-smoke/scenarios.mjs";
import { createUiActions } from "./ui-smoke/ui.mjs";

const argv = process.argv.slice(2);
const opt = (name, fallback) =>
  argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback;
if (argv.includes("--help")) {
  console.log(
    "node scripts/ui-smoke.mjs --root APP_ROOT --out REPORT_DIR [--screenshots]",
  );
  process.exit(0);
}
const root = path.resolve(opt("--root", path.join(import.meta.dirname, "..")));
const out = path.resolve(
  opt("--out", path.join(root, ".tmp/optimization/qa-ui")),
);
const images = argv.includes("--screenshots");
if (typeof WebSocket !== "function")
  throw new Error("Node native WebSocket required (Node 22.5+)");
await fs.access(path.join(root, "out/main/index.js"));
await fs.access(path.join(root, "node_modules/electron/dist/electron"));
const t = JSON.parse(
  await fs.readFile(
    path.join(root, "src/shared/renderer/i18n/locales/en-us.json"),
    "utf8",
  ),
);
const report = {
  root,
  startedAt: new Date().toISOString(),
  node: process.version,
  checks: [],
  screenshots: [],
  console: [],
  pending: [
    "Physical minimum-window geometry (CDP screenshots emulate viewports)",
    "Hardware video playback (SystemInfo reports capability only)",
    "Native OS directory chooser (runtime response fixture)",
  ],
  fixtures: [
    "Actual production renderer and preload; Mantine Portal env unchanged",
    "Original IPC handlers except deterministic offline Discover feed/search/detail fixtures",
    "Original system:open-dialog IPC with native dialog result fixture",
    "Library seed uses isolated HOME Lua files and real library:scan",
    "Rapid reopen uses synthetic click to reach race while overlay blocks pointer",
  ],
};
const assert = (ok, message, evidence) => {
  if (!ok) throw new Error(`${message}: ${JSON.stringify(evidence)}`);
};
await fs.mkdir(out, { recursive: true });
const fixture = await createFixture(root, report);
const { temp, log, child, closed, rows } = fixture;
const { CDP, clients, poll } = createCdpSession(report, fixture);
async function check(name, fn, classification = "production") {
  const start = performance.now();
  try {
    const evidence = await fn();
    report.checks.push({
      name,
      status: "pass",
      classification,
      ms: Math.round(performance.now() - start),
      evidence,
    });
    console.log(`PASS ${name}`);
  } catch (error) {
    report.checks.push({
      name,
      status: "fail",
      classification: String(error).includes("HARNESS:")
        ? "harness"
        : classification,
      ms: Math.round(performance.now() - start),
      error: String(error),
    });
    console.error(`FAIL ${name}: ${error.message}`);
  }
}
let page;

try {
  const endpoint = await poll(() =>
    fixture.stderr
      .split(String.fromCharCode(10))
      .find((line) => line.startsWith("DevTools listening on ws://127.0.0.1:"))
      ?.slice("DevTools listening on ".length)
      .trim(),
  );
  report.browserWebSocket = endpoint;
  const browser = await CDP.connect(endpoint);
  await check(
    "runtime GPU diagnostics",
    async () => {
      const r = await browser.call("SystemInfo.getInfo");
      report.gpu = r.gpu;
      return {
        devices: r.gpu.devices,
        featureStatus: r.gpu.featureStatus,
        driverWorkarounds: r.gpu.driverBugWorkarounds,
      };
    },
    "runtime-diagnostic",
  );
  report.appGetGPUFeatureStatus = {
    status: "NA",
    reason: "Main-only API; actual browser SystemInfo.getInfo captured instead",
  };
  const port = new URL(endpoint).port;
  const target = await poll(async () => {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(1500),
    })
      .then((r) => r.json())
      .catch(() => []);
    return list.find(
      (item) => item.type === "page" && item.url.startsWith("file:"),
    );
  });
  report.target = target;
  page = await CDP.connect(target.webSocketDebuggerUrl);
  for (const method of ["Runtime.enable", "Page.enable", "Log.enable"])
    await page.call(method);
  await page.wait("window.api?.settings?.get");
  await page.call("Emulation.setDeviceMetricsOverride", {
    width: 1240,
    height: 780,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const actions = createUiActions(page, { t, images, out, report, assert });
  await runScenarios({
    page,
    ...fixture,
    t,
    assert,
    check,
    poll,
    rows,
    ...actions,
  });
} catch (error) {
  report.checks.push({
    name: "harness startup/runtime",
    status: "fail",
    classification: "harness",
    error: String(error),
    stack: error.stack,
  });
} finally {
  for (const client of clients) client.socket.close();
  if (!fixture.childClosed) child.kill("SIGTERM");
  const killTimer = setTimeout(() => {
    if (!fixture.childClosed) child.kill("SIGKILL");
  }, 4000);
  report.childExit = await closed;
  clearTimeout(killTimer);
  await fs.writeFile(path.join(out, "electron.stdout.log"), fixture.stdout);
  await fs.writeFile(path.join(out, "electron.stderr.log"), fixture.stderr);
  await fs.writeFile(
    path.join(out, "ipc.jsonl"),
    await fs.readFile(log, "utf8").catch(() => ""),
  );
  await fs.rm(temp, { recursive: true, force: true });
  report.cleanup = { childClosed: fixture.childClosed, isolatedRemoved: true };
  report.finishedAt = new Date().toISOString();
  report.summary = {
    pass: report.checks.filter((c) => c.status === "pass").length,
    fail: report.checks.filter((c) => c.status === "fail").length,
  };
  await fs.writeFile(
    path.join(out, "results.json"),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(
    JSON.stringify({
      ...report.summary,
      report: path.join(out, "results.json"),
    }),
  );
  process.exitCode = report.summary.fail ? 1 : 0;
}
