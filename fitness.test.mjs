import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
const url = process.env.FITNESS_TEST_URL || "http://localhost:3000/adam_os/";
try {
  for (const width of [360, 390, 430, 768, 1440]) {
    const p = await browser.newPage({
      viewport: { width, height: 860 },
      reducedMotion: "reduce",
      colorScheme: width === 390 || width === 1440 ? "dark" : "light",
      serviceWorkers: "block",
    });
    p.setDefaultTimeout(4000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const key = randomBytes(32).toString("hex");
    let calls = 0;
    const today = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Taipei",
    }).format(new Date());
    const record = {
      日期: today,
      動作: "滑輪下拉（橫握把）",
      重量: 10,
      次數: 8,
      每邊: "是",
      單位: "kg",
      第幾組: 1,
      ID: "unique",
    };
    await p.route("https://script.google.com/**", (route) => {
      const req = route.request();
      assert.equal(req.url(), "https://script.google.com/macros/s/mock/exec");
      assert.equal(req.method(), "POST");
      assert.equal(req.postDataJSON().key, key);
      const payload = {
        result: "partial",
        version: 1,
        today,
        fetchedAt: new Date().toISOString(),
        unavailable: ["health"],
        data: {
          menu: [
            {
              日期: today,
              課表: "測試課表",
              動作: "器械下拉（橫握把）",
              組數: 3,
            },
          ],
          exercises: [],
          records: [record, record, { ...record, ID: "warm", 熱身組: "是" }],
          body: [{ 日期: today, "體重 (kg)": 68.5 }],
          steps: [{ 日期: today, 步數: 0 }],
          settings: [{ 項目: "每日步數目標", 設定值: 7000 }],
          reviews: [{ 週起始日: today, 課表調整與原因: "長文字".repeat(60) }],
        },
      };
      if (req.postDataJSON().sections.length === 1) {
        assert.deepEqual(req.postDataJSON().sections, ["records"]);
        payload.data.records = [
          {
            ...record,
            日期: req.postDataJSON().to,
            單位: "lb",
            ID: "old",
            動作: "器械下拉（橫握把）",
          },
        ];
      }
      return route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json:
          ++calls === 1 ? { result: "error", error: "unauthorized" } : payload,
      });
    });
    await p.goto(url);
    await p.locator('.quick[href="#/fitness"]').click();
    await p.locator(".fit").waitFor();
    assert.equal(
      await p.locator(".fitStart").getAttribute("href"),
      "https://dododo333334-sudo.github.io/workout-map/#today",
    );
    const connected = !!process.env.FITNESS_TEST_URL;
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    if (connected) {
      for (let n = 0; n < 2; n++) {
        await click("連線");
        await p.locator("[name=key]").fill(key);
        await click("確認連線");
        await p
          .getByText(n === 0 ? /金鑰無效/ : /測試課表/)
          .first()
          .waitFor();
      }
      assert((await p.locator(".fit").innerText()).includes("0 / 7,000 步"));
      assert.equal(await p.locator(".done").count(), 1);
      assert(
        !(
          await p.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
        ).includes(key),
      );
    } else assert(await p.getByText(/資料同步尚未啟用/).isVisible());
    for (const [i, title] of [
      "總覽",
      "訓練分析",
      "身體變化",
      "教練分析",
    ].entries()) {
      await click(title);
      await p
        .getByRole("heading", { level: 1, name: i ? title : "健身中心" })
        .waitFor();
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (connected && i === 1)
        assert.equal(await p.locator("dd").innerText(), "160 kg");
      if (i === 1) {
        await click("動作圖鑑");
        const picker = p.locator(".figurePanel select").first();
        assert.equal(await p.locator(".human .tone2").count(), 4);
        await p
          .getByRole("button", { name: "股四頭", exact: true })
          .press("Enter");
        assert.equal(await picker.inputValue(), "腿推機");
        await click("清除篩選");
        await click("背面");
        assert.equal(await p.locator(".human g[aria-label=股四頭]").count(), 0);
        await click("背面");
        await picker.selectOption("器械下拉（橫握把）");
        assert.equal(
          await p.locator(".human g[aria-label=背闊肌] .tone2").count(),
          2,
        );
        if (connected) {
          await click("課表分布");
          await p.getByText("預計 3 組").waitFor();
          await click("實際訓練");
          await click("載入前一年");
          await p.getByText(/已載入/).waitFor();
          await p.locator(".historyRange button:enabled").waitFor();
          await picker.selectOption("器械下拉（橫握把）");
          await p.getByText("共 2 天").waitFor();
          assert.equal(await p.locator(".trend strong").innerText(), "160 kg");
          await p.locator(".trend select").selectOption({ index: 1 });
          assert.equal(
            await p.locator(".trend strong").innerText(),
            "72.57 kg",
          );
        }
        assert(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      }
      if (connected && i === 2)
        assert((await p.locator(".fit").innerText()).includes("68.5"));
      if (width === 390 || width === 1440)
        await p.screenshot({
          path: "shots/fitness-" + width + "-" + i + ".png",
          fullPage: true,
        });
    }
    if (connected) {
      await click("中斷連線並清除畫面資料");
      assert.equal(await p.getByText(/長文字/).count(), 0);
    }
    await p.reload();
    await p.getByRole("heading", { level: 1, name: "教練分析" }).waitFor();
    await p.locator(".fitTop button").first().focus();
    await p.keyboard.press("Shift+Tab");
    assert(await p.evaluate(() => !!document.querySelector(":focus-visible")));
    await click("首頁");
    await p.locator(".hero").waitFor();
    assert.deepEqual(errors, []);
    await p.close();
    console.log(width, "OK");
  }
} finally {
  await browser.close();
}
