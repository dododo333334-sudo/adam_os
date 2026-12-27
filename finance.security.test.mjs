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
  await p.route("https://script.google.com/**", async (route) => {
    const req = route.request(),
      q = req.postDataJSON();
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
      json,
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
  const p = await page(3003);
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
  await save(p);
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
  await click(test, "使用裝置驗證解鎖");
  await see(test, "身分或金鑰驗證失敗，請重新連線。");
  blocked = false;
  await inspect(true);
  const before = calls;
  await click(test, "使用裝置驗證解鎖");
  await test.getByRole("alert").waitFor();
  assert.equal(calls, before);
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
