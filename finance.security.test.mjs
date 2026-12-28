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
const key = randomBytes(32).toString("hex");
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
const url = (port) => "http://localhost:" + port + "/adam_os/#/finance";
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const see = (p, text) => p.getByText(text, { exact: true }).first().waitFor();
const connect = async (p) => {
  await click(p, "連線");
  await p.locator("input[type=password]").fill(key);
  await click(p, "確認連線");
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
    assert(q.key === key);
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
            accounts: [],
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
  await see(p, "尚未連線");
  return p;
}
async function authenticator(p, prf) {
  const session = await p.context().newCDPSession(p);
  await session.send("WebAuthn.enable");
  await session.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      ctap2Version: "ctap2_1",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
      hasPrf: prf,
    },
  });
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
  await click(offline, "連線");
  await see(offline, "等待財務金鑰");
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
      ([token, key]) =>
        ![
          location.href,
          JSON.stringify(localStorage),
          JSON.stringify(sessionStorage),
          document.cookie,
        ].some((v) => v.includes(token) || v.includes(key)),
      [token, key],
    ),
  );
  await p.clock.fastForward(5100);
  await see(p, "Google 授權已過期，請重新授權。");
  assert.equal(await p.locator(".fAsset").count(), 0);
  await grant("ok");
  await click(p, "重新授權");
  await p.locator("input[type=password]").fill(key);
  await click(p, "確認連線");
  await see(p, "已連線");
  await p.evaluate(() => (window.apiMode = "expired"));
  await click(p, "更新");
  await see(p, "Google 授權已過期，請重新授權。");
  await p.evaluate(() => (window.apiMode = "permission"));
  await click(p, "重新授權");
  await p.locator("input[type=password]").fill(key);
  await click(p, "確認連線");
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
  await p.getByRole("link", { name: "財務中心" }).click();
  await see(p, "已連線");
  await p.clock.fastForward(60001);
  await see(p, "已逾 30 分鐘，請重新解鎖");
  assert.equal(await p.locator(".fAsset").count(), 0);
  await connect(p);
  const tab = await page(3003, p.context());
  await connect(tab);
  await click(tab, "鎖定");
  await see(p, "已鎖定");
  assert.equal(await p.locator(".fAsset").count(), 0);
  await tab.close();
  await p.close();
  console.log(
    "Single-key build, navigation, fixed expiry and cross-tab lock OK",
  );
  const test = await page(3002);
  await authenticator(test, true);
  await connect(test);
  await click(test, "記住此裝置");
  await see(test, "清除裝置授權");
  await test.reload();
  await click(test, "連線");
  await see(test, "使用裝置驗證解鎖");
  await click(test, "使用裝置驗證解鎖");
  await see(test, "已連線");
  await click(test, "預算");
  await save(test);
  await click(test, "鎖定");
  const inspect = async (tamper) =>
    test.evaluate(async (tamper) => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open("adam-os.finance.v2");
        r.onsuccess = () => resolve(r.result);
      });
      const tx = db.transaction("vault", "readwrite"),
        store = tx.objectStore("vault");
      const row = await new Promise((resolve) => {
        const r = store.openCursor();
        r.onsuccess = () => resolve(r.result);
      });
      if (!row) return null;
      const value = row.value;
      if (tamper) {
        new Uint8Array(value.box)[0] ^= 1;
        row.update(value);
      }
      await new Promise((resolve) => (tx.oncomplete = resolve));
      db.close();
      return [
        Object.keys(value).sort(),
        value.local.extractable,
        value.box.byteLength,
      ];
    }, tamper);
  assert.deepEqual(await inspect(false), [
    ["box", "id", "iv", "local", "localIV", "salt"],
    false,
    96,
  ]);
  blocked = true;
  await click(test, "連線");
  await click(test, "使用裝置驗證解鎖");
  await see(test, "身分或金鑰驗證失敗，請重新連線。");
  blocked = false;
  await inspect(true);
  const before = calls;
  await click(test, "連線");
  await click(test, "使用裝置驗證解鎖");
  await test.getByRole("alert").waitFor();
  assert.equal(calls, before);
  await test.keyboard.press("Escape");
  test.once("dialog", (d) => d.dismiss());
  await click(test, "清除裝置授權");
  assert(await inspect(false));
  test.once("dialog", (d) => d.accept());
  await click(test, "清除裝置授權");
  await see(test, "已清除裝置授權");
  assert.equal(await inspect(false), null);
  await test.close();
  console.log(
    "Virtual WebAuthn PRF, encrypted reload, revocation, tamper rejection and deletion OK",
  );
  const unsupported = await page(3002);
  await authenticator(unsupported, false);
  await connect(unsupported);
  await click(unsupported, "記住此裝置");
  await unsupported.getByRole("alert").waitFor();
  await unsupported.reload();
  await see(unsupported, "尚未連線");
  assert.equal(await unsupported.getByText("使用裝置驗證解鎖").count(), 0);
  console.log("Missing PRF fails closed OK");
} finally {
  await browser.close();
}
