import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
for (const width of [360, 390, 430, 1440]) {
  const page = await browser.newPage({
    viewport: { width, height: 840 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(4000);
  page.on("pageerror", console.error);
  await page.addInitScript(() => {
    window.prompts = [];
    window.google = {
      accounts: {
        oauth2: {
          initTokenClient: (o) => ({
            requestAccessToken: () => {
              window.prompts.push(o.prompt);
              if (o.prompt === "none" && sessionStorage.block)
                return o.error_callback({ type: "popup_failed_to_open" });
              o.callback({
                access_token: "mock",
                expires_in: 3600,
                scope: o.scope,
              });
            },
          }),
        },
      },
    };
  });
  const rows = [Array(10).fill("").concat("紀錄 ID")];
  await page.route("https://sheets.googleapis.com/**", async (route) => {
    const r = route.request();
    if (r.method() === "GET") {
      assert(r.url().includes("values:batchGet"));
      return route.fulfill({
        json: {
          valueRanges: [
            rows,
            [
              ["生效日", "適用日"],
              ["2020-01-01", "每日", "2000"],
            ],
            [["日期", "課表"]],
            [],
            [],
            [],
          ].map((values) => ({ values })),
        },
      });
    }
    const row = r.postDataJSON().values[0];
    if (r.method() === "POST") rows.push(row);
    else rows[1] = row;
    await route.fulfill({ json: {} });
  });
  await page.goto("http://localhost:3000/adam_os/#/nutrition");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.locator(".meal input").fill("x".repeat(40));
  await click("使用 Google 連接");
  await click("記一餐");
  assert(
    await page
      .locator("form select")
      .first()
      .evaluate((e) => e === document.activeElement),
  );
  await page.getByLabel("食物與份量").fill("雞腿便當".repeat(10));
  for (const [i, v] of ["750", "35", "95", "22"].entries())
    await page.locator("form input[type=number]").nth(i).fill(v);
  await page.getByLabel("資料來源").selectOption("個人餐盤照片");
  await click("儲存餐點");
  await click("修正");
  assert.equal(rows[1][8], "中");
  await page.locator("form input[type=number]").first().fill("850");
  await click("儲存餐點");
  await page.getByText(/剩 1150/).waitFor();
  assert.equal(rows.length, 2);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await click("近七天");
  assert.equal(await page.getByText(/1 天平均/).count(), 0);
  await click("每日飲食");
  await click("這天記完了");
  await page.getByText(/已完成/).waitFor();
  await click("近七天");
  await page.getByText(/1 天平均 · 850/).waitFor();
  await page.evaluate(() => (location.hash = ""));
  await page.locator(".folders").waitFor();
  await page.evaluate(() => (location.hash = "/nutrition"));
  await page.getByText(/已完成/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.prompts), [
    "select_account",
  ]);
  await page.reload();
  await page.getByText(/已完成/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.prompts), ["none"]);
  await page.evaluate(() => (sessionStorage.block = "yes"));
  await page.reload();
  await page.getByText(/無法自動連線/).waitFor();
  await click("使用 Google 連接");
  await click("中斷連線並清除試算表 ID");
  await page.reload();
  await page.getByText("使用 Google 連接").waitFor();
  assert.deepEqual(await page.evaluate(() => window.prompts), []);
  console.log(width, "passed");
  await page.close();
}
await browser.close();
