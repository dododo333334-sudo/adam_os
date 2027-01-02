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
  const favorites = [
    ["餐點與份量", "熱量 (kcal)", "蛋白質 (g)", "碳水 (g)", "脂肪 (g)", "來源"],
  ];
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
            favorites,
            [],
          ].map((values) => ({ values })),
        },
      });
    }
    const row = r.postDataJSON().values[0];
    if (decodeURIComponent(r.url()).includes("常用餐點!")) {
      assert.equal(r.method(), "PUT");
      assert(
        decodeURIComponent(r.url()).includes("A2:F2?valueInputOption=RAW"),
      );
      favorites[1] = row.map(String);
    } else if (r.method() === "POST") rows.push(row);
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
  const history = JSON.stringify(rows);
  await click("存為常用餐點");
  await page.getByLabel("食物與份量").fill("固定早餐");
  await click("儲存常用餐點");
  await click("編輯");
  await page.locator("form input[type=number]").first().fill("500");
  await click("儲存常用餐點");
  await click("帶入記一餐");
  assert.equal(
    await page.locator("form input[type=number]").first().inputValue(),
    "500",
  );
  await click("取消");
  await click("常用餐點");
  page.once("dialog", (d) => d.dismiss());
  await click("刪除");
  await page.getByText("固定早餐", { exact: true }).waitFor();
  page.once("dialog", (d) => d.accept());
  await click("刪除");
  await page.getByText(/已刪除常用餐點/).waitFor();
  await click("新增餐點");
  await page.getByLabel("食物與份量").fill("固定早餐");
  for (const [i, v] of ["350", "18", "40", "13"].entries())
    await page.locator("form input[type=number]").nth(i).fill(v);
  await click("儲存常用餐點");
  await click("每日飲食");
  await click("記一餐");
  await page
    .getByLabel("帶入常用餐點或食物")
    .selectOption({ label: "固定早餐" });
  assert.equal(
    await page.locator("form input[type=number]").first().inputValue(),
    "350",
  );
  await click("取消");
  await click("存為常用餐點");
  await page.getByLabel("食物與份量").fill("固定早餐");
  await click("儲存常用餐點");
  await page.getByText(/已有同名餐點/).waitFor();
  await click("取消");
  await click("編輯");
  favorites[1][0] = "外部更新";
  await click("儲存常用餐點");
  await page.getByText(/原餐點已變動/).waitFor();
  await click("取消");
  assert.equal(JSON.stringify(rows), history);
  favorites.push(
    ...["香蕉", "芭樂", "水煮蛋", "鮮奶", "白飯", "花椰菜", "核桃"].map(
      (name) => [name + "（1份）", "100", "5", "10", "4", "秤重"],
    ),
  );
  await click("更新");
  await page.getByText("香蕉", { exact: true }).waitFor();
  assert.equal(await page.locator(".foodGroup").count(), 7);
  assert.equal(
    await page
      .locator(".foodGroup")
      .filter({ hasText: "水果類" })
      .locator("section")
      .count(),
    2,
  );
  await page.getByText("香蕉", { exact: true }).click();
  await page.getByText("香蕉（1份）", { exact: true }).waitFor();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await click("每日飲食");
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
