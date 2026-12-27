import { readFileSync } from "node:fs";
import vm from "node:vm";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const key = () => randomBytes(32).toString("hex");
const read = key(),
  write = key();
const props = {
  FINANCE_USER: "review@example.invalid",
  FINANCE_READ_KEY: read,
  FINANCE_WRITE_KEY: write,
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
    formatDate: (date, timeZone) =>
      new Intl.DateTimeFormat("sv-SE", { timeZone }).format(date),
  },
  ContentService: {
    MimeType: { JSON: "json" },
    createTextOutput: (s) => ({ setMimeType: () => s }),
  },
});
vm.runInContext(readFileSync("finance-script/Code.gs", "utf8"), api);
const call = (q) =>
  JSON.parse(api.doPost({ postData: { contents: JSON.stringify(q) } }));
const attendance = add("出勤", [
  ["日期", "出勤"],
  [new Date("2032-01-31T15:59Z"), true],
  [new Date("2032-01-31T15:59Z"), true],
  [new Date("2032-01-31T16:00Z"), false],
  [new Date("2032-03-01T06:00Z"), true],
]);
const query = { action: "month", key: read, month: "2032-01" };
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
for (const bad of ["", write, key()]) {
  props.FINANCE_READ_KEY = bad;
  assert.equal(call(query).error, "unauthorized");
}
props.FINANCE_READ_KEY = read;
const rule = {
  id: "r" + key(),
  scope: "總預算",
  category: "",
  base: 8200,
  daily: 37,
  adjustment: -200,
  expected: 0,
};
const save = { action: "saveBudget", month: query.month, key: write, rule };
assert.equal(call(save).error, "unauthorized");
props.FINANCE_WRITES = "enabled";
assert.equal(call({ ...save, key: read }).error, "unauthorized");
assert.equal(call({ ...query, key: write }).error, "unauthorized");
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
    (await client.saveBudget(query.month, rule, write, signal)).revision,
    1,
  );
  await assert.rejects(
    client.saveBudget(query.month, rule, read, signal),
    /unauthorized/,
  );
  assert.deepEqual(
    (await client.loadMonth(query.month, read, signal)).data,
    jan,
  );
  globalThis.fetch = async () =>
    Response.json({ ...call(query), month: "2032-12" });
  await assert.rejects(client.loadMonth(query.month, read, signal), /schema/);
  globalThis.fetch = async (_, init) =>
    new Promise((_, reject) =>
      init.signal.addEventListener("abort", () => reject(Error())),
    );
  const timer = globalThis.setTimeout;
  try {
    globalThis.setTimeout = (fn) => timer(fn, 5);
    await assert.rejects(
      client.loadMonth(query.month, read, signal),
      /timeout/,
    );
  } finally {
    globalThis.setTimeout = timer;
  }
} finally {
  globalThis.fetch = original;
}
console.log("Frontend read/write, wrong month, cache mode and timeout OK");
if (!process.env.FINANCE_BROWSER) process.exit(0);
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const empty = await browser.newPage();
  await empty.goto("http://localhost:3000/adam_os/#/finance");
  await empty.reload();
  await empty.getByText("尚未設定連線").waitFor({ timeout: 5000 });
  await empty.close();
  for (const [width, height] of [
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
    await p.goto("http://localhost:3002/adam_os/#/finance");
    await see("尚未連線");
    const input = p.locator("input[type=month]");
    const connect = async () => {
      await p.getByText("連線", { exact: true }).press("Enter");
      await p.locator("input[type=password]").fill(read);
      await p.keyboard.press("Enter");
    };
    await input.fill(query.month);
    await connect();
    await see("NT$ 8,037");
    assert.equal(
      await p.evaluate(
        () => getComputedStyle(document.querySelector("main")).animationName,
      ),
      "none",
    );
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
      await p.screenshot({
        path: "shots/finance-" + width + "-" + colorScheme + ".png",
      });
    }
    await input.fill("2032-02");
    await see("0 天");
    await see("NT$ 8,200");
    await input.fill("2032-04");
    await see("該月無資料");
    assert.equal(await p.locator("dl").count(), 0);
    await input.fill(query.month);
    await see("1 天");
    props.FINANCE_READ_KEY = key();
    await p.getByText("更新", { exact: true }).click();
    await see("身分或金鑰驗證失敗，請重新連線。");
    props.FINANCE_READ_KEY = read;
    assert.equal(await p.locator("dl").count(), 0);
    slow = true;
    await connect();
    await see("載入中…");
    await p.getByText("中斷連線並清除畫面資料").click();
    await p.waitForTimeout(400);
    await see("尚未連線");
    assert.equal(await p.locator("dl").count(), 0);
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
      }, read),
    );
    await p.close();
    console.log(width, "finance UI OK");
  }
} finally {
  await browser.close();
}
