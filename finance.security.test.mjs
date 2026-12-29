import {
  mockGoogle,
  command,
  operation,
  token,
  readId,
  mockId,
  runURL,
  scope,
} from "./finance.fixture.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
const marker = randomBytes(16).toString("hex");
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
const url = (port) => "http://localhost:" + port + "/adam_os/#/finance";
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const see = (p, text) => p.getByText(text, { exact: true }).first().waitFor();
const connect = async (p) => {
  await click(p, "連線");
  await see(p, "已連線");
};
let blocked = false,
  calls = 0;
async function page(port, context) {
  const ctx =
    context ||
    (await browser.newContext({ viewport: { width: 390, height: 844 } }));
  const p = await ctx.newPage();
  p.setDefaultTimeout(5000);
  await mockGoogle(p);
  await p.route("https://script.googleapis.com/**", async (route) => {
    const req = route.request(),
      q = command(req.postDataJSON());
    assert.equal(req.url(), runURL(port === 3002 ? mockId : readId));
    assert(req.headers().authorization === "Bearer " + token);
    const failure = await p.evaluate(() => window.apiMode);
    if (failure === "expired" || failure === "permission")
      return route.fulfill({
        status: failure === "expired" ? 401 : 403,
        json: {},
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    assert.equal(req.method(), "POST");
    assert(["dashboard", "saveBudget"].includes(q.action));
    assert(!Object.hasOwn(q, "key"));
    calls++;
    const json = blocked
      ? { error: "unauthorized" }
      : q.action === "saveBudget"
        ? {
            version: 1,
            month: q.month,
            id: q.rule.id,
            revision: q.rule.expected + 1,
          }
        : {
            version: 2,
            timeZone: "Asia/Taipei",
            month: q.month,
            issues: [],
            transactions: [],
            assets: [],
            goals: [],
            accounts: [{ name: marker, balance: 99 }],
            fixed: [],
            months: Array.from({ length: 12 }, () => ({
              month: q.month,
              days: 1,
              limits: [],
            })),
          };
    await route.fulfill({
      json: operation(json),
      headers: {
        "Access-Control-Allow-Origin": "http://localhost:" + port,
        "Access-Control-Allow-Credentials": "true",
      },
    });
  });
  await p.clock.install();
  await p.goto(url(port));
  await see(p, context ? "已連線" : "尚未連線");
  return p;
}
try {
  const offline = await browser.newPage({
    viewport: { width: 360, height: 800 },
  });
  await offline.route("https://accounts.google.com/gsi/client", (route) =>
    route.abort(),
  );
  await offline.goto(url(3003));
  await see(offline, "無法載入 Google 授權服務，請檢查網路後重試。");
  await mockGoogle(offline);
  await click(offline, "重試載入");
  await offline
    .getByRole("button", { name: "連線", exact: true, disabled: false })
    .waitFor();
  await offline.close();
  const p = await page(3003);
  const grant = (mode) =>
    p.evaluate((x) => {
      window.grantMode = x;
    }, mode);
  for (const [mode, text] of [
    ["closed", "已取消 Google 授權。"],
    ["blocked", "無法開啟 Google 授權，請確認網路及彈出式視窗設定。"],
    ["denied", "已取消 Google 授權。"],
    ["partial", "Google 授權範圍不符，請確認僅授予試算表唯讀與電子郵件權限。"],
    ["broad", "Google 授權範圍不符，請確認僅授予試算表唯讀與電子郵件權限。"],
  ]) {
    await grant(mode);
    await click(p, "連線");
    await see(p, text);
    assert.equal(await p.locator("input[type=password]").count(), 0);
  }
  await grant("pending");
  await click(p, "連線");
  await see(p, "Google 授權中…");
  await click(p, "鎖定");
  await p.evaluate(() => window.completeGrant());
  assert.equal(await p.locator("input[type=password]").count(), 0);
  assert.equal(calls, 0);
  await grant("short");
  await connect(p);
  const options = await p.evaluate(() => window.grantOptions);
  assert.equal(options.scopes, scope);
  assert.equal(options.include, false);
  assert.equal(
    options.id,
    "131502864873-vmdbssq3sp0sap0j5b31boj7092q4uik.apps.googleusercontent.com",
  );
  assert(
    await p.evaluate(
      ([token, marker]) =>
        ![
          location.href,
          JSON.stringify(localStorage),
          JSON.stringify(sessionStorage),
          document.cookie,
        ].some((v) => v.includes(token) || v.includes(marker)),
      [token, marker],
    ),
  );
  await p.clock.fastForward(5100);
  await see(p, "Google 授權已過期，請重新授權。");
  assert.equal(await p.locator(".fAsset").count(), 0);
  await grant("ok");
  await click(p, "重新授權");
  await see(p, "已連線");
  await p.evaluate(() => (window.apiMode = "expired"));
  await click(p, "更新");
  await see(p, "Google 授權已過期，請重新授權。");
  await p.evaluate(() => (window.apiMode = "permission"));
  await click(p, "重新授權");
  await see(p, "沒有查詢權限，請核對 Google 帳號與財務服務設定。");
  await p.evaluate(() => (window.apiMode = "ok"));
  console.log(
    "GIS popup failure, denial, cancellation, stale callback, scope restriction, expiry, reauthorization and 401/403 OK",
  );
  await connect(p);
  await click(p, "預算");
  const save = async (page) => {
    await click(page, "編輯");
    await page.locator("[name=base]").fill("700");
    assert.equal(await page.locator("input[type=password]").count(), 0);
    const before = calls;
    await click(page, "確認儲存");
    await see(page, "已連線");
    assert.equal(calls, before + 2);
  };
  assert.equal(await p.getByText("記住此裝置").count(), 0);
  const editControl = p.locator("button").filter({ hasText: /^編輯$/ });
  assert(await editControl.isDisabled());
  assert(await editControl.isHidden());
  await see(p, "Google 試算表 · 唯讀驗收");
  await p.clock.fastForward(29 * 60000);
  await click(p, "更新");
  await see(p, "已連線");
  await p.getByRole("main").getByText("首頁", { exact: true }).click();
  await p.getByRole("button", { name: "財務管理" }).click();
  await p.getByRole("link", { name: "財務中心" }).click();
  await see(p, "已連線");
  await p.clock.fastForward(60001);
  await see(p, "已連線");
  const previous = calls;
  const renewed = p.waitForResponse(
    (r) => r.url() === runURL(readId) && r.request().method() === "POST",
  );
  await p.clock.fastForward(25 * 60000);
  await p.waitForFunction(() => window.prompts.at(-1) === "none");
  await renewed;
  await p.waitForLoadState("networkidle");
  assert.equal(calls, previous + 1);
  await p.clock.fastForward(6 * 60000);
  await see(p, "已連線");
  await grant("blocked");
  await p.clock.fastForward(49 * 60000);
  await see(p, "無法自動續連，Google 授權到期後請重新授權。");
  await see(p, "已連線");
  await p.clock.fastForward(6 * 60000);
  await see(p, "Google 授權已過期，請重新授權。");
  await grant("ok");
  await click(p, "重新授權");
  await see(p, "已連線");
  const tab = await page(3003, p.context());
  assert.deepEqual(await tab.evaluate(() => window.prompts), ["none"]);
  await click(tab, "鎖定");
  await see(p, "已鎖定");
  assert.equal(await p.locator(".fAsset").count(), 0);
  await tab.close();
  await p.close();
  console.log(
    "Google-only build, navigation, renewal, blocked popup fallback and cross-tab lock OK",
  );
  const test = await page(3002);
  await connect(test);
  assert.equal(await test.locator("input[type=password]").count(), 0);
  assert.equal(await test.getByText("記住此裝置").count(), 0);
  await click(test, "預算");
  await save(test);
  await click(test, "鎖定");
  await see(test, "已鎖定");
  blocked = true;
  await click(test, "連線");
  await see(test, "帳號驗證失敗，請使用本人 Google 帳號。");
  assert.equal(await test.locator(".fAsset").count(), 0);
  blocked = false;
  await connect(test);
  await test.reload();
  await see(test, "已連線");
  assert.deepEqual(await test.evaluate(() => window.prompts), ["none"]);
  blocked = true;
  await test.clock.fastForward(55 * 60000);
  await see(test, "帳號驗證失敗，請使用本人 Google 帳號。");
  assert.equal(await test.locator(".fAsset").count(), 0);
  blocked = false;
  await connect(test);
  await test.addInitScript(() => {
    if (!window.sessionStorage.getItem("tested")) {
      window.grantMode = "blocked";
      window.sessionStorage.setItem("tested", "1");
    }
  });
  await test.reload();
  await see(test, "Google 授權已過期，請重新授權。");
  assert.deepEqual(await test.evaluate(() => window.prompts), ["none"]);
  await test.evaluate(() => {
    window.grantMode = "ok";
  });
  await click(test, "重新授權");
  await see(test, "已連線");
  blocked = true;
  await test.reload();
  await see(test, "帳號驗證失敗，請使用本人 Google 帳號。");
  assert.equal(await test.locator(".fAsset").count(), 0);
  blocked = false;
  await connect(test);
  await test.evaluate(() => {
    window.grantMode = "pending";
  });
  await test.clock.fastForward(55 * 60000);
  await test.waitForFunction(() => !!window.completeGrant);
  await click(test, "中斷連線並清除畫面資料");
  await test.evaluate(() => window.completeGrant());
  await test.reload();
  await see(test, "尚未連線");
  await test
    .getByRole("button", { name: "連線", exact: true, disabled: false })
    .waitFor();
  assert.equal(await test.evaluate(() => window.prompts), undefined);
  assert.equal(await test.locator(".fAsset").count(), 0);
  assert(
    await test.evaluate(
      async ([token, marker]) => {
        const state = JSON.stringify([
          location.href,
          localStorage,
          sessionStorage,
          document.cookie,
          await indexedDB.databases(),
        ]);
        return (
          !state.includes(token) &&
          !state.includes(marker) &&
          !state.includes("adam-os.finance.v2")
        );
      },
      [token, marker],
    ),
  );
  console.log(
    "No key prompt, blocked owner, no vault, no persistent session or financial data OK",
  );
} finally {
  await browser.close();
}
