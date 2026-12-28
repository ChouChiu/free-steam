import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function createFixture(root, report) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "free-steam-ui-qa-"));
  const dirs = Object.fromEntries(
    ["home", "config", "data", "cache", "state", "user-data", "steam"].map(
      (name) => [name, path.join(temp, name)],
    ),
  );
  for (const dir of Object.values(dirs))
    await fs.mkdir(dir, { recursive: true });
  const log = path.join(temp, "ipc.jsonl");
  const luaDir = path.join(dirs.steam, "config/stplug-in");
  await fs.mkdir(luaDir, { recursive: true });
  await fs.symlink(
    path.join(root, "node_modules"),
    path.join(temp, "node_modules"),
  );
  const env = {
    ...process.env,
    HOME: dirs.home,
    XDG_CONFIG_HOME: dirs.config,
    XDG_DATA_HOME: dirs.data,
    XDG_CACHE_HOME: dirs.cache,
    XDG_STATE_HOME: dirs.state,
    APPDATA: dirs.config,
    LOCALAPPDATA: dirs.data,
    FREESTEAM_QA_LOG: log,
    FREESTEAM_QA_PICK: path.join(temp, "picked-directory"),
  };
  for (const key of [
    "ELECTRON_RUN_AS_NODE",
    "ELECTRON_RENDERER_URL",
    "NODE_OPTIONS",
    "STEAM_COMPAT_CLIENT_INSTALL_PATH",
    "STEAM_RUNTIME",
    "LD_PRELOAD",
  ])
    delete env[key];
  report.environment = {
    hostRunAsNode: process.env.ELECTRON_RUN_AS_NODE ?? null,
    childRunAsNode: env.ELECTRON_RUN_AS_NODE ?? null,
    isolated: temp,
    offlineResolver: "MAP * ~NOTFOUND",
  };

  const launcher = path.join(temp, "qa-launch.mjs");
  await fs.writeFile(
    launcher,
    [
      "import { app, ipcMain, dialog } from 'electron';",
      "import fs from 'node:fs';",
      "const record = row => fs.appendFileSync(process.env.FREESTEAM_QA_LOG, JSON.stringify({ at: Date.now(), ...row }) + '\\n');",
      "const handle = ipcMain.handle.bind(ipcMain);",
      "const fixtures = { 'discover:get-featured-feed': () => ({ top_sellers: [], new_releases: [], specials: [], coming_soon: [] }), 'discover:search-store': () => [], 'discover:get-game-detail': (_e, id) => ({ app_id: id, name: 'App ' + id, header_url: '', short_description: 'QA fixture', release_date: '', dlcs: [] }) };",
      "const destructive = /^(?:packages:(?:import-local|export-game|batch-export-games)|library:(?:uninstall|update-dlcs|complete-dlcs)|tasks:(?:install-game|batch-install-games)|backends:(?:restart-steam|install-or-update)|system:open-external-url)$/;",
      "ipcMain.handle = (channel, listener) => handle(channel, async (event, ...args) => { record({ channel, phase: 'call', args, authority: fixtures[channel] ? 'runtime-fixture' : 'real-ipc' }); if (destructive.test(channel)) throw new Error('QA blocked destructive operation: ' + channel); try { const result = await (fixtures[channel] || listener)(event, ...args); record({ channel, phase: 'result', result: channel === 'library:scan' ? { count: result.length } : result }); return result; } catch (error) { record({ channel, phase: 'error', error: String(error) }); throw error; } });",
      "dialog.showOpenDialog = async (...args) => { record({ channel: 'qa:dialog', options: args.at(-1), authority: 'runtime-fixture' }); return { canceled: false, filePaths: [process.env.FREESTEAM_QA_PICK] }; };",
      `app.setPath("userData", ${JSON.stringify(dirs["user-data"])});`,
      `await import(${JSON.stringify(pathToFileURL(path.join(root, "out/main/index.js")).href)});`,
    ].join("\n"),
  );
  const child = spawn(
    path.join(root, "node_modules/electron/dist/electron"),
    [
      launcher,
      "--remote-debugging-port=0",
      "--remote-debugging-address=127.0.0.1",
      `--user-data-dir=${dirs["user-data"]}`,
      "--host-resolver-rules=MAP * ~NOTFOUND",
    ],
    { cwd: temp, env, stdio: ["ignore", "pipe", "pipe"] },
  );
  let childClosed = false,
    stdout = "",
    stderr = "";
  const closed = new Promise((resolve) => {
    child.once("close", (code, signal) => {
      childClosed = true;
      resolve({ code, signal });
    });
    child.once("error", (error) => resolve({ error: String(error) }));
  });
  child.stdout.on("data", (data) => {
    stdout += data.toString();
  });
  child.stderr.on("data", (data) => {
    stderr += data.toString();
  });

  async function rows() {
    const text = await fs.readFile(log, "utf8").catch(() => "");
    return text
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  }

  return {
    temp,
    dirs,
    log,
    luaDir,
    env,
    child,
    closed,
    rows,
    get childClosed() {
      return childClosed;
    },
    get stdout() {
      return stdout;
    },
    get stderr() {
      return stderr;
    },
  };
}
