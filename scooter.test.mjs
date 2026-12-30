import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  for (const width of [360, 390, 1440]) {
    const p = await browser.newPage({
      viewport: { width, height: 840 },
      serviceWorkers: "block",
      colorScheme: width === 390 ? "dark" : "light",
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(3500);
    await p.route("https://accounts.google.com/gsi/client", (r) =>
      r.fulfill({
        contentType: "application/javascript",
        body: 'window.google={accounts:{oauth2:{initTokenClient:o=>({requestAccessToken:()=>{(window.prompts??=[]).push(o.prompt);if(o.prompt==="none"&&window.blocked)o.error_callback({type:"popup_failed_to_open"});else o.callback({access_token:"mock",expires_in:window.shortGrant?1:3600,scope:o.scope})}})}}}',
      }),
    );
    let fuel = [[46000, 1000, "", 30]],
      jobs = [["檢查", 1200]];
    let fail = false;
    await p.route("https://sheets.googleapis.com/**", (r) => {
      assert.equal(r.request().headers().authorization, "Bearer mock");
      return fail
        ? r.fulfill({ status: 403 })
        : r.fulfill({
            json: { valueRanges: [{ values: fuel }, { values: jobs }] },
          });
    });
    await p.goto("http://localhost:3000/adam_os/");
    await p.getByRole("button", { name: "車輛管理" }).click();
    await p
      .getByRole("dialog")
      .getByText("JET SL", { exact: false })
      .first()
      .click();
    const connect = p.locator(".jet .connect");
    await p
      .getByLabel("試算表連結")
      .fill(
        "https://docs.google.com/spreadsheets/d/testSheetForVehicleExample/edit",
      );
    await connect.focus();
    await p.keyboard.press("Enter");
    const jet = p.locator(".jet");
    await jet.getByText("起始基準", { exact: false }).waitFor();
    assert.match(await jet.innerText(), /剩 200 km/);
    const baseline = jet.getByText("起始基準", { exact: false });
    const prompts = () => p.evaluate(() => window.prompts ?? []);
    assert.deepEqual(await prompts(), ["select_account"]);
    await jet.getByText("首頁").click();
    await p.goBack();
    await baseline.waitFor();
    assert.deepEqual(await prompts(), ["select_account"]);
    await p.reload();
    await baseline.waitFor();
    assert.deepEqual(await prompts(), ["none"]);
    await jet.getByText("中斷連線").click();
    await p.reload();
    await connect.waitFor();
    assert.deepEqual(await prompts(), []);
    await p.evaluate(() => {
      window.shortGrant = true;
    });
    await connect.click();
    await baseline.waitFor();
    await jet.getByText(/授權已到期/).waitFor();
    assert.equal(await baseline.count(), 0);
    await p.addInitScript(() => {
      window.blocked = true;
    });
    await p.reload();
    await jet.getByText(/無法自動連線/).waitFor();
    await connect.click();
    await baseline.waitFor();
    assert.deepEqual(await prompts(), ["none", "select_account"]);
    assert(
      !(await p.evaluate(() =>
        JSON.stringify([localStorage, sessionStorage]).includes("mock"),
      )),
    );
    fuel.push([46003, 1150, 120, 30], [46006, 1250, 60, 30]);
    jobs.push(["更換", 1100, 1101, 46001]);
    await jet.getByText("更新").click();
    await jet.getByText("已完成保養").waitFor();
    const t = await jet.innerText();
    for (const s of ["已超過 50 km", "41.7 km/L", "0.72 元/km", "50.0 km/L"])
      assert(t.includes(s), t);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    fuel.push([46006, 1250, 60, 30]);
    await jet.getByText("更新").click();
    await jet.getByText(/里程沒有重複/).waitFor();
    fail = true;
    await connect.click();
    await jet.getByText(/連線失敗/).waitFor();
    await p.close();
    console.log(width, "OK");
  }
} finally {
  await browser.close();
}
