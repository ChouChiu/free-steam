import { expect, test } from "bun:test";
import { createLimiter } from "@shared/main/concurrency.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import { createSteamEnvironment } from "@shared/steam/detect.ts";
import type { AppConfig, TaskItem } from "@shared/types/index.ts";
import { createTaskService, type TaskServiceDeps } from "./service.ts";
import { TaskStore } from "./store.ts";

function fixture(overrides: Partial<TaskServiceDeps> = {}) {
  const store = new TaskStore({
    pruneTaskHistory: () => {},
    listTaskHistory: () => [],
  });
  const config: AppConfig = {
    active_backend: "manual_export",
    steam_path_override: null,
    greenluma_dir: null,
    export_dir: null,
    proxy_url: null,
    github_mirror: null,
    github_token: null,
    language: "zh-cn",
    dark_theme: true,
    sources: [],
  };
  const updates: TaskItem[] = [];
  const cleared: TaskItem[][] = [];
  const persisted: string[] = [];
  const running: Promise<unknown>[] = [];
  const actions: string[] = [];
  const limit = createLimiter(4);
  const service = createTaskService({
    taskStore: store,
    tasksRepo: {
      upsertTaskHistory: (row) => {
        persisted.push(row.id);
      },
    },
    installLimit: (fn) => {
      const work = limit(fn);
      running.push(work);
      return work;
    },
    configRef: () => config,
    steamEnv: () => createSteamEnvironment("", false),
    fetchBundle: async (_config, appId, sourceId, progress) => {
      progress("source progress");
      return bundle(appId, sourceId);
    },
    installToBackend: async (_env, cfg, payload) => {
      actions.push(`install:${cfg.active_backend}:${payload.dlc_ids.join()}`);
      return { app_id: payload.app_id, files_written: 2, message: "installed" };
    },
    recordInstall: (row) => {
      actions.push(`record:${row.source_id}:${row.manifest_summary_json}`);
    },
    emitTaskUpdated: (task) => {
      updates.push(task);
    },
    emitTasksCleared: (remaining) => {
      cleared.push(remaining);
    },
    emitLibraryUpdated: () => {
      actions.push("library");
    },
    ...overrides,
  });
  return { service, config, updates, cleared, persisted, running, actions };
}

function bundle(appId: number, sourceId: string | null): ManifestBundle {
  return {
    app_id: appId,
    source_id: sourceId ?? "auto-result",
    dlc_ids: [80],
    depots: [
      {
        depot_id: 10,
        manifest_id: "101",
        decryption_key: null,
        manifest_filename: null,
        manifest_bytes: null,
      },
    ],
    tokens: [],
  };
}

test("queues a detached snapshot and records installation using the active run configuration", async () => {
  const { service, config, updates, running, persisted, actions } = fixture();
  const queued = service.enqueue(42, "Game", "update", "auto", [90]);
  expect(queued).toMatchObject({
    status: "pending",
    stage: "queued",
    progress: 0.05,
    preferred_source_id: null,
  });
  config.active_backend = "lua_plugin";
  await Promise.all(running);
  expect(queued.status).toBe("pending");
  expect([...new Set(updates.map((task) => task.stage))]).toEqual([
    "queued",
    "fetching_manifest",
    "writing_backend",
    "completed",
  ]);
  expect(updates.at(-1)).toMatchObject({
    status: "succeeded",
    progress: 1,
    message: "[42] installed (2 files)",
  });
  expect(persisted).toEqual([queued.id]);
  expect(actions).toEqual([
    "install:lua_plugin:90",
    'record:auto-result:[[10,"101"]]',
    "library",
  ]);
});

test("limits running jobs, preserves the source on retry, and clears finished entries only", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markFourRunning!: () => void;
  const fourRunning = new Promise<void>((resolve) => {
    markFourRunning = resolve;
  });
  const sources: (string | null)[] = [];
  const { service, running, cleared, actions, persisted } = fixture({
    async fetchBundle(_cfg, appId, sourceId) {
      sources.push(sourceId);
      if (sourceId === "bad") throw new Error("source unavailable");
      if (sources.length === 6) markFourRunning();
      await gate;
      return bundle(appId, sourceId);
    },
  });
  const failed = service.enqueue(42, "Game", "install", "bad", [90]);
  await Promise.all(running);
  expect(service.list()[0]).toMatchObject({
    status: "failed",
    stage: "failed",
    message: "source unavailable",
  });
  expect(actions).toEqual([]);
  const same = service.retry(failed.id, false);
  const fallback = service.retry(failed.id, true);
  expect(same).toMatchObject({ preferred_source_id: "bad", dlc_ids: [90] });
  expect(fallback).toMatchObject({ preferred_source_id: null, dlc_ids: [90] });
  await running[1];
  for (let appId = 43; appId <= 46; appId++)
    service.enqueue(appId, "Game", "install", undefined, []);
  await fourRunning;
  expect(sources).toEqual(["bad", "bad", null, null, null, null]);
  const remaining = service.clearFinished();
  expect(remaining.filter((task) => task.status === "running")).toHaveLength(4);
  expect(remaining.filter((task) => task.status === "pending")).toHaveLength(1);
  expect(cleared).toEqual([remaining]);
  expect(persisted).toEqual([failed.id, same.id]);
  release();
  await Promise.all(running);
  expect(service.list().every((task) => task.status === "succeeded")).toBe(
    true,
  );
});

test("throttles same-stage progress but publishes stage changes and terminal states immediately", async () => {
  const originalNow = Date.now;
  let now = 1000;
  Date.now = () => now;
  try {
    const { service, updates, running } = fixture({
      async fetchBundle(_config, appId, sourceId, progress) {
        progress("same tick");
        now += 79;
        progress("79 ms");
        expect(service.list()[0]?.message).toBe("79 ms");
        expect(updates.map((task) => task.message)).toEqual(["", ""]);
        now += 1;
        progress("80 ms");
        now += 1;
        progress("81 ms");
        if (sourceId === "fail") throw new Error("fetch failed");
        return bundle(appId, sourceId);
      },
    });
    const queued = service.enqueue(42, "Game", "update", "auto", []);
    await Promise.all(running);
    expect(updates.map(({ stage, message }) => [stage, message])).toEqual([
      ["queued", ""],
      ["fetching_manifest", ""],
      ["fetching_manifest", "80 ms"],
      ["writing_backend", "auto-result · 1 depots"],
      ["completed", "[42] installed (2 files)"],
    ]);
    expect(updates.at(-1)).toMatchObject({
      id: queued.id,
      status: "succeeded",
    });
    updates.length = 0;
    const failed = service.enqueue(43, "Game", "update", "fail", []);
    await Promise.all(running);
    expect(updates.map(({ stage, message }) => [stage, message])).toEqual([
      ["queued", ""],
      ["fetching_manifest", ""],
      ["fetching_manifest", "80 ms"],
      ["failed", "fetch failed"],
    ]);
    expect(updates.at(-1)).toMatchObject({ id: failed.id, status: "failed" });
  } finally {
    Date.now = originalNow;
  }
});

test("warns on record and history write failures without changing the task outcome", async () => {
  const recordError = new Error("install record unavailable");
  const historyError = new Error("history unavailable");
  const originalWarn = console.warn;
  const warnings: unknown[][] = [];
  console.warn = (...args: unknown[]) => {
    warnings.push(args);
  };
  try {
    const { service, updates, actions, running } = fixture({
      async fetchBundle(_config, appId, sourceId) {
        if (sourceId === "fail") throw new Error("fetch failed");
        return bundle(appId, sourceId);
      },
      recordInstall() {
        throw recordError;
      },
      tasksRepo: {
        upsertTaskHistory() {
          throw historyError;
        },
      },
    });
    const succeeded = service.enqueue(42, "Game", "update", "auto", []);
    await Promise.all(running);
    const failed = service.enqueue(43, "Game", "update", "fail", []);
    await Promise.all(running);
    expect(warnings).toEqual([
      ["[installer] Failed to record install for 42:", recordError],
      [`[installer] Failed to persist task ${succeeded.id}:`, historyError],
      [`[installer] Failed to persist task ${failed.id}:`, historyError],
    ]);
    expect(
      updates.find(
        (task) => task.id === succeeded.id && task.stage === "completed",
      ),
    ).toMatchObject({
      status: "succeeded",
      progress: 1,
      message: "[42] installed (2 files)",
    });
    expect(updates.at(-1)).toMatchObject({
      id: failed.id,
      status: "failed",
      message: "fetch failed",
    });
    expect(actions).toEqual(["install:manual_export:80", "library"]);
  } finally {
    console.warn = originalWarn;
  }
});
