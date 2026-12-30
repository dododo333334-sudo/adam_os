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
        body: 'window.google={accounts:{oauth2:{initTokenClient:o=>({requestAccessToken:()=>o.callback({access_token:"mock",scope:o.scope})})}}}',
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
