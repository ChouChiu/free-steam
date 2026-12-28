import fs from "node:fs/promises";
import path from "node:path";

export async function runScenarios({
  page,
  dirs,
  temp,
  luaDir,
  env,
  t,
  assert,
  check,
  poll,
  rows,
  quoted,
  helpers,
  button,
  field,
  clickExpr,
  click,
  fill,
  pressEscape,
  navigate,
  shot,
  dialog,
  closeModal,
  radioLabel,
  exitFrames,
  rapidReopen,
}) {
  const seed = {
    steam_path_override: dirs.steam,
    greenluma_dir: "",
    export_dir: path.join(temp, "exports"),
    proxy_url: "",
    github_mirror: "",
    github_token: "",
    dark_theme: true,
    language: "en-us",
  };
  await page.eval(`window.api.settings.save(${quoted(seed)})`);
  await page.call("Page.reload");
  await page.wait(
    'window.api?.settings?.get && document.querySelector("#main-content h3")?.textContent === "Library"',
  );
  await page.eval(helpers);
  await check(
    "empty library and Steam isolation use real IPC",
    async () => {
      const count = await page.eval(
        "window.api.library.scan().then(items => items.length)",
      );
      const steam = await page.eval(
        "window.api.backends.getSteamEnvironment()",
      );
      assert(
        count === 0 && steam.root_dir === dirs.steam,
        "Isolation mismatch",
        { count, steamRoot: steam.root_dir },
      );
      return { count, steamRoot: steam.root_dir, authority: "real-ipc" };
    },
    "fixture-validation",
  );
  for (const [key, title] of [
    ["navLibrary", "navLibrary"],
    ["navDiscover", "navDiscover"],
    ["navTasks", "tasksTitle"],
    ["navSources", "sourcesTitle"],
    ["navBackends", "backendsTitle"],
    ["navSettings", "settingsTitle"],
  ])
    await check(`navigate ${t[key]}`, () => navigate(key, title));
  await shot("dark-settings-1240x780");
  await check("one-field edit exposes Save Settings", async () => {
    await fill(t.settingsExportDir, path.join(temp, "exports-edited"));
    await page.wait(`!!(${button(t.settingsSave)})`);
    return { saveVisible: true };
  });
  await check("Portal submit has actual form ownership", async () => {
    const evidence = await page.eval(
      `(() => { const el = (${button(t.settingsSave)}); return { type: el?.type, owner: el?.form?.id || null, formAttribute: el?.getAttribute("form"), insideForm: !!el?.closest("form") }; })()`,
    );
    assert(
      evidence.owner || evidence.insideForm,
      "Save button lacks HTML form owner",
      evidence,
    );
    return evidence;
  });
  await check(
    "one-field Save reaches real IPC and persists only one setting",
    async () => {
      const before = await page.eval("window.api.settings.get()");
      const n = (await rows()).filter(
        (r) => r.phase === "call" && r.channel === "settings:save",
      ).length;
      await click(t.settingsSave);
      await poll(
        async () =>
          (await rows()).filter(
            (r) => r.phase === "call" && r.channel === "settings:save",
          ).length > n,
        2200,
      );
      const after = await page.eval("window.api.settings.get()");
      const changes = Object.keys(before).filter(
        (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
      );
      assert(
        after.export_dir === path.join(temp, "exports-edited") &&
          JSON.stringify(changes) === '["export_dir"]',
        "Wrong persisted settings",
        { changes, exportDir: after.export_dir },
      );
      return { changes, authority: "real-ipc" };
    },
  );
  await navigate("navLibrary");
  await navigate("navSettings", "settingsTitle");
  await check(
    "Browse right-section pointer reaches original system IPC",
    async () => {
      const expr = `${button(`${t.settingsBrowseDir}: ${t.settingsExportDir}`)} || (() => { const input = (${field(t.settingsExportDir)}); return input?.parentElement?.querySelector("button"); })()`;
      const evidence = await page.eval(
        `(() => { const el = (${expr}); return { label: el?.getAttribute("aria-label"), parentPointerEvents: el ? getComputedStyle(el.parentElement).pointerEvents : null }; })()`,
      );
      const n = (await rows()).filter(
        (r) => r.channel === "system:open-dialog" && r.phase === "call",
      ).length;
      await clickExpr(expr);
      await poll(
        async () =>
          (await rows()).filter(
            (r) => r.channel === "system:open-dialog" && r.phase === "call",
          ).length > n,
        1600,
      );
      await page.wait(
        `(${field(t.settingsExportDir)})?.value === ${quoted(env.FREESTEAM_QA_PICK)}`,
      );
      return {
        ...evidence,
        authority: "real system IPC; native dialog response fixture",
      };
    },
  );
  await navigate("navLibrary");
  await check("Clear search receives pointer and restores focus", async () => {
    await fill(t.libSearchPlaceholder, "qa-no-match");
    await page.wait(`!!(${button(t.ariaClearSearch)})`);
    await click(t.ariaClearSearch);
    return page.wait(
      `(() => { const input = (${field(t.libSearchPlaceholder)}); return input?.value === "" && document.activeElement === input ? { cleared: true, focused: true } : null; })()`,
    );
  });
  await check(
    "import dialog is labelled and contains wizard body",
    async () => {
      await click(t.actionImport);
      await page.wait(`!!(${dialog})`);
      const evidence = await page.eval(
        `(() => { const el = (${dialog}); return { title: document.getElementById(el?.getAttribute("aria-labelledby"))?.textContent, pickFile: !!(${button(t.pkgPickFile, "[role=dialog] ")}), textLength: el?.innerText.length }; })()`,
      );
      assert(
        evidence.title === t.pkgWizardTitleImport && evidence.pickFile,
        "Import dialog missing labelled content",
        evidence,
      );
      return evidence;
    },
  );
  await shot("dark-import-1240x780");
  await check("import exit retains body through animation", () =>
    exitFrames(t.pkgPickFile),
  );
  await check("import rapid reopen retains newest body", () =>
    rapidReopen(t.actionImport, t.pkgPickFile),
  );
  await closeModal();
  await check(
    "seed 240 isolated Lua files scanned via real IPC",
    async () => {
      for (let i = 0; i < 240; i++)
        await fs.writeFile(
          path.join(luaDir, `${990000 + i}.lua`),
          `addappid(${990000 + i})
`,
        );
      const count = await page.eval(
        "window.api.library.scan().then(items => items.length)",
      );
      assert(count === 240, "Fixture library count", count);
      await page.call("Page.reload");
      await page.wait(
        'window.api?.library?.scan && document.querySelector("#main-content h3")',
      );
      await page.eval(helpers);
      return { count, authority: "real-ipc" };
    },
    "fixture-validation",
  );
  await check(
    "virtual list scrolling keeps bounded unique stable rows",
    async () => {
      await clickExpr(radioLabel("list"));
      await page.wait(
        "document.querySelectorAll('[aria-label*=AppID]:is(button,[role=button])').length > 0",
      );
      const snapshot = () =>
        page.eval(
          "Array.from(document.querySelectorAll('[aria-label*=AppID]:is(button,[role=button])')).map(el => ({ label: el.getAttribute('aria-label'), y: Math.round(el.getBoundingClientRect().y) }))",
        );
      const before = await snapshot();
      const viewport =
        "Array.from(document.querySelectorAll('#main-content div')).find(el => getComputedStyle(el).overflowY === 'scroll' && el.scrollHeight > el.clientHeight)";
      await page.eval(`(${viewport}).scrollTop = 3000`);
      await page.wait(
        `Array.from(document.querySelectorAll("[aria-label*=AppID]:is(button,[role=button])")).some(el => !${quoted(before.map((row) => row.label))}.includes(el.getAttribute("aria-label")))`,
      );
      const middle = await snapshot();
      assert(
        middle.length > 0 &&
          middle.length < 60 &&
          new Set(middle.map((row) => row.label)).size === middle.length,
        "Unbounded/duplicate virtual rows",
        middle,
      );
      await page.eval(`(${viewport}).scrollTop = 0`);
      await page.wait(
        `document.querySelector("[aria-label*=AppID]:is(button,[role=button])")?.getAttribute("aria-label") === ${quoted(before[0].label)}`,
      );
      const after = await snapshot();
      assert(Math.abs(before[0].y - after[0].y) <= 2, "Row position drift", {
        before: before[0],
        after: after[0],
      });
      return { before, middle, after };
    },
  );
  await check(
    "same-column grid resize updates virtual row spacing",
    async () => {
      await clickExpr(radioLabel("grid"));
      const gridSnapshot =
        "(() => { const button = document.querySelector('button[data-library-item]'); const grid = button?.parentElement.parentElement; if (!grid || getComputedStyle(grid).display !== 'grid') return null; const row = grid.parentElement; const next = row.nextElementSibling; const a = row.getBoundingClientRect(); const b = next?.getBoundingClientRect(); return { columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length, width: grid.getBoundingClientRect().width, height: a.height, stride: b ? b.top - a.top : 0, gap: b ? b.top - a.bottom : -1 }; })()";
      await page.wait(gridSnapshot);
      const before = await page.eval(gridSnapshot);
      await page.call("Emulation.setDeviceMetricsOverride", {
        width: 1300,
        height: 780,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await page.wait(`(${gridSnapshot})?.width > ${before.width + 20}`);
      await page.eval(
        "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
      );
      const after = await page.eval(gridSnapshot);
      assert(
        before.columns === after.columns &&
          Math.abs(after.stride - before.stride) > 2 &&
          after.gap >= -1,
        "Grid spacing stale or overlapping after same-column resize",
        { before, after },
      );
      await page.call("Emulation.setDeviceMetricsOverride", {
        width: 1240,
        height: 780,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await clickExpr(radioLabel("list"));
      return { before, after };
    },
  );
  await check("row cover-region pointer selects its game", async () => {
    await clickExpr(radioLabel("list"));
    await page.wait(
      "document.querySelector('button[data-library-item=\"990000\"]')",
    );
    const point = await page.eval(
      "(() => { const trigger = document.querySelector('button[data-library-item=\"990000\"]'); const r = trigger.getBoundingClientRect(); const x = r.left + 54, y = r.top + r.height / 2; return { x, y, hit: document.elementFromPoint(x, y)?.closest('[data-library-item]')?.dataset.libraryItem }; })()",
    );
    assert(point.hit === "990000", "Cover pointer misses row trigger", point);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
      await page.call("Input.dispatchMouseEvent", {
        type,
        x: point.x,
        y: point.y,
        ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }),
      });
    await page.wait(
      "document.querySelector('button[data-library-item=\"990000\"]')?.getAttribute('aria-pressed') === 'true'",
    );
    await pressEscape();
    return point;
  });
  await check(
    "keyboard focus crosses initial virtual list window",
    async () => {
      await page.call("Emulation.setDeviceMetricsOverride", {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await navigate("navSettings", "settingsTitle");
      await navigate("navLibrary");
      await clickExpr(radioLabel("list"));
      await page.wait(
        "document.querySelector('button[data-library-item=\"990000\"]')",
      );
      const initial = await page.eval(
        "Array.from(document.querySelectorAll('button[data-library-item]')).map(el => Number(el.dataset.libraryItem))",
      );
      const targetId = Math.max(...initial) + 2;
      await page.eval(
        "document.querySelector('button[data-library-item=\"990000\"]').focus(); true",
      );
      for (let id = 990001; id <= targetId; id++) {
        for (const type of ["keyDown", "keyUp"])
          await page.call("Input.dispatchKeyEvent", {
            type,
            key: "ArrowDown",
            code: "ArrowDown",
            windowsVirtualKeyCode: 40,
          });
        await page.wait(
          `document.activeElement?.getAttribute("data-library-item") === "${id}"`,
          2200,
        );
      }
      const evidence = await page.eval(
        "(() => { const el = document.activeElement; const r = el.getBoundingClientRect(); const viewport = Array.from(document.querySelectorAll('#main-content div')).find(node => getComputedStyle(node).overflowY === 'scroll' && node.scrollHeight > node.clientHeight); const v = viewport.getBoundingClientRect(); return { focused: Number(el.dataset.libraryItem), scrollTop: viewport.scrollTop, visible: r.top >= v.top - 1 && r.bottom <= v.bottom + 1 }; })()",
      );
      assert(
        evidence.focused === targetId &&
          evidence.scrollTop > 0 &&
          evidence.visible,
        "Keyboard focus not revealed beyond initial window",
        { initial, targetId, ...evidence },
      );
      await pressEscape();
      await page.call("Emulation.setDeviceMetricsOverride", {
        width: 1240,
        height: 780,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await navigate("navSettings", "settingsTitle");
      await navigate("navLibrary");
      await clickExpr(radioLabel("list"));
      return { initial, targetId, ...evidence };
    },
  );
  await shot("dark-library-list-1240x780");
  const exportName = `${t.libQuickExport}: App 990000`;
  await check("export wizard opens without package write", async () => {
    await page.eval(
      `(() => { const el = (${button(exportName)}); const trigger = el.closest("[role=button]") || el.parentElement.parentElement.parentElement.querySelector("button[data-library-item]"); trigger?.focus(); return true; })()`,
    );
    const selectedBefore = await page.eval(
      'Array.from(document.querySelectorAll("[data-library-item][aria-pressed=true]")).map(el => el.dataset.libraryItem)',
    );
    await click(exportName);
    await page.wait(`!!(${dialog})`);
    const selectedAfter = await page.eval(
      'Array.from(document.querySelectorAll("[data-library-item][aria-pressed=true]")).map(el => el.dataset.libraryItem)',
    );
    assert(
      JSON.stringify(selectedBefore) === JSON.stringify(selectedAfter),
      "Quick Export also selected underlying row",
      { selectedBefore, selectedAfter },
    );
    const text = await page.eval(`(${dialog}).innerText`);
    assert(
      text.includes(t.pkgWizardTitleExport) && text.includes("990000"),
      "Export content missing",
      text,
    );
    return { text, packageWriteInvoked: false };
  });
  await shot("dark-export-1240x780");
  await check("export exit retains body through animation", () =>
    exitFrames("990000"),
  );
  await check("export rapid reopen retains newest body", () =>
    rapidReopen(exportName, "990000"),
  );
  await closeModal();
  await check("modal Escape leaves background inspector open", async () => {
    await clickExpr(
      "document.querySelector('[aria-label*=AppID]:is(button,[role=button])')",
    );
    const inspector = `Array.from(document.querySelectorAll("[aria-label]")).filter(el => el.getAttribute("aria-label") === ${quoted(t.ariaGameInspector)}).some(el => el.innerText.includes("990000"))`;
    await page.wait(inspector);
    await click(t.actionImport);
    await page.wait(`!!(${dialog})`);
    await pressEscape();
    await page.wait("!document.querySelector('[role=dialog]')");
    assert(
      await page.eval(inspector),
      "Modal Escape closed background inspector",
    );
    await pressEscape();
    return { inspectorRetained: true };
  });
  await closeModal();
  for (const [width, height] of [
    [1440, 900],
    [960, 620],
    [390, 844],
  ])
    await check(`viewport ${width}x${height}`, async () => {
      await page.call("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await page.wait('document.querySelector("#main-content h3")');
      await shot(`dark-library-${width}x${height}`);
      const evidence = await page.eval(
        '({ width: innerWidth, height: innerHeight, mainWidth: document.querySelector("#main-content").getBoundingClientRect().width, bodyWidth: document.body.scrollWidth })',
      );
      assert(
        evidence.width === width && evidence.mainWidth > 0,
        "Missing viewport",
        evidence,
      );
      return {
        ...evidence,
        emulatedViewportOnly: true,
        supplementaryPressure: width < 960,
        nativeWindowMinimum: "960x620 unchanged",
      };
    });
  await page.call("Emulation.setDeviceMetricsOverride", {
    width: 1240,
    height: 780,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await navigate("navSettings", "settingsTitle");
  await check("light theme switch persists through real IPC", async () => {
    await clickExpr(radioLabel("default"));
    await page.wait(
      "document.documentElement.getAttribute('data-mantine-color-scheme') === 'light'",
    );
    const config = await page.eval("window.api.settings.get()");
    assert(config.dark_theme === false, "Theme not persisted");
    await shot("light-settings-1240x780");
    return { darkTheme: config.dark_theme };
  });
  await navigate("navLibrary");
  await shot("light-library-1240x780");
  await click(t.actionImport);
  await page.wait(`!!(${dialog})`);
  await shot("light-import-1240x780");
  await closeModal();
  await check(
    "no destructive Steam/package IPC invoked",
    async () => {
      const calls = (await rows()).filter((r) => r.phase === "call");
      const destructive = calls.filter((r) =>
        /^(?:packages:(?:import-local|export-game|batch-export-games)|backends:(?:restart-steam|install-or-update)|tasks:(?:install-game|batch-install-games)|library:(?:uninstall|update-dlcs|complete-dlcs))$/.test(
          r.channel,
        ),
      );
      assert(!destructive.length, "Destructive IPC attempted", destructive);
      return { calls: calls.length, destructive: 0 };
    },
    "fixture-validation",
  );
}
