import fs from "node:fs/promises";
import path from "node:path";

export function createUiActions(page, { t, images, out, report, assert }) {
  const quoted = JSON.stringify;
  const helpers =
    "window.__qaVisible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[inert]'); }; window.__qaName = el => { if (el.getAttribute('aria-label')) return el.getAttribute('aria-label'); const clone = el.cloneNode(true); clone.querySelectorAll('[aria-hidden=true]').forEach(node => node.remove()); return clone.textContent.trim(); }; true";
  const button = (name, scope = "") =>
    `Array.from(document.querySelectorAll(${quoted(`${scope}button, ${scope}[role=button]`)})).find(el => window.__qaVisible(el) && window.__qaName(el) === ${quoted(name)})`;
  const field = (label) =>
    `(() => { const label = Array.from(document.querySelectorAll("label")).find(el => el.textContent.trim() === ${quoted(label)}); return label ? document.getElementById(label.htmlFor) : Array.from(document.querySelectorAll("input")).find(el => el.getAttribute("aria-label") === ${quoted(label)}); })()`;
  async function clickExpr(expression) {
    await page.eval("new Promise(resolve => setTimeout(resolve, 180))");
    const p = await page.eval(
      `(() => { const el = (${expression}); if (!el) throw new Error("Missing interactive element"); if (el.getBoundingClientRect().top < 0 || el.getBoundingClientRect().bottom > innerHeight) el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return { x, y, name: window.__qaName(el), hit: el.contains(document.elementFromPoint(x, y)) }; })()`,
    );
    assert(p.hit, "Pointer target covered", p);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
      await page.call("Input.dispatchMouseEvent", {
        type,
        x: p.x,
        y: p.y,
        ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }),
      });
    return p;
  }
  const click = (name, scope) => clickExpr(button(name, scope));
  async function fill(label, value) {
    await clickExpr(field(label));
    await page.call("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "a",
      code: "KeyA",
      modifiers: 2,
      windowsVirtualKeyCode: 65,
    });
    await page.call("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "a",
      code: "KeyA",
      modifiers: 2,
      windowsVirtualKeyCode: 65,
    });
    await page.call("Input.insertText", { text: value });
  }
  async function pressEscape() {
    for (const type of ["keyDown", "keyUp"])
      await page.call("Input.dispatchKeyEvent", {
        type,
        key: "Escape",
        code: "Escape",
        windowsVirtualKeyCode: 27,
      });
  }
  async function navigate(key, title = key) {
    await click(t[key]);
    await page.wait(
      `Array.from(document.querySelectorAll("#main-content h3")).some(el => el.textContent.trim() === ${quoted(t[title])})`,
    );
    return page.eval(
      '({ title: document.querySelector("#main-content h3")?.textContent, mainTextLength: document.querySelector("#main-content")?.innerText.length })',
    );
  }
  async function shot(name) {
    if (!images) return;
    const r = await page.call("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    const file = path.join(out, `${name}.png`);
    await fs.writeFile(file, Buffer.from(r.data, "base64"));
    report.screenshots.push(file);
  }
  const dialog = "document.querySelector('[role=dialog][aria-modal=true]')";
  async function closeModal() {
    if (await page.eval(`!!(${dialog})`)) {
      await pressEscape();
      await page.wait("!document.querySelector('[role=dialog]')");
    }
  }
  const radioLabel = (value) =>
    `(() => { const el = Array.from(document.querySelectorAll("input[type=radio]")).find(el => el.value === ${quoted(value)}); return el && Array.from(document.querySelectorAll("label")).find(label => label.htmlFor === el.id); })()`;
  async function exitFrames(bodyText) {
    assert(await page.eval(`!!(${dialog})`), "No dialog to test exit");
    await page.eval(
      `window.__qaFrames = []; window.__qaStop = false; const sample = () => { const d = document.querySelector("[role=dialog]"); window.__qaFrames.push({ exists: !!d, body: !!d && d.innerText.includes(${quoted(bodyText)}) }); if (!window.__qaStop) requestAnimationFrame(sample); }; requestAnimationFrame(sample); true`,
    );
    await pressEscape();
    await page.wait("!document.querySelector('[role=dialog]')");
    const frames = await page.eval("window.__qaStop = true; window.__qaFrames");
    assert(
      !frames.some((frame) => frame.exists && !frame.body),
      "Body disappears before exit completes",
      frames,
    );
    return { frames };
  }
  async function rapidReopen(trigger, bodyText) {
    await closeModal();
    await click(trigger);
    await page.wait(`!!(${dialog})`);
    await page.eval(
      `(() => { const close = Array.from(document.querySelectorAll("[role=dialog] button")).find(el => window.__qaName(el) === ${quoted(t.pkgClose)} || el.getAttribute("aria-label") === "Close modal"); const open = Array.from(document.querySelectorAll("button")).find(el => !el.closest("[role=dialog]") && window.__qaName(el) === ${quoted(trigger)}); if (!close || !open) throw new Error("HARNESS: rapid reopen requires accessible Close button; baseline default close lacks label"); close.click(); setTimeout(() => open.click(), 30); return true; })()`,
    );
    await page.wait(`(${dialog})?.innerText.includes(${quoted(bodyText)})`);
    await page.eval("new Promise(resolve => setTimeout(resolve, 380))");
    const text = await page.eval(`(${dialog})?.innerText`);
    assert(text?.includes(bodyText), "Stale exit clears latest wizard", text);
    await closeModal();
    return { text, syntheticReopen: true };
  }

  return {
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
  };
}
