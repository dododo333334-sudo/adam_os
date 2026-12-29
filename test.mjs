import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
const url = "http://localhost:3000/adam_os/";
for (const [width, height] of [
  [360, 800],
  [390, 844],
  [1440, 900],
  [430, 932],
  [768, 1024],
]) {
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: width < 1000,
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(3500);
  p.on("pageerror", console.error);
  await p.goto(url);
  for (const colorScheme of ["light", "dark"]) {
    await p.emulateMedia({ colorScheme });
    for (const i of [0, 1, 3]) {
      await p.locator("nav button").nth(i).click();
      await p.waitForFunction(
        (d) => document.documentElement.classList.contains("dark") === d,
        colorScheme === "dark",
      );
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (i === 0) {
        assert.equal(await p.locator(".folder").count(), 7);
        assert.equal(await p.locator("main .row,main .quick").count(), 0);
        const health = p.getByRole("button", { name: "健康管理" });
        await health.click();
        const dialog = p.getByRole("dialog", { name: "健康管理" });
        await dialog.getByText("健身紀錄").waitFor();
        assert.equal(await dialog.locator(".row").count(), 3);
        if (width === 390)
          await p.screenshot({ path: "shots/tools-" + colorScheme + ".png" });
        await p.keyboard.press("Escape");
        await p.waitForFunction(
          () => document.activeElement?.textContent === "健康管理",
        );
        await p.getByRole("button", { name: "財務管理" }).click();
        await p.getByRole("link", { name: "財務中心" }).waitFor();
        await p.getByLabel("關閉").click();
        await dialog.waitFor({ state: "hidden" });
      }
      if (i === 1) {
        const tabs = p.locator(".tabs button");
        assert(
          await tabs.evaluateAll((buttons) =>
            buttons.every(
              (b) => b.scrollWidth <= b.clientWidth && b.clientHeight >= 44,
            ),
          ),
        );
        const last = tabs.last();
        await last.click();
        assert.equal(await last.getAttribute("aria-pressed"), "true");
        assert(
          await last.evaluate((b) => {
            const r = b.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth;
          }),
        );
        assert.equal(await p.locator(".catalog .category").count(), 1);
        await tabs.first().focus();
        await p.keyboard.press("Enter");
        assert.equal(await tabs.first().getAttribute("aria-pressed"), "true");
      }
      await p.screenshot({
        path:
          "shots/" +
          width +
          "-" +
          colorScheme +
          "-" +
          ["home", "tools", "", "settings"][i] +
          ".png",
      });
    }
  }
  console.log(width, "ok");
  await p.close();
}
const p = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});
p.setDefaultTimeout(3500);
const click = (t) => p.getByText(t, { exact: true }).first().click();
const nav = (i) => p.locator("nav button").nth(i).click();
const state = () =>
  p.evaluate(() => JSON.parse(localStorage.getItem("adam-os.v1")));
p.on("dialog", (d) => d.accept());
await p.goto(url);
await nav(1);
await click("新增");
await p.getByLabel("工具名稱").fill("測試工具");
const link = p.getByPlaceholder(/https/);
await link.fill("javascript:alert(1)");
assert(await p.getByText("儲存").isDisabled());
await link.fill("https://example.org/");
await click("收藏至常用工具");
await click("儲存");
await p.reload();
await nav(2);
await p.locator("input").fill("測試");
assert.equal(
  await p.locator("a.row").getAttribute("href"),
  "https://example.org/",
);
await p.locator(".pen").click();
await click("隱藏工具");
await click("儲存");
assert.equal(await p.locator(".row").count(), 0);
await nav(3);
await click("深色");
await click("管理分類");
const handles = p.getByLabel("拖曳排序");
const box = await handles.first().boundingBox();
const session = await p.context().newCDPSession(p);
for (let i = 0; i <= 9; i++) {
  await session.send("Input.dispatchTouchEvent", {
    type: i === 0 ? "touchStart" : i === 9 ? "touchEnd" : "touchMove",
    touchPoints: i === 9 ? [] : [{ x: box.x + 18, y: box.y + 18 + i * 7 }],
  });
  await p.waitForTimeout(35);
}
assert.equal((await state()).groups[0].name, "財務管理");
await click("新增分類");
await p.getByLabel("分類名稱").fill("測試分類");
await click("儲存");
await p.getByRole("dialog").getByText("測試分類").click();
await click("刪除");
await p.getByLabel("關閉").click();
const before = await state();
assert.equal(before.groups.length, 7);
assert.equal(before.tools.length, 24);
assert.equal(before.favorites.length, 6);
const download = p.waitForEvent("download");
await click("匯出 JSON 備份");
const path = await (await download).path();
await click("還原預設設定");
assert.equal((await state()).tools.length, 23);
await p.locator("#file").setInputFiles(path);
await p.waitForFunction(() =>
  document.documentElement.classList.contains("dark"),
);
assert.deepEqual(await state(), before);
await p.reload();
await p.waitForSelector("html.dark");
await p.evaluate(async () => {
  await navigator.serviceWorker.ready;
});
await p.context().setOffline(true);
await p.reload();
await p.getByRole("heading", { name: "設定", exact: true }).waitFor();
await nav(0);
await p.locator(".folders").waitFor();
assert.equal(
  await p.evaluate(async () => (await navigator.serviceWorker.ready).scope),
  url,
);
assert(await p.locator(".brand img").evaluate((img) => img.naturalWidth > 0));
const manifest = await p.evaluate(async () =>
  (await fetch("manifest.webmanifest")).json(),
);
for (const entry of [manifest.scope, manifest.start_url])
  assert.equal(new URL(entry, url).href, url);
for (const { src } of manifest.icons) {
  assert(new URL(src, url).href.startsWith(url));
  await p.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
  }, src);
}
for (const [i, route] of ["", "#/tools", "#/search", "#/settings"].entries()) {
  await p.goto(url + route);
  await p.reload();
  await p.locator("nav button.active").waitFor();
  assert(
    await p
      .locator("nav button")
      .nth(i)
      .evaluate((el) => el.classList.contains("active")),
  );
}
console.log("CRUD, search, touch, storage, themes, backup, offline OK");
if (process.env.DEMO) {
  const demo = await browser.newPage();
  await demo.setContent(
    (await import("node:fs")).readFileSync("../Adam-OS.html", "utf8"),
  );
  await demo.locator(".folders").waitFor({ timeout: 3000 });
  console.log("demo OK");
}
await browser.close();
