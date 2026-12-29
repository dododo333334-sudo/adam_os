import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
const url = process.env.FITNESS_TEST_URL || "http://localhost:3000/adam_os/";
try {
  for (const width of [360, 390, 430, 768, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 860 },
      reducedMotion: "reduce",
      colorScheme: width === 390 || width === 1440 ? "dark" : "light",
      serviceWorkers: "block",
    });
    let p = await context.newPage();
    p.setDefaultTimeout(4000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const key = randomBytes(32).toString("hex");
    let offline = false,
      wrongRange = false,
      revoked = false;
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
    await context.route("https://script.google.com/**", (route) => {
      const req = route.request();
      assert.equal(req.url(), "https://script.google.com/macros/s/mock/exec");
      assert.equal(req.method(), "POST");
      assert.equal(req.postDataJSON().key, key);
      const { action, sections, from, to } = req.postDataJSON();
      assert.equal(action, "fitness");
      assert.equal(req.headers()["content-type"], "text/plain;charset=UTF-8");
      assert(!req.url().includes(key));
      assert.equal(req.headers().referer, undefined);
      if (sections.length > 1) {
        assert.deepEqual(sections, [
          "menu",
          "records",
          "steps",
          "body",
          "health",
          "reviews",
          "settings",
          "exercises",
        ]);
        assert.equal(from, day(-89));
        assert.equal(to, day((7 - new Date(today).getUTCDay()) % 7));
      } else {
        assert.equal(from, day(-454));
        assert.equal(to, day(-90));
      }
      if (offline) return route.abort();
      const payload = {
        from: wrongRange ? day(-100) : from,
        to,
        timeZone: "Asia/Taipei",
        result: incomplete ? "partial" : "success",
        version: 1,
        today,
        fetchedAt: new Date().toISOString(),
        unavailable: incomplete ? ["health"] : [],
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
          health: [
            { 日期: day(1), "睡眠 (分鐘)": 999 },
            {
              日期: today,
              "睡眠 (分鐘)": 445,
              "HRV (ms)": 57.86,
              "血氧 (%)": 98,
              "運動 (分鐘)": 0,
              "深層睡眠 (分鐘)": 65,
              "REM 睡眠 (分鐘)": 90,
              "活動熱量 (kcal)": 360,
              "呼吸速率 (次/分)": 17,
              "VO₂ Max (mL/kg/min)": 43,
            },
            {
              日期: day(-1),
              "睡眠 (分鐘)": 390,
              "靜止心率 (bpm)": 56,
              "HRV (ms)": 54,
            },
            { 日期: day(-1), "睡眠 (分鐘)": 420, "靜止心率 (bpm)": null },
            {
              日期: day(-4),
              "睡眠 (分鐘)": null,
              "靜止心率 (bpm)": 0,
              "HRV (ms)": 50,
            },
            { 日期: day(-14), "睡眠 (分鐘)": 360, "血氧 (%)": 97 },
            { 日期: day(-15), "睡眠 (分鐘)": 480 },
          ],
          steps: [{ 日期: today, 步數: 0 }],
          settings: [{ 項目: "每日步數目標", 設定值: 7000 }],
          reviews: [
            { 週起始日: day(1), 課表調整與原因: "未來建議" },
            { 週起始日: today, 課表調整與原因: " " },
            {
              週起始日: day(-7),
              課表調整與原因: "上期建議",
              是否需要減量週: true,
            },
            {
              週起始日: today,
              課表調整與原因:
                "上次下拉每組完成 8 下，這次先維持重量，觀察最後一組的次數。",
              是否需要減量週: false,
              上次調整成效: "完成目標次數。",
              肌力變化: "上次 7 下，這次 8 下。",
              各肌群訓練量: "長文字".repeat(60),
              恢復狀況: "週末有紀錄。",
              停滯動作: "無",
              減脂保肌成效: "尚待觀察。",
            },
          ],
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
          ++calls === 1 || revoked
            ? { result: "error", error: "unauthorized" }
            : payload,
      });
    });
    if (width === 390) await p.clock.install();
    await p.goto(url);
    await p
      .getByRole("button", { name: "健康管理" })
      .click()
      .then(() => p.locator('.folder-tools a[href="#/fitness"]').click());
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
        if (width === 390 && n === 0) {
          const field = p.locator("[name=key]");
          await field.fill("Z".repeat(64));
          await click("確認連線");
          assert.match(
            await field.evaluate((el) => el.validationMessage),
            /剛好 64 碼/,
          );
          assert.equal(calls, 0);
        }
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
      if (width === 390 && i === 1) {
        await p.getByLabel("統計期間").selectOption("本月");
        await p.clock.runFor(46000);
        assert.equal(await p.locator(".trainingStats").count(), 1);
        assert.equal(await p.getByLabel("統計期間").inputValue(), "本月");
        await p.getByLabel("統計期間").selectOption("本週");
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
      if (i === 3 && connected) {
        const report = p.locator(".coachReport"),
          recovery = p.locator(".recovery");
        const week = p.getByLabel("週報起始日");
        assert.equal(await week.locator("option").count(), 2);
        assert.match(await report.innerText(), /訓練 1 天 · 1 組 · 160 kg/);
        assert.match(await report.innerText(), /是否需要減量週 否/);
        assert.equal(await report.locator("details").count(), 6);
        await report.getByText("各肌群訓練量").press("Enter");
        assert(await report.getByText(/長文字/).isVisible());
        assert(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await week.selectOption("1");
        assert.match(await report.innerText(), /上期建議/);
        assert.match(await report.innerText(), /是否需要減量週 是/);
        assert.match(await report.innerText(), /訓練 0 天/);
        await week.selectOption("0");
        assert.deepEqual(
          await recovery.locator(".recoveryQuick b").allTextContents(),
          ["7 時 25 分", "56 bpm", "57.86 ms"],
        );
        const metric = p.getByLabel("健康指標");
        const baseline = recovery.locator(".baseline");
        assert.match(await baseline.innerText(), /6 時 30 分（2 天）/);
        assert.match(await baseline.innerText(), /\+55 分鐘/);
        await recovery.getByLabel("量測日").selectOption(day(-1));
        assert.match(await baseline.innerText(), /7 時 0 分（2 天）/);
        await recovery.getByRole("button", { name: /HRV/ }).press("Enter");
        assert.equal(await metric.inputValue(), "HRV");
        assert.match(await baseline.innerText(), /52 ms（2 天）/);
        assert.match(await baseline.innerText(), /\+5.86 ms/);
        await metric.selectOption("靜止心率");
        assert.match(await baseline.innerText(), /沒有可比較/);
        await metric.selectOption("血氧");
        assert.match(await baseline.innerText(), /\+1 個百分點/);
        assert.equal(await metric.locator("option:enabled").count(), 11);
        await metric.selectOption("運動");
        assert.equal(await recovery.locator("strong").innerText(), "0 分鐘");
        await metric.selectOption("睡眠");
      }
      if (i === 3 && !connected) {
        await p.getByText(/連線後即可查看教練週報/).waitFor();
        assert.equal(await p.locator(".recovery strong").count(), 0);
      }
      if (i > 0 || width === 390 || width === 1440)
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
        await p.getByText("暫時無法讀取健康數據。").waitFor();
        assert.equal(await p.locator(".recovery strong").innerText(), "0 步");
      }
      await click("總覽");
      await p.locator('.fitMap[href="#/fitness/coach"]').click();
      await p.locator(".coachReport").waitFor();
      if (width === 360) {
        wrongRange = true;
        await click("更新");
        await p.getByText(/無法更新/).waitFor();
        wrongRange = false;
        revoked = true;
        await click("更新");
        await p.getByText(/金鑰無效/).waitFor();
        await p.getByRole("button", { name: "連線", exact: true }).waitFor();
      } else await click("中斷連線並清除畫面資料");
      assert.equal(await p.locator(".recovery strong").count(), 0);
      assert.equal(await p.getByText(/長文字/).count(), 0);
    }
    await p.reload();
    await p.getByRole("heading", { level: 1, name: "教練分析" }).waitFor();
    await p.locator(".fitTop button").first().focus();
    await p.keyboard.press("Shift+Tab");
    assert(await p.evaluate(() => !!document.querySelector(":focus-visible")));
    await click("首頁");
    await p.locator(".folders").waitFor();
    if (connected) {
      revoked = false;
      incomplete = false;
      const enter = () =>
        p
          .getByRole("button", { name: "健康管理" })
          .click()
          .then(() => p.locator('.folder-tools a[href="#/fitness"]').click());
      const loaded = () =>
        p
          .getByText(/測試課表/)
          .first()
          .waitFor();
      const checkbox = p.getByRole("checkbox", { name: "記住此裝置" });
      const disconnect = "中斷連線並清除此裝置的金鑰";
      const saved = () =>
        p.evaluate(async () => {
          const db = await new Promise((resolve, reject) => {
            const req = indexedDB.open("adam-os.fitness");
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
          const req = db
            .transaction("credentials")
            .objectStore("credentials")
            .getAll();
          db.close();
          return new Promise((resolve, reject) => {
            req.onerror = () => reject(req.error);
            req.onsuccess = () =>
              resolve(
                req.result.map((item) => [
                  Object.keys(item).sort(),
                  item.wrappingKey.extractable,
                  item.sealed instanceof ArrayBuffer,
                ]),
              );
          });
        });
      const login = async (remember) => {
        await click("連線");
        assert.equal(await checkbox.isChecked(), false);
        await p.locator("[name=key]").fill(key);
        await p.keyboard.press("Tab");
        assert(await checkbox.evaluate((el) => el.matches(":focus-visible")));
        if (remember) await p.keyboard.press("Space");
        assert.equal(await checkbox.isChecked(), remember);
        await click("確認連線");
      };
      const before = calls;
      await enter();
      await p.locator(".fitTop button:enabled").last().waitFor();
      await click("連線");
      assert.equal(calls, before);
      assert.deepEqual(await saved(), []);
      assert.equal(await checkbox.isChecked(), false);
      assert(
        await checkbox.evaluate((el) => el.parentElement.clientHeight >= 44),
      );
      assert(
        await p
          .locator(".sheet")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      );
      await p.screenshot({ path: "shots/remember-" + width + ".png" });
      await p.keyboard.press("Escape");
      if (width === 390) {
        revoked = true;
        await login(true);
        await p.getByText(/金鑰無效/).waitFor();
        assert.deepEqual(await saved(), []);
        revoked = false;
        await login(false);
        await loaded();
        await p.reload();
        await p
          .getByRole("button", { name: "連線", exact: true, disabled: false })
          .waitFor();
        assert.deepEqual(await saved(), []);
      }
      await login(true);
      await loaded();
      assert.deepEqual(await saved(), [
        [["iv", "sealed", "wrappingKey"], false, true],
      ]);
      assert(
        !(
          await p.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
        ).includes(key),
      );
      await p.reload();
      await loaded();
      await click("首頁");
      await p.locator(".folders").waitFor();
      const count = calls;
      await enter();
      await loaded();
      assert.equal(calls, count + 1);
      if (width === 1440) {
        await p.close();
        p = await context.newPage();
        p.setDefaultTimeout(4000);
        p.on("pageerror", (e) => errors.push(e.message));
        await p.goto(url + "#/fitness");
        await loaded();
        assert.equal(calls, count + 2);
      }
      if (width === 390) {
        offline = true;
        await p.reload();
        await p.getByText(/無法更新/).waitFor();
        assert.equal((await saved()).length, 1);
        offline = false;
        await click("重試");
        await loaded();
        const other = await p.context().newPage();
        await other.route("https://script.google.com/**", (r) => r.abort());
        await other.goto(url + "#/fitness");
        await other.getByText(/無法更新/).waitFor({ timeout: 4000 });
        await click(disconnect);
        await other
          .getByRole("button", { name: "連線", exact: true })
          .waitFor({ timeout: 4000 });
        await other.close();
      } else if (width === 360) {
        revoked = true;
        await p.reload();
        await p.getByText(/金鑰無效/).waitFor();
        revoked = false;
      } else await click(disconnect);
      await p.getByRole("button", { name: "連線", exact: true }).waitFor();
      assert.deepEqual(await saved(), []);
      const after = calls;
      await p.reload();
      await p
        .getByRole("button", { name: "連線", exact: true, disabled: false })
        .waitFor();
      assert.equal(calls, after);
      if (width === 430) {
        await p.evaluate(() => {
          IDBObjectStore.prototype.put = () => {
            throw new DOMException("quota", "QuotaExceededError");
          };
        });
        await login(true);
        await loaded();
        await p.getByText(/無法記住此裝置/).waitFor();
        assert.deepEqual(await saved(), []);
        await click("中斷連線並清除畫面資料");
      }
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(width, "OK");
  }
} finally {
  await browser.close();
}
