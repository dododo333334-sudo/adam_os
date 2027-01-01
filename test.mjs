import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
const url = "http://localhost:3000/adam_os/";
const japanURL = "https://dododo333334-sudo.github.io/japan-travel/";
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
        assert.equal(await p.getByText("生活管理").count(), 0);
        const bell = p.getByRole("button", { name: "跨中心提醒" });
        await bell.focus();
        await p.keyboard.press("Enter");
        await p.getByRole("dialog", { name: "跨中心提醒" }).waitFor();
        assert.equal(await p.getByText("尚未同步").count(), 2);
        await p.keyboard.press("Escape");
        await p.waitForFunction(() => document.activeElement?.classList.contains("reminder-bell"));
        const life = p.getByRole("button", { name: "居家管理" });
        await life.focus();
        await p.keyboard.press("Enter");
        const menu = p.getByRole("dialog", { name: "居家管理" });
        await menu.getByText("證件管理").waitFor();
        assert.deepEqual(
          await menu.locator(".row span.truncate").allTextContents(),
          [
            "居家維護",
            "家電管理",
            "智慧家庭",
            "家庭庫存",
            "證件管理",
          ],
        );
        assert(
          await menu
            .locator(".row")
            .evaluateAll((rows) =>
              rows.every(
                (row) =>
                  row.clientHeight >= 44 && row.scrollWidth <= row.clientWidth,
              ),
            ),
        );
        await p.keyboard.press("Escape");
        await menu.waitFor({ state: "hidden" });
        const travel = p.getByRole("button", { name: "旅行管理" });
        await travel.focus();
        await p.keyboard.press("Enter");
        const guides = p.getByRole("dialog", { name: "旅行管理" });
        await guides.waitFor();
        const japan = guides.getByRole("link", { name: "日本旅行手冊" });
        assert.equal(await japan.getAttribute("href"), japanURL);
        assert.equal(await japan.getAttribute("target"), "_blank");
        assert.equal(await guides.getByText("蜜月旅費").count(), 1);
        assert(await guides.locator(".row").evaluateAll((rows) =>
          rows.length === 2 && rows.every((r) => r.clientHeight >= 44 && r.scrollWidth <= r.clientWidth),
        ));
        if (width === 390 || width === 1440)
          await p.screenshot({ path: "shots/travel-" + width + "-" + colorScheme + ".png" });
        await p.keyboard.press("Escape");
        await p.waitForFunction(() => document.activeElement?.textContent === "旅行管理");
        const health = p.getByRole("button", { name: "健康管理" });
        await health.click();
        const dialog = p.getByRole("dialog", { name: "健康管理" });
        await dialog.getByRole("link", { name: "健身中心" }).waitFor();
        await dialog.getByText("飲食管理").waitFor();
        assert.equal(await dialog.locator(".row").count(), 2);
        if (width === 390)
          await p.screenshot({ path: "shots/tools-" + colorScheme + ".png" });
        await p.keyboard.press("Escape");
        await p.waitForFunction(
          () => document.activeElement?.textContent === "健康管理",
        );
        await p.getByRole("button", { name: "財務管理" }).click();
        await p.getByRole("link", { name: "財務中心" }).waitFor();
        await p.getByRole("dialog").getByText("股票分析").waitFor();
        assert.equal(
          await p.locator('[role="dialog"] .row,dialog .row').count(),
          2,
        );
        if (width === 390)
          await p.screenshot({
            path: "shots/tools-finance-" + colorScheme + ".png",
          });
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
assert.equal(before.tools.length, 23);
assert.equal(before.favorites.length, 5);
const download = p.waitForEvent("download");
await click("匯出 JSON 備份");
const path = await (await download).path();
await click("還原預設設定");
assert.equal((await state()).tools.length, 22);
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
const shortcuts = await browser.newPage({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
});
shortcuts.setDefaultTimeout(6000);
await shortcuts.goto(url + "#/search");
const queryBox = shortcuts.getByRole("searchbox");
for (const [term, href] of [
  ["名古屋", japanURL],
  ["京都", japanURL],
  ["身體健康", "#/fitness/body"],
  ["健身紀錄", "#/fitness"],
  ["個人記帳", "#/finance/analysis/transactions"],
  ["資產管理", "#/finance/accounts"],
  ["信用卡", "#/finance/accounts/cards"],
]) {
  await queryBox.fill(term);
  assert.equal(
    await shortcuts.locator(".catalog a.row").first().getAttribute("href"),
    href,
  );
}
await shortcuts
  .getByRole("button", { name: "收藏信用卡管理", exact: true })
  .click();
await queryBox.fill("預算");
await shortcuts
  .getByRole("button", { name: "收藏預算管理", exact: true })
  .click();
await shortcuts.reload();
await shortcuts.locator("nav button").nth(1).click();
await shortcuts.locator('.quick[href="#/finance/budget"]').waitFor();
await shortcuts.locator('.quick[href="#/finance/accounts/cards"]').click();
await shortcuts.waitForURL("**/#/finance/accounts/cards");
await shortcuts.reload();
await shortcuts.getByRole("heading", { level: 1, name: "帳戶管理" }).waitFor();
await shortcuts.evaluate(() => {
  const key = "adam-os.v1";
  const s = JSON.parse(localStorage.getItem(key));
  for (const t of s.tools) {
    if (["t3", "t7"].includes(t.id)) t.hidden = true;
    if (t.id === "t2") t.url = "https://example.org/body";
  }
  localStorage.setItem(key, JSON.stringify(s));
});
await shortcuts.goto(url);
await shortcuts.reload();
await shortcuts.getByRole("button", { name: "健康管理" }).click();
assert.equal(
  await shortcuts.getByRole("link", { name: "身體健康" }).getAttribute("href"),
  "https://example.org/body",
);
await shortcuts.keyboard.press("Escape");
await shortcuts.getByRole("button", { name: "財務管理" }).click();
await shortcuts.waitForURL("**/#/finance");
assert.equal(await shortcuts.getByRole("dialog").count(), 0);
await shortcuts.goBack();
await shortcuts.locator(".folders").waitFor();
await shortcuts.close();
console.log("Center shortcuts OK");
// Simulate a saved v1 menu with a private travel link and custom tools.
const lifePage = await browser.newPage({
  viewport: { width: 390, height: 844 },
});
lifePage.setDefaultTimeout(4000);
await lifePage.goto(url);
const oldLife = {
  ...before,
  groups: [
    ...before.groups.filter((g) => g.id === "g2"),
    { id: "g4", name: "生活管理", color: 4, icon: 17 },
  ],
  tools: ["婚禮籌備", "蜜月旅費", "旅行規劃", "購物清單"].map((name, i) => ({
    id: "t" + (18 + i),
    cat: "g4",
    name,
    icon: 18 + i,
    color: 4,
    url: i === 1 ? "https://example.org/trip" : "",
    description: "",
    blank: true,
    hidden: i === 3,
  })),
  favorites: ["t18", "t20", "t19"],
};
delete oldLife.lifeMenu;
delete oldLife.travelMenu;
await lifePage.evaluate(
  (s) => localStorage.setItem("adam-os.v1", JSON.stringify(s)),
  oldLife,
);
await lifePage.reload();
await lifePage.getByRole("button", { name: "旅行管理" }).click();
const trip = lifePage.getByRole("link", { name: "蜜月旅費" });
assert.equal(await trip.getAttribute("href"), "https://example.org/trip");
assert.equal(await trip.getAttribute("target"), "_blank");
await lifePage.keyboard.press("Escape");
await lifePage.locator("nav button").nth(3).click();
await lifePage.getByText("淺色", { exact: true }).click();
const upgraded = await lifePage.evaluate(() =>
  JSON.parse(localStorage.getItem("adam-os.v1")),
);
assert.deepEqual(upgraded.favorites, ["t19"]);
assert.deepEqual(
  upgraded.tools.filter((t) => t.id === "t21" || t.id === "t19"),
  [{ ...oldLife.tools[1], cat: "travel" }, { ...oldLife.tools[3], cat: "g2" }],
);
assert.equal(upgraded.tools.length, 4);
assert.equal(upgraded.lifeMenu, 3);
assert(!upgraded.tools.some((t) => t.id === "t18"));
const savedWedding = { ...oldLife.tools[0], url: "https://example.org/event" };
await lifePage.evaluate(
  (s) => localStorage.setItem("adam-os.v1", JSON.stringify(s)),
  {
    ...upgraded,
    groups: [...upgraded.groups, oldLife.groups[1]],
    lifeMenu: 1,
    theme: "深色",
    tools: [...upgraded.tools, savedWedding],
    favorites: ["t18", ...upgraded.favorites],
  },
);
await lifePage.goto(url);
await lifePage.reload();
await lifePage.getByRole("button", { name: "旅行管理" }).click();
await trip.waitFor();
assert.equal(await lifePage.getByText("婚禮籌備").count(), 0);
assert.equal(await trip.getAttribute("href"), "https://example.org/trip");
await lifePage.keyboard.press("Escape");
await lifePage.locator("nav button").nth(3).click();
await lifePage.getByText("淺色", { exact: true }).click();
const migrated = await lifePage.evaluate(() =>
  JSON.parse(localStorage.getItem("adam-os.v1")),
);
assert.deepEqual(migrated, {
  ...upgraded,
  tools: [...upgraded.tools, { ...savedWedding, cat: "g2", hidden: true }],
});
// Upgrade the seven-entry menu while retaining links and a custom tool.
const oldMenu = {
  ...upgraded,
  groups: oldLife.groups,
  lifeMenu: 2,
  travelMenu: undefined,
  tools: [
    ...upgraded.tools.filter((t) => t.url !== japanURL).map((t) => ({ ...t, cat: "g4" })),
    { ...oldLife.tools[0], id: "life-today", name: "今日行程" },
    { ...oldLife.tools[0], id: "life-alerts", name: "跨中心提醒" },
    { ...oldLife.tools[0], id: "my-tool", name: "自訂工具" },
  ],
  favorites: ["life-today", "life-documents", "t19"],
};
await lifePage.evaluate(
  (s) => localStorage.setItem("adam-os.v1", JSON.stringify(s)), oldMenu,
);
await lifePage.goto(url);
await lifePage.reload();
await lifePage.getByRole("button", { name: "居家管理" }).click();
await lifePage.getByText("自訂工具").waitFor();
assert.equal(await lifePage.getByText("今日行程").count(), 0);
assert.equal(await trip.count(), 0);
await lifePage.keyboard.press("Escape");
await lifePage.getByRole("button", { name: "旅行管理" }).click();
assert.equal(await trip.getAttribute("href"), "https://example.org/trip");
assert.equal(await lifePage.getByText("今日行程").count(), 0);
await lifePage.keyboard.press("Escape");
await lifePage.getByLabel("切換主題").click();
const restored = await lifePage.evaluate(() => JSON.parse(localStorage.getItem("adam-os.v1")));
assert.deepEqual(restored.favorites, ["life-documents", "t19"]);
assert.equal(restored.groups.length, 2);
assert.equal(restored.tools.find((t) => t.id === "my-tool").cat, "g2");
assert.equal(restored.tools.find((t) => t.id === "t19").cat, "travel");
assert.equal(restored.tools.filter((t) => t.url === japanURL).length, 1);
// Current household backups may have a saved private URL and a custom travel group.
const custom = {
  ...restored,
  travelMenu: undefined,
  groups: [...restored.groups.filter(g => g.id !== "travel"),
    {id: "my-trips", name: "旅行管理", color: 3, icon: 19}],
  tools: restored.tools.map(t => t.id === "t19"
    ? {...t, cat: "g2", blank: false}
    : t.url === japanURL ? {...t, cat:"my-trips", id:"existing-guide"} : t),
  favorites: ["existing-guide", "t19"],
};
await lifePage.evaluate(
  (s) => localStorage.setItem("adam-os.v1", JSON.stringify(s)), custom,
);
await lifePage.reload();
await lifePage.getByRole("button", { name: "旅行管理" }).click();
assert.equal(await trip.getAttribute("target"), "_self");
assert.equal(await trip.getAttribute("href"), "https://example.org/trip");
assert.equal(await lifePage.locator('a[href="' + japanURL + '"]').count(), 1);
await lifePage.keyboard.press("Escape");
await lifePage.getByLabel("切換主題").click();
await lifePage.reload();
const savedTravel = await lifePage.evaluate(() => JSON.parse(localStorage.getItem("adam-os.v1")));
assert.deepEqual(savedTravel.groups, custom.groups);
assert.deepEqual(savedTravel.favorites, custom.favorites);
assert.deepEqual(savedTravel.tools, custom.tools.map(t =>
  t.id === "t19" ? {...t, cat: "my-trips"} : t,
));
await lifePage.close();
console.log("Life shortcuts and saved links OK");
const reminders = await browser.newPage({ viewport: { width: 360, height: 800 } });
reminders.setDefaultTimeout(4500);
await reminders.addInitScript(() => {
  localStorage.setItem("adam-os.jet-sheet", "example-sheet-id-00000000");
  window.google = { accounts: { oauth2: {
    initTokenClient: ({ callback, scope }) => ({
      requestAccessToken: () => callback({ access_token: "fixture", expires_in: 600, scope }),
    }),
  } } };
});
let mileage = 2000;
await reminders.route("https://sheets.googleapis.com/**", (route) =>
  route.fulfill({ json: { valueRanges: [
    { values: [["2026-01-01", mileage, 120, 30]] },
    { values: [["機油", 1500], ["濾芯", 2000], ["輪胎", 5000], ["已完成", 400, 400, "2025-01-01"]] },
  ] } }),
);
await reminders.goto(url + "#/vehicles/jet-sl");
await reminders.getByText("下次保養").waitFor();
await reminders.locator(".jetbar a").click();
const badge = reminders.locator(".reminder-bell span");
await badge.waitFor();
assert.equal(await badge.textContent(), "2");
await reminders.locator(".reminder-bell").click();
await reminders.getByRole("link", { name: /JET SL 到期保養.*2 項/ }).click();
await reminders.getByText("下次保養").waitFor();
mileage = 900;
await reminders.getByRole("button", { name: "更新", exact: true }).click();
await reminders.getByText(/剩 600 km/).waitFor();
await reminders.locator(".jetbar a").click();
await reminders.locator(".reminder-bell").waitFor();
assert.equal(await badge.count(), 0);
await reminders.locator(".reminder-bell").click();
await reminders.getByRole("link", { name: /JET SL 到期保養.*無待辦/ }).click();
await reminders.getByRole("button", { name: "中斷連線" }).click();
await reminders.locator(".jetbar a").click();
await reminders.locator(".reminder-bell").click();
assert.equal(await reminders.getByText("尚未同步").count(), 2);
await reminders.close();
console.log("Reminder badge OK");
const home = await browser.newPage({
  viewport: { width: 360, height: 800 },
  reducedMotion: "reduce",
});
home.setDefaultTimeout(4000);
home.on("pageerror", console.error);
const act = (name) => home.getByRole("button", { name, exact: true }).click();
const fill = (name, value) => home.locator('[name="' + name + '"]').fill(value);
const homeLink = (name) =>
  home.getByRole("link", { name, exact: true }).click();
const now = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Taipei",
}).format(new Date());
await home.addInitScript(() => {
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: ({ scope, callback }) => ({
          requestAccessToken: () =>
            callback({ scope, access_token: "demo", expires_in: 1200 }),
        }),
      },
    },
  };
});
const sheet = "example-home-sheet-1234567890";
let grid;
await home.route("https://sheets.googleapis.com/**", async (route) => {
  const request = route.request();
  assert.equal(request.headers().authorization, "Bearer demo");
  if (request.method() === "GET")
    return route.fulfill({ json: { valueRanges: grid } });
  if (request.url().includes(":append")) {
    assert(request.url().includes("valueInputOption=RAW"));
    const index = ["家電", "週期", "紀錄"].findIndex((t) =>
      decodeURIComponent(request.url()).includes(t + "!"),
    );
    grid[index].values.push(...request.postDataJSON().values);
    return route.fulfill({ json: {} });
  }
  grid = request
    .postDataJSON()
    .sheets.map((s) => ({
      values: s.data[0].rowData.map((r) =>
        r.values.map((v) => v.userEnteredValue.stringValue),
      ),
    }));
  return route.fulfill({ json: { spreadsheetId: sheet } });
});
await home.goto(url);
await act("居家管理");
await homeLink("家電管理");
await home.getByText("加入這層的第一台家電").first().waitFor();
assert.equal(await home.locator(".hh-grid section").count(), 5);
await home.screenshot({ path: "shots/house.png" });
await act("2樓新增家電");
assert.equal(await home.locator("select[name=floor]").inputValue(), "2樓");
await fill("name", "測試冷氣");
await fill("room", "客廳");
await fill("manual", "javascript:alert(1)");
await act("儲存");
await home.locator(".hh [role=alert]").waitFor();
await fill("manual", "https://example.org/manual.pdf");
await home.getByText("購買與保固").click();
await fill("warranty", now);
await act("儲存");
assert.equal(
  await home.getByRole("link", { name: /開啟 PDF/ }).getAttribute("href"),
  "https://example.org/manual.pdf",
);
await act("新增週期");
await fill("task", "清洗濾網");
await fill("first", "2020-01-31");
await fill("months", "1");
await act("儲存");
await home.getByText(/已逾期/).waitFor();
await home.screenshot({ path: "shots/house-detail.png", fullPage: true });
await homeLink("首頁");
assert.equal(await home.locator(".reminder-bell span").textContent(), "2");
await home.locator(".reminder-bell").click();
await home.getByRole("link", { name: /居家保養與保固/ }).click();
await act("1樓");
assert.equal(await home.getByText("清洗濾網").count(), 0);
await act("2樓");
await act("完成");
await fill("day", "2024-01-31");
await act("儲存");
await home.getByText(/2024-02-29/).waitFor();
await act("完成");
await act("儲存");
await home.getByText(/上次/).waitFor();
await homeLink("首頁");
assert.equal(await home.locator(".reminder-bell span").textContent(), "1");
await home.reload();
await act("居家管理");
await homeLink("家電管理");
await act("本機 · 連線設定");
await act("建立 Google 試算表");
await home.getByText("已建立並連接家電表").waitFor();
assert.equal(grid[0].values[1][1], "2樓");
await home.getByText("測試冷氣").click();
await act("新增維修");
await fill("task", "更換風扇");
await fill("price", "500");
await act("儲存");
await home.getByText("更換風扇").waitFor();
assert.equal(grid[2].values.at(-1)[3], "更換風扇");
await act("已連線 · 更新");
await act("鎖定雲端資料");
await home.getByText("連線後可查看雲端家電與保養紀錄。").waitFor();
await act("重新連線");
await act("連線並更新");
await home.getByText("更換風扇").waitFor();
assert(
  await home.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
);
await home.setViewportSize({ width: 1280, height: 850 });
await home.emulateMedia({ colorScheme: "dark" });
await home.screenshot({ path: "shots/house-desktop.png" });
await home.close();
console.log("Household floors, PDF, reminders and Sheets OK");

if (process.env.DEMO) {
  const demo = await browser.newPage();
  await demo.setContent(
    (await import("node:fs")).readFileSync("../Adam-OS.html", "utf8"),
  );
  await demo.locator(".folders").waitFor({ timeout: 3000 });
  console.log("demo OK");
}
await browser.close();
