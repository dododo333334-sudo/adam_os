import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const key = () => randomBytes(32).toString("hex");
const credential = key();
const digest = createHash("sha256").update(credential).digest("hex");
const props = {
  FINANCE_USER: "review@example.invalid",
  FINANCE_KEY_SHA256: digest,
  FINANCE_SHEET_ID: "sandbox",
};
let user = props.FINANCE_USER;
const sheets = new Map();
function add(name, values = []) {
  const sheet = {
    values,
    getRange: () => ({
      setNumberFormat() {},
      setValues(rows) {
        values.push(...structuredClone(rows));
      },
      getValues: () => values.slice(0, 1),
    }),
    getLastColumn: () => values[0]?.length || 0,
    getDataRange: () => ({ getValues: () => structuredClone(values) }),
    appendRow: (r) => values.push(r),
  };
  sheets.set(name, sheet);
  return sheet;
}
const db = {
  getSheetByName: (name) => sheets.get(name),
  insertSheet(name) {
    assert(!sheets.has(name));
    return add(name);
  },
};
const api = vm.createContext({
  Date,
  PropertiesService: {
    getScriptProperties: () => ({
      getProperties: () => props,
      getProperty: (k) => props[k],
    }),
  },
  Session: { getActiveUser: () => ({ getEmail: () => user }) },
  LockService: {
    getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }),
  },
  SpreadsheetApp: {
    openById(id) {
      assert.equal(id, "sandbox");
      return db;
    },
    flush() {},
  },
  Utilities: {
    DigestAlgorithm: { SHA_256: "sha256" },
    Charset: { UTF_8: "utf8" },
    computeDigest: (algorithm, input, encoding) =>
      Array.from(
        new Int8Array(createHash(algorithm).update(input, encoding).digest()),
      ),
    formatDate: (date, timeZone) =>
      new Intl.DateTimeFormat("sv-SE", { timeZone }).format(date),
  },
  ContentService: {
    MimeType: { JSON: "json" },
    createTextOutput: (s) => ({ setMimeType: () => s }),
  },
});
const source = readFileSync("finance-script/Code.gs", "utf8");
vm.runInContext(source, api);
const call = (q) =>
  JSON.parse(api.doPost({ postData: { contents: JSON.stringify(q) } }));
const attendance = add("出勤", [
  ["日期", "出勤"],
  [new Date("2032-01-31T15:59Z"), true],
  [new Date("2032-01-31T15:59Z"), true],
  [new Date("2032-01-31T16:00Z"), false],
  [new Date("2032-03-01T06:00Z"), true],
]);
const query = { action: "month", key: credential, month: "2032-01" };
assert.equal(call(query).error, "missing");
api.initializeFinance();
api.initializeFinance();
assert.equal(sheets.size, 2);
const budget = sheets.get("預算設定").values;
assert.equal(budget.length, 1);
budget[0].push("未知");
assert.equal(api.initializeFinance().differences.length, 1);
assert.equal(call(query).error, "schema");
budget[0].pop();
for (const extra of [
  { sheet: "x" },
  { range: "A1" },
  { month: "2032-13" },
  { user: "x" },
])
  assert.equal(call({ ...query, ...extra }).error, "invalid");
for (user of ["", "other@example.invalid"])
  assert.equal(call(query).error, "unauthorized");
user = props.FINANCE_USER;
for (const bad of ["", "malformed", key()]) {
  props.FINANCE_KEY_SHA256 = bad;
  assert.equal(call(query).error, "unauthorized");
}
props.FINANCE_KEY_SHA256 = digest;
const rule = {
  id: "r" + key(),
  scope: "總預算",
  category: "",
  base: 8200,
  daily: 37,
  adjustment: -200,
  expected: 0,
};
const save = {
  action: "saveBudget",
  month: query.month,
  key: credential,
  rule,
};
for (const action of [
  "dashboard",
  "month",
  "saveBudget",
  "saveGoal",
  "confirmFixed",
]) {
  const q =
    action === "dashboard" || action === "month"
      ? { ...query, action }
      : { ...save, action };
  for (user of ["", "other@example.invalid"])
    assert.equal(call(q).error, "unauthorized");
  user = props.FINANCE_USER;
  for (const invalid of [undefined, "", "Z".repeat(64), key(), digest])
    assert.equal(call({ ...q, key: invalid }).error, "unauthorized");
  props.FINANCE_ACTIONS = "unknown";
  assert.equal(call(q).error, "unauthorized");
  delete props.FINANCE_ACTIONS;
}
props.FINANCE_ACTIONS = "dashboard,month";
assert.equal(call(query).version, 1);
assert.equal(call(save).error, "unauthorized");
delete props.FINANCE_ACTIONS;
assert.equal(
  call({ ...query, action: "initializeFinance" }).error,
  "unauthorized",
);
assert.equal(call({ ...query, action: "delete" }).error, "unauthorized");
assert.equal(budget.length, 1);
for (const patch of [
  { base: "1" },
  { extra: true },
  { category: "=1", scope: "分類" },
  { daily: -1 },
])
  assert.equal(call({ ...save, rule: { ...rule, ...patch } }).error, "invalid");
assert.equal(call(save).revision, 1);
assert.equal(call(save).revision, 1);
assert.equal(budget.length, 2);
const change = (month, patch) =>
  call({ ...save, month, rule: { ...rule, id: "r" + key(), ...patch } });
assert.equal(change(query.month, {}).error, "conflict");
assert.equal(change(query.month, { id: rule.id, base: 1 }).error, "conflict");
assert.equal(
  change(query.month, {
    scope: "分類",
    category: "文具",
    base: 710,
    adjustment: 12,
  }).revision,
  1,
);
assert.equal(change("2032-03", { base: 9100 }).revision, 1);
assert.equal(
  change("2032-03", { base: 9300, expected: 1, adjustment: 0 }).revision,
  2,
);
const jan = call(query).data;
assert.equal(jan.days, 1);
assert.deepEqual(
  jan.limits.map((x) => x.amount),
  [8037, 759],
);
assert.deepEqual(
  call({ ...query, month: "2032-02" }).data.limits.map((x) => x.amount),
  [8200, 710],
);
assert.equal(call({ ...query, month: "2032-03" }).data.limits[0].amount, 9337);
assert.equal(call({ ...query, month: "2032-04" }).data, null);
const impact = (patch) =>
  api.impact_(jan.limits, { expense: 60, category: "書籍", ...patch });
assert.equal(impact({}).usage, null);
assert.equal(impact({}).total, 60);
assert.equal(impact({ ambiguous: true }).pending, true);
assert.equal(impact({ override: 0 }).actual, 60);
assert.equal(impact({ override: 0 }).total, 0);
attendance.values.push([new Date("2032-01-25"), "??"]);
assert.equal(call(query).error, "marker");
attendance.values.pop();
console.log(
  "Apps Script VM: permissions, schema, replay, history, Taipei, adjustments OK",
);
// Exercise the real TypeScript client without a network or browser.
const { build } = await import("vite");
const [result] = await build({
  mode: "finance-mock",
  configFile: false,
  logLevel: "silent",
  define: {
    "import.meta.env.VITE_FINANCE_ENDPOINT": JSON.stringify(
      "https://script.google.com/macros/s/financeMock/exec",
    ),
  },
  build: {
    lib: { entry: "src/finance/client.ts", formats: ["es"] },
    write: false,
    minify: false,
  },
});
const client = await import(
  "data:text/javascript;base64," +
    Buffer.from(result.output[0].code).toString("base64")
);
const signal = new AbortController().signal;
const original = globalThis.fetch;
try {
  globalThis.fetch = async (url, init) => {
    assert(url.endsWith("/exec"));
    assert.equal(init.cache, "no-store");
    assert.equal(init.method, "POST");
    return Response.json(call(JSON.parse(init.body)));
  };
  assert.equal(
    (await client.saveBudget(query.month, rule, credential, signal)).revision,
    1,
  );
  await assert.rejects(
    client.saveBudget(query.month, rule, key(), signal),
    /unauthorized/,
  );
  assert.deepEqual(
    (await client.loadMonth(query.month, credential, signal)).data,
    jan,
  );
  globalThis.fetch = async () =>
    Response.json({ ...call(query), month: "2032-12" });
  await assert.rejects(
    client.loadMonth(query.month, credential, signal),
    /schema/,
  );
  globalThis.fetch = async (_, init) =>
    new Promise((_, reject) =>
      init.signal.addEventListener("abort", () => reject(Error())),
    );
  const timer = globalThis.setTimeout;
  try {
    globalThis.setTimeout = (fn) => timer(fn, 5);
    await assert.rejects(
      client.loadMonth(query.month, credential, signal),
      /timeout/,
    );
  } finally {
    globalThis.setTimeout = timer;
  }
} finally {
  globalThis.fetch = original;
}
console.log("Frontend read/write, wrong month, cache mode and timeout OK");
const dashboard = () => call({ ...query, action: "dashboard" });
assert.equal(dashboard().assets, null);
api.initializePlanning();
api.initializePlanning();
const accounts = add("帳戶", [
  ["帳戶", "收入", "支出", "淨額", "起始餘額 2030", "目前餘額", "備註"],
  ["旅遊帳戶", 0, 0, 0, 0, 17200, ""],
]);
const assets = add("資產歷史", [
  ["月份", "現金與存款", "投資總額", "信用卡未繳", "貸款本金", "可動用資金"],
]);
const ledger = add("明細", [
  ["日期", "帳戶", "收支", "分類", "項目", "金額", "備註", "家庭", "誰付的"],
]);
for (let i = 12; i >= 0; i--) {
  const date = (n) => new Date(Date.UTC(2032, -i, n, 5));
  const m = date(1).toISOString().slice(0, 7);
  assets.values.push([
    m,
    268000 - i * 6300,
    146000 + (i % 3) * 9600,
    13200,
    42000,
    128400,
  ]);
  if (i) {
    attendance.values.push([date(6), true]);
    assert.equal(
      change(m, { base: 7400 + i * 55, adjustment: i % 2 ? 130 : 0 }).revision,
      1,
    );
    ledger.values.push([
      date(26),
      "生活帳戶",
      "支出",
      "休閒",
      "活動" + i,
      300 * i,
      "",
      "",
      "",
    ]);
  }
  for (const [
    n,
    category,
    item,
    amount,
    note = "",
    type = "支出",
    account = "生活帳戶",
  ] of [
    [1, "薪資", "本薪", 48700 + (i % 3) * 4200, "", "收入"],
    [2, "訂閱", "音樂方案", i ? 170 : 230],
    [3, "餐飲", "咖啡", 130],
    [4, "餐飲", "早午餐", 340],
    [5, "交通", "捷運", 520],
    [7, "交通", "高鐵", 640],
    [8, "居家", "清潔用品", 485],
    [10, "文具", "手帳", 356],
    [11, "生活", "運動裝備", 880, "不列入預算"],
    [13, "餐飲", "聚餐", i ? 260 : 1680],
    [14, "轉帳", "轉入", 2800],
    [15, "信用卡繳款", "本期", 3800],
    [16, "貸款本金", "還貸", 9750],
    [17, "文具", "筆記本", 190, "預算影響：40", "支出", "現金"],
    [19, "居家", "燈具", 460],
    [19, "居家", "燈具", 460],
  ])
    ledger.values.push([
      date(i && category !== "訂閱" ? (i % 2 ? 1 : 19) : n),
      account,
      type,
      category,
      item,
      amount,
      note,
      "",
      "",
    ]);
}
const record = (data, action = "saveGoal") => ({
  ...query,
  action,
  key: credential,
  rule: { request: "q" + key(), id: "a" + key(), expected: 0, data },
});
const goal = record({
  name: "旅行基金",
  target: 36000,
  saved: 0,
  paid: 2300,
  date: "2032-10-01",
  account: "旅遊帳戶",
  archived: false,
});
assert.equal(call({ ...goal, key: key() }).error, "unauthorized");
assert.equal(call(goal).revision, 1);
assert.equal(call(goal).revision, 1);
assert.equal(call(record(goal.rule.data)).error, "conflict");
assert.equal(
  call({ ...goal, rule: { ...goal.rule, request: "b" + key() } }).error,
  "conflict",
);
assert.equal(call(record({ ...goal.rule.data, extra: true })).error, "invalid");
const manual = record({
  ...goal.rule.data,
  name: "學習計畫",
  target: 12000,
  saved: 8230,
  account: "",
  paid: 0,
});
assert.equal(call(manual).revision, 1);
const fixed = record(
  { category: "訂閱", item: "音樂方案", amount: 230 },
  "confirmFixed",
);
assert.equal(call({ ...fixed, key: key() }).error, "unauthorized");
assert.equal(
  call({
    ...fixed,
    rule: { ...fixed.rule, data: { ...fixed.rule.data, amount: -2 } },
  }).error,
  "invalid",
);
assert.equal(
  change(query.month, {
    scope: "分類",
    category: "餐飲",
    base: 2700,
    adjustment: 0,
  }).revision,
  1,
);
const snapshot = dashboard();
assert.equal(snapshot.months[0].limits[0].base, 8200);
assert.equal(snapshot.months[1].days, 1);
assert.equal(snapshot.assets.length, 12);
assert.equal(snapshot.goals.length, 2);
assert.equal(snapshot.accounts[0].balance, 17200);
assert.equal(snapshot.assets.at(-1).net, 358800);
assert.deepEqual(snapshot.issues, []);
accounts.values[1][5] = "";
assert.equal(dashboard().accounts, null);
accounts.values[1][5] = 17200;
assets.values.at(-1)[2] = "";
assert.equal(dashboard().assets.at(-1).net, null);
assets.values.at(-1)[2] = 146000;
ledger.values[0].push("未知");
assert.equal(dashboard().transactions, null);
ledger.values[0].pop();
const [logic] = await build({
  configFile: false,
  logLevel: "silent",
  build: {
    lib: { entry: "src/finance/metrics.ts", formats: ["es"] },
    write: false,
  },
});
const { metrics, budget: calcBudget } = await import(
  "data:text/javascript;base64," +
    Buffer.from(logic.output[0].code).toString("base64")
);
const stats = metrics(snapshot, "2032-01-20");
assert.equal(stats.current.income, 48700);
assert.equal(
  stats.current.spent,
  230 + 130 + 340 + 520 + 640 + 485 + 356 + 880 + 1680 + 190 + 920,
);
assert.equal(stats.total.used, stats.current.spent - 1030);
assert.equal(stats.total.perDay, Math.floor((8037 - stats.total.used) / 12));
assert.equal(stats.total.forecast, Math.round((stats.total.used * 31) / 20));
assert.equal(stats.suggestions.length, 1);
assert(stats.alerts.some((x) => x.includes("重複")));
assert(stats.alerts.some((x) => x.includes("漲逾")));
assert(stats.alerts.some((x) => x.includes("50%")));
const previous = stats.current.spent - 1480;
assert.deepEqual(stats.comparisons, [
  previous,
  previous,
  previous + 1050,
  previous,
]);
assert.equal(snapshot.months[1].limits[0].amount, 7400 + 55 + 130 + 37);
assert.equal(snapshot.months[2].limits[0].amount, 7400 + 110 + 37);
assert.equal(stats.history[1].income, 52900);
assert.equal(calcBudget(undefined, stats.current.rows, "居家").rate, null);
assert.equal(calcBudget(undefined, [{ impact: null }]).used, null);
assert.equal(metrics({ ...snapshot, transactions: null }).total.used, null);
console.log(
  "Phase 2 ledger, assets, permissions, budgets, anomaly and comparison checks OK",
);

if (!process.env.FINANCE_BROWSER) process.exit(0);
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const empty = await browser.newPage();
  await empty.goto("http://localhost:3000/adam_os/");
  await empty.getByRole("link", { name: "財務中心" }).click();
  await empty.waitForURL("**/#/finance");
  for (const suffix of ["/budget", "/analysis", ""]) {
    await empty.goto("http://localhost:3000/adam_os/#/finance" + suffix);
    await empty.reload();
    await empty.getByText("尚未設定連線").waitFor({ timeout: 5000 });
    assert.equal(await empty.locator("nav button:disabled").count(), 3);
  }
  await empty.reload();
  await empty.getByText("尚未設定連線").waitFor({ timeout: 5000 });
  await empty.close();
  for (const [width, height] of [
    [360, 800],
    [390, 844],
    [430, 932],
    [768, 1024],
    [1440, 900],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      locale: "zh-TW",
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(5000);
    const see = (text) => p.getByText(text, { exact: true }).first().waitFor();
    let slow = false;
    await p.route("https://script.google.com/**", async (route) => {
      const req = route.request();
      assert.equal(
        req.url(),
        "https://script.google.com/macros/s/financeMock/exec",
      );
      assert.equal(req.method(), "POST");
      const json = call(req.postDataJSON());
      if (slow) await new Promise((resolve) => setTimeout(resolve, 300));
      await route.fulfill({
        json,
        headers: {
          "Access-Control-Allow-Origin": "http://localhost:3002",
          "Access-Control-Allow-Credentials": "true",
        },
      });
    });
    await p.clock.setFixedTime(new Date("2032-01-20T06:00:00Z"));
    await p.goto("http://localhost:3002/adam_os/#/finance");
    await see("尚未連線");
    const input = p.locator("input[type=month]");
    const connect = async () => {
      await p.getByText("連線", { exact: true }).press("Enter");
      await p.locator("input[type=password]").fill(credential);
      await p.keyboard.press("Enter");
    };
    await input.fill(query.month);
    await connect();
    await see("NT$ 8,037");
    await see("NT$ 358,800");
    assert.equal(await p.locator(".fTx").count(), 5);
    await p.getByLabel("2031-12 資產").click();
    await see("NT$ 362,100");
    await p.getByLabel("2032-01 資產").click();
    assert.equal(
      await p.evaluate(
        () => getComputedStyle(document.querySelector("main")).animationName,
      ),
      "none",
    );
    const nav = async (name) =>
      p.getByRole("navigation").getByText(name, { exact: true }).click();
    await p.getByLabel("隱藏金額").click();
    assert(!(await p.locator("main").innerText()).includes("NT$"));
    await p.getByLabel("顯示金額").click();
    for (const colorScheme of ["light", "dark"]) {
      await p.emulateMedia({ colorScheme });
      await p.waitForFunction(
        (d) => document.documentElement.classList.contains("dark") === d,
        colorScheme === "dark",
      );
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      for (const tab of ["總覽", "分析", "預算"]) {
        await nav(tab);
        assert(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await p.screenshot({
          path:
            "shots/phase2-" + tab + "-" + width + "-" + colorScheme + ".png",
        });
      }
      await nav("總覽");
      await p.screenshot({
        path: "shots/finance-" + width + "-" + colorScheme + ".png",
      });
    }
    if (width === 1440) {
      const submit = async () => {
        assert.equal(await p.locator("input[type=password]").count(), 0);
        await p.getByText("確認儲存").click();
        await see("已連線");
      };
      await nav("分析");
      await p.locator(".fRing svg").click({ position: { x: 161, y: 55 } });
      await see("所有分類");
      await p.getByText("所有分類").click();
      await p.locator(".fCalendar button").nth(18).click();
      await p.getByLabel("搜尋交易").fill("燈具");
      await see("交易 · 2 筆");
      await p.getByText("確認建立").click();
      await submit();
      assert.equal(dashboard().fixed.length, 1);
      await nav("預算");
      await p.getByText("編輯", { exact: true }).click();
      assert.equal(await p.locator("[name=base]").inputValue(), "8200");
      await p.locator("[name=adjustment]").fill("50");
      await submit();
      assert.equal(dashboard().months[0].limits[0].adjustment, 50);
      await p.getByLabel("編輯餐飲").click();
      await p.locator("[name=base]").fill("900");
      await submit();
      await see("超支 NT$ 1,213");
      await p.getByText("新增目標", { exact: true }).click();
      await p.getByLabel("目標名稱").fill("測試計畫");
      await p.getByLabel("目標金額").fill("9200");
      await submit();
      await p.getByLabel("編輯測試計畫").click();
      await p.locator("[name=saved]").fill("200");
      await submit();
      assert.equal(dashboard().goals.at(-1).saved, 200);
      await p.getByLabel("編輯測試計畫").click();
      await p.locator("[name=archive]").check();
      p.once("dialog", (d) => d.dismiss());
      await p.getByText("確認儲存").click();
      assert(!dashboard().goals.at(-1).archived);
      p.once("dialog", (d) => d.accept());
      await submit();
      assert(dashboard().goals.at(-1).archived);
      await nav("總覽");
    }
    if (width === 390) {
      ledger.values[0].push("未識別");
      await p.getByText("更新", { exact: true }).click();
      await p.getByText(/部分資料不完整/).waitFor();
      assert.equal(await p.locator(".fTx").count(), 0);
      assert(!(await p.locator(".fTiles").innerText()).includes("$"));
      ledger.values[0].pop();
    }
    await input.fill("2032-02");
    await see("0 天");
    await see("NT$ 8,200");
    await input.fill("2032-04");
    await see("該月無資料");
    assert.equal(await p.locator(".fTx").count(), 0);
    await input.fill(query.month);
    await see("1 天");
    props.FINANCE_KEY_SHA256 = key();
    await p.getByText("更新", { exact: true }).click();
    await see("身分或金鑰驗證失敗，請重新連線。");
    props.FINANCE_KEY_SHA256 = digest;
    assert.equal(await p.locator(".fTx").count(), 0);
    slow = true;
    await connect();
    await see("載入中…");
    await p.getByText("中斷連線並清除畫面資料").click();
    await p.waitForTimeout(400);
    await see("尚未連線");
    assert.equal(await p.locator(".fTx").count(), 0);
    assert(
      await p.evaluate(async (key) => {
        await navigator.serviceWorker.ready;
        const urls = (
          await Promise.all(
            (await caches.keys()).map(async (name) =>
              (await (await caches.open(name)).keys()).map((r) => r.url),
            ),
          )
        ).flat();
        return (
          !urls.some((u) => u.includes("script.google")) &&
          ![localStorage, sessionStorage].some((s) =>
            JSON.stringify(s).includes(key),
          )
        );
      }, credential),
    );
    await p.close();
    console.log(width, "finance UI OK");
  }
} finally {
  await browser.close();
}
