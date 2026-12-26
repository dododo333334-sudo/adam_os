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
    let calls = 0,
      incomplete = false;
    const today = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Taipei",
    }).format(new Date());
    const day = (offset) =>
      new Date(Date.parse(today) + offset * 86400000)
        .toISOString()
        .slice(0, 10);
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
          records: [
            record,
            record,
            { ...record, ID: "warm", 熱身組: "是" },
            { ...record, ID: "empty", 空槓: true },
            { ...record, ID: "future", 日期: day(1) },
          ],
          body: [
            { 日期: today, "體重 (kg)": 68.5, "體脂率 (%)": 21.5 },
            { 日期: day(-6), "體重 (kg)": 69.5 },
            { 日期: day(-6), "體重 (kg)": 69.5 },
            { 日期: day(-7), "體重 (kg)": 70.5, "體脂率 (%)": 22 },
            { 日期: day(-13), "體重 (kg)": 69.5 },
            { 日期: day(-14), "體重 (kg)": 72.5 },
            { 日期: day(1), "體重 (kg)": 72 },
            { 日期: day(-3), "體重 (kg)": null },
          ],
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
      if (incomplete) {
        payload.data.records = [
          { ...record, 次數: 11 },
          { ...record, ID: "unknown", 單位: null, 第幾組: 2 },
        ];
        payload.data.body = [{ 日期: today, "體重 (kg)": 68 }];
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
      if (i === 1 || i === 2) {
        const heading = p.locator(".trainingStats h2, .bodyProgress h2");
        assert(
          await heading.evaluate(
            (el) =>
              el.clientHeight <=
              parseFloat(getComputedStyle(el).lineHeight) + 1,
          ),
        );
      }
      if (connected && i === 1) {
        assert.equal(await p.locator("dd").innerText(), "160 kg");
        const stats = p.locator(".trainingStats");
        assert.deepEqual(await stats.locator("strong").allTextContents(), [
          "1",
          "1",
          "160",
        ]);
        assert.match(await stats.innerText(), /100%/);
        await p.getByLabel("統計期間").selectOption("本月");
        await stats.locator("summary").press("Enter");
        assert(await stats.locator("li[aria-current] .done").isVisible());
        await stats.locator(".attendance select").selectOption({ index: 1 });
        assert.equal(await stats.locator(".attendance .done").count(), 0);
        await stats.locator("summary").press("Enter");
      }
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
          await p.getByText("已載入 " + day(-454), { exact: false }).waitFor();
          await p.locator(".historyRange button:enabled").waitFor();
          await picker.selectOption("器械下拉（橫握把）");
          await p.getByText("共 2 天").waitFor();
          assert.equal(await p.locator(".trend strong").innerText(), "160 kg");
          await p.getByLabel("統計期間").selectOption("已載入期間");
          assert.deepEqual(
            await p.locator(".trainingStats strong").allTextContents(),
            ["2", "2", "232.57"],
          );
          for (const [metric, expected] of [
            ["重量", "20 kg"],
            ["次數", "8 次"],
            ["估算 1RM", "25.33 kg"],
          ]) {
            await click(metric);
            assert.equal(
              await p.locator(".trend strong").innerText(),
              expected,
            );
            assert.equal(
              await p.locator(".newBest").count(),
              metric === "次數" ? 0 : 1,
            );
          }
          await p
            .locator(".trend")
            .screenshot({ path: "shots/strength-" + width + ".png" });
          await click("容量");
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
      if (connected && i === 2) {
        const body = p.locator(".bodyProgress");
        assert.deepEqual(
          await body.locator(".statLine strong").allTextContents(),
          ["69 kg", "70 kg", "-1 kg"],
        );
        assert.equal(
          await body.locator(".trend strong").innerText(),
          "68.5 kg",
        );
        await click("7 天平均");
        assert.equal(await body.locator(".trend strong").innerText(), "69 kg");
        await body.locator(".trend select").selectOption(day(-6));
        assert.equal(await body.locator(".trend strong").innerText(), "70 kg");
        await p.getByLabel("身體指標").selectOption("體脂率");
        assert.equal(
          await body.locator(".statLine strong").last().textContent(),
          "-0.5 個百分點",
        );
        await p.getByLabel("身體指標").selectOption("腰圍");
        await p.getByText("近 90 天沒有腰圍紀錄。").waitFor();
        await p.getByLabel("身體指標").selectOption("體重");
        await click("單日");
        assert(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      }
      if (i === 2 || i === 1 || width === 390 || width === 1440)
        await p.screenshot({
          path: "shots/fitness-" + width + "-" + i + ".png",
          fullPage: true,
        });
    }
    if (connected) {
      if (width === 390) {
        incomplete = true;
        await click("訓練分析");
        await click("更新");
        await p.getByText(/部分組數缺少有效重量/).waitFor();
        assert.equal(
          await p.locator(".trainingStats strong").last().innerText(),
          "—",
        );
        await p
          .locator(".figurePanel select")
          .first()
          .selectOption("器械下拉（橫握把）");
        await click("估算 1RM");
        assert.equal(await p.locator(".trend strong").innerText(), "—");
        await click("次數");
        assert.equal(await p.locator(".trend strong").innerText(), "11 次");
        await click("身體變化");
        assert.deepEqual(
          await p.locator(".statLine strong").allTextContents(),
          ["68 kg", "—", "—"],
        );
        await click("教練分析");
      }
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
