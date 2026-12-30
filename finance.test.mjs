import {
  token,
  scope,
  operation,
  command,
  testClient,
  runURL,
  mockId,
  readId,
  mockGoogle,
} from "./finance.fixture.mjs";
import { buildReader } from "./finance-script/execution/build.mjs";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const key = () => randomBytes(32).toString("hex");
const localActions =
  "month,dashboard,saveBudget,saveGoal,confirmFixed,saveAccount,saveCard,saveBill,saveLoan,savePayment";
const props = {
  FINANCE_ACTIONS: localActions,
  FINANCE_USER: "review@example.invalid",
  FINANCE_SHEET_ID: "sandbox",
};
let user = props.FINANCE_USER;
let executor = user;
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
let serverNow = "2032-01-20T06:00:00Z";
const api = vm.createContext({
  Date: new Proxy(Date, {
    construct: (target, args) =>
      Reflect.construct(target, args.length ? args : [serverNow]),
  }),
  PropertiesService: {
    getScriptProperties: () => ({
      getProperties: () => props,
      getProperty: (k) => props[k],
    }),
  },
  Session: {
    getEffectiveUser: () => ({ getEmail: () => executor }),
    getActiveUser: () => ({ getEmail: () => user }),
  },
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
});
const source = ["Code", "Portfolio"]
  .map((name) => readFileSync("finance-script/" + name + ".gs", "utf8"))
  .join("\n");
vm.runInContext(source, api);
function call(q) {
  try {
    return JSON.parse(
      JSON.stringify(api.handle_(JSON.parse(JSON.stringify(q)))),
    );
  } catch (e) {
    return { error: e.message };
  }
}
const attendance = add("出勤", [
  ["日期", "出勤"],
  [new Date("2032-01-31T15:59Z"), true],
  [new Date("2032-01-31T15:59Z"), true],
  [new Date("2032-01-31T16:00Z"), false],
  [new Date("2032-03-01T06:00Z"), true],
]);
const query = { action: "month", month: "2032-01" };
executor = "different@example.invalid";
assert.equal(call(query).error, "unauthorized");
executor = user;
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
for (const wrong of ["", "other@example.invalid"]) {
  props.FINANCE_USER = wrong;
  assert.equal(call(query).error, "unauthorized");
}
props.FINANCE_USER = user;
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
  for (const invalid of [null, "", "Z".repeat(64), key()])
    assert.equal(call({ ...q, key: invalid }).error, "invalid");
  props.FINANCE_ACTIONS = "unknown";
  assert.equal(call(q).error, "unauthorized");
  props.FINANCE_ACTIONS = localActions;
}
delete props.FINANCE_ACTIONS;
assert.equal(call(save).error, "unauthorized");
props.FINANCE_ACTIONS = "dashboard,month";
assert.equal(call(query).version, 1);
assert.equal(call(save).error, "unauthorized");
props.FINANCE_ACTIONS = localActions;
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
const client = await import(
  "data:text/javascript;base64," +
    Buffer.from(await testClient()).toString("base64")
);
globalThis.google = {
  accounts: {
    oauth2: {
      initTokenClient: (options) => ({
        requestAccessToken: () =>
          options.callback({ access_token: token, expires_in: 3600, scope }),
      }),
    },
  },
};
const signal = new AbortController().signal;
const original = globalThis.fetch;
await client.authorizeGoogle(signal, () => {});
try {
  globalThis.fetch = async (url, init) => {
    assert.equal(url, runURL(mockId));
    assert(init.headers.Authorization === "Bearer " + token);
    assert.equal(init.cache, "no-store");
    assert.equal(init.method, "POST");
    return Response.json(operation(call(command(JSON.parse(init.body)))));
  };
  assert.equal(
    (await client.saveBudget(query.month, rule, signal)).revision,
    1,
  );
  user = "other@example.invalid";
  await assert.rejects(
    client.saveBudget(query.month, rule, signal),
    /unauthorized/,
  );
  user = props.FINANCE_USER;
  assert.deepEqual((await client.loadMonth(query.month, signal)).data, jan);
  globalThis.fetch = async () =>
    Response.json(operation({ ...call(query), month: "2032-12" }));
  await assert.rejects(client.loadMonth(query.month, signal), /schema/);
  globalThis.fetch = async (_, init) =>
    new Promise((_, reject) =>
      init.signal.addEventListener("abort", () => reject(Error())),
    );
  const timer = globalThis.setTimeout;
  try {
    globalThis.setTimeout = (fn) => timer(fn, 5);
    await assert.rejects(client.loadMonth(query.month, signal), /timeout/);
  } finally {
    globalThis.setTimeout = timer;
  }
} finally {
  globalThis.fetch = original;
  client.clearGoogle();
  delete globalThis.google;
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
api.initializePortfolio();
api.initializePortfolio();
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
assert.equal(call({ ...goal, key: key() }).error, "invalid");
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
assert.equal(call({ ...fixed, key: key() }).error, "invalid");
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

// Legacy ledger compatibility. Keep actual cash flow independent of allowance changes.
for (const [note, impact, delta] of [
  ["不入預算", 0],
  ["不計入預算", 0],
  ["其他、【不列入預算】。", 0],
  ["例外 不 計 入 預 算 !", 0],
  ["這筆：計入預算。", 86],
  ["預算影響：-42", -42],
  ["不計入預算、計入預算", null],
  ["取消計入預算", null],
  ["總預算加金額", 0, 86],
  ["本月，總預算減金額。", 0, -86],
  ["獎勵！總預算加 １，２００ 元", 0, 1200],
  ["總預算加：NT$2,035；不入預算", 0, 2035],
  ["不計入預算；總預算減 95", 0, -95],
  ["總預算加500、總預算加500", 0, 500],
  ["計入預算、總預算加 17", 86, 17],
  ["總預算加20，總預算減10", null],
  ["總預算加1,23", null],
  ["總預算加3.5", null],
  ["總預算加250萬", null],
  ["總預算減", null],
  ["計入預算？", null],
  ["其他備註", 86],
  ["咖啡店，發票 AB-00001234", 86],
  ["訂單備註：外帶？", 86],
  ["已刷卡；不 計 入 預 算。", 0],
  ["發票 AB12345678，計入預算、不入預算", null],
  ["預算影響：待查", null],
  ["預 算 待確認", null],
  ["", 86],
]) {
  const parsed = api.noteImpact_(note, "支出", 86);
  assert.equal(parsed.impact, impact, note);
  assert.equal(parsed.budgetDelta, delta, note);
}
for (const kind of ["收入", "內部移轉"]) {
  assert.equal(api.noteImpact_("發票 AB12345678", kind, 86).impact, 0);
}
const extra = (item, note, type = "支出") => [
  new Date("2032-01-05T04:00Z"),
  "生活帳戶",
  type,
  "餐飲",
  item,
  86,
  note,
  "",
  "",
];
ledger.values.push(
  extra("點心", "不計入預算"),
  extra("零食", "計入預算"),
  extra("利息", "總預算加100，總預算加100", "收入"),
  extra("繳信用卡費", "總預算加金額"),
  extra("貸款本金", "計入預算"),
  extra("貸款利息", ""),
  extra("代墊", "總預算減10"),
);
const revised = metrics(dashboard(), "2032-01-20");
assert.equal(revised.total.amount, stats.total.amount + 90);
assert.equal(revised.current.spent, stats.current.spent + 4 * 86);
assert.equal(revised.current.income, stats.current.income + 86);
assert.equal(revised.total.used, stats.total.used + 172);
assert.equal(
  calcBudget({ amount: 300 }, revised.current.rows, "餐飲").amount,
  300,
);
ledger.values.splice(-7);
assert.equal(
  metrics(dashboard(), "2032-01-20").total.amount,
  stats.total.amount,
);
console.log(
  "Legacy notes, allowance, duplicate marker, exclusions and pending items OK",
);

// Ordinary notes follow cash flow. Ambiguous budget instructions remain pending.
const ordinary = [
  extra("早餐", "晨光早餐店"),
  extra("午餐", "發票 AB-12345678"),
  extra("入帳", "薪資轉入", "收入"),
  extra("代墊", "公司，不入預算"),
  extra("信用卡繳款", "本月自扣"),
  extra("貸款本金", "自動扣款"),
  extra("轉帳", "移至錢包"),
];
ledger.values.push(...ordinary);
const regular = metrics(dashboard(), "2032-01-20");
ledger.values.splice(-ordinary.length);
assert.equal(regular.total.used, stats.total.used + 172);
assert.equal(regular.total.pending.length, 0);
assert.equal(regular.total.left, stats.total.left - 172);
assert.equal(regular.total.amount, stats.total.amount);
assert.equal(
  regular.categories.find((c) => c.name === "餐飲").t.used,
  2150 + 172,
);
const mixedRows = [
  extra("便當", "計入預算"),
  extra("餐敘", "不列入預算"),
  extra("點心", "預算影響：-12", "收入"),
  extra("飲料", "預算影響：22"),
  extra("夜市", "計入預算？"),
  extra("調整", "總預算加金額", "收入"),
  extra("信用卡繳款", "計入預算"),
  extra("轉帳", "計入預算"),
  extra("貸款本金", "計入預算"),
  extra("午餐", "發票 AB-00001234"),
];
ledger.values.push(...mixedRows);
const mixed = metrics(dashboard(), "2032-01-20");
ledger.values.splice(-mixedRows.length);
const food = mixed.categories.find((c) => c.name === "餐飲");
assert.equal(food.t.used, 2150 + 86 + 86 + 22 - 12);
assert.equal(food.t.pending.length, 1);
assert.equal(food.t.pending[0].item, "夜市");
assert.equal(food.t.left, null);
assert.equal(food.spent, 2150 + 86 * 5);
assert.equal(food.t.amount, 2737);
assert.equal(mixed.total.used, stats.total.used + 182);
assert.equal(mixed.total.amount, stats.total.amount + 86);
assert.equal(mixed.total.forecast, null);
assert.equal(mixed.total.perDay, null);
assert.equal(
  mixed.categories.reduce((n, x) => n + x.t.used, 0),
  mixed.total.used,
);
assert.equal(
  mixed.categories.filter((x) => x.name.trim() === "餐飲").length,
  1,
);
assert.equal(mixed.categories.find((c) => c.name === "交通").t.used, 1160);
const normalized = metrics(
  {
    ...snapshot,
    transactions: [
      { ...food.items[0], category: "　餐飲 ", impact: 75 },
      { ...food.items[0], category: "ＡＢＣ", impact: 50 },
      { ...food.items[0], category: "ABC", impact: 32 },
    ],
  },
  "2032-01-20",
);
assert.equal(normalized.categories.find((x) => x.name === "餐飲").t.used, 75);
assert.equal(normalized.categories.find((x) => x.name === "ABC").t.used, 82);
assert.equal(normalized.total.used, 157);
const onlyUnknown = metrics(
  { ...snapshot, transactions: food.t.pending },
  "2032-01-20",
);
assert.equal(
  onlyUnknown.categories.find((x) => x.name === "餐飲").t.used,
  null,
);
assert.equal(onlyUnknown.total.used, null);
assert.equal(
  metrics({ ...snapshot, transactions: [] }, "2032-01-20").categories[0].t.used,
  null,
);
console.log(
  "Partial category totals, exclusions, normalized labels and isolated pending amounts OK",
);

const register = (action, data) => {
  const q = record(data, action);
  const first = call(q);
  assert.equal(first.revision, 1, action + " " + first.error);
  assert.deepEqual(call(q), first);
  return q.rule.id;
};
const names = [
  "生活帳戶",
  "旅遊帳戶",
  "零用現金",
  "行動錢包",
  "海洋卡",
  "森林卡",
];
const balances = [4200, 17200, 2810, 1230, -7100, -650];
for (const [i, n] of names.entries())
  if (i !== 1) accounts.values.push([n, 0, 0, 0, 0, balances[i], ""]);
const unchanged = structuredClone(accounts.values);
for (const a of Object.keys(api.portfolioTables_())) {
  const q = record({}, a);
  assert.equal(call({ ...q, key: key() }).error, "invalid");
  user = "";
  assert.equal(call(q).error, "unauthorized");
  user = props.FINANCE_USER;
  props.FINANCE_ACTIONS = "month,dashboard";
  assert.equal(call(q).error, "unauthorized");
  props.FINANCE_ACTIONS = localActions;
  assert.equal(call(q).error, "invalid");
}
for (const [i, name] of names.entries()) {
  register("saveAccount", {
    name,
    kind: ["銀行存款", "銀行存款", "現金", "電子支付", "信用卡", "信用卡"][i],
    rank: (i + 1) * 10,
    hidden: false,
    liquid: i < 4 && i !== 1,
  });
}
const cdata = {
  name: names[4],
  close: 6,
  due: 23,
  limit: 82000,
  debit: names[0],
};
assert.equal(call(record({ ...cdata, due: 32 }, "saveCard")).error, "invalid");
assert.equal(
  call(record({ ...cdata, debit: names[2] }, "saveCard")).error,
  "invalid",
);
const card = register("saveCard", cdata);
assert.equal(call(record(cdata, "saveCard")).error, "conflict");
const second = register("saveCard", {
  ...cdata,
  name: names[5],
  limit: 50000,
  close: 12,
  due: 28,
  debit: names[1],
});
const bill = {
  card,
  month: query.month,
  billed: 8700,
  paid: 3000,
  unbilled: 1400,
  dueDate: "2032-01-23",
  status: "待扣款",
};
for (const dueDate of ["2032-01-05", "2032-01-06"]) {
  assert.equal(call(record({ ...bill, dueDate }, "saveBill")).error, "invalid");
}
register("saveBill", bill);
assert.equal(call(record(bill, "saveBill")).error, "conflict");
assert.equal(
  call(record({ ...bill, paid: 9500 }, "saveBill")).error,
  "invalid",
);
assert.equal(
  call(record({ ...bill, status: "已扣款" }, "saveBill")).error,
  "invalid",
);
register("saveBill", {
  ...bill,
  card: second,
  billed: 6100,
  paid: 6100,
  unbilled: 650,
  status: "已扣款",
  dueDate: "2032-01-28",
});
const past = record(
  {
    ...bill,
    month: "2031-12",
    dueDate: "2031-12-23",
    paid: 8700,
    status: "已扣款",
  },
  "saveBill",
);
assert.equal(call({ ...past, month: "2031-12" }).revision, 1);
const ldata = {
  name: "通勤車貸",
  kind: "車貸",
  original: 420000,
  opening: 252000,
  asOf: "2031-07-15",
  terms: 36,
  method: "本息平均",
  monthly: 7300,
  rate: 2.4,
};
const loan = register("saveLoan", ldata);
assert.equal(
  call(record({ ...ldata, opening: 520000 }, "saveLoan")).error,
  "invalid",
);
const payment = {
  loan,
  date: "2031-08-15",
  principal: 6796,
  interest: 504,
  early: false,
};
for (let i = 0; i < 6; i++) {
  register("savePayment", {
    ...payment,
    date: new Date(Date.UTC(2031, 7 + i, 15)).toISOString().slice(0, 10),
    principal: 6796 + i * 14,
    interest: 504 - i * 14,
  });
}
register("savePayment", {
  ...payment,
  early: true,
  date: "2031-11-26",
  principal: 20000,
  interest: 0,
});
assert.equal(
  call(record({ ...payment, principal: 252000 }, "savePayment")).error,
  "conflict",
);
assert.equal(
  call(record({ ...payment, date: "2031-02-30" }, "savePayment")).error,
  "invalid",
);
assert.equal(
  call(record({ ...payment, loan: "l" + key() }, "savePayment")).error,
  "invalid",
);
const p3 = dashboard().portfolio;
assert.equal(p3.history.length, 13);
assert.equal(p3.history.at(-1).debt, 55200);
const [mod] = await build({
  configFile: false,
  logLevel: "silent",
  build: {
    lib: { entry: "src/finance/portfolio.ts", formats: ["es"] },
    write: false,
  },
});
const {
  amortization,
  closingDate,
  dueDate,
  dueInfo,
  cardReminders,
  cardLedger,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(mod.output[0].code).toString("base64")
);
const credit = { ...cdata, id: card };
function swipe(
  day,
  amount,
  kind = "支出",
  item = "雲杉書店",
  account = credit.name,
) {
  return {
    day,
    amount,
    kind,
    item,
    account,
    category: kind === "內部移轉" ? "轉帳" : "生活",
    time: Date.parse(day),
    impact: kind === "支出" ? amount : 0,
  };
}
const demoCharges = [
  swipe("2031-12-07", 1200),
  swipe("2032-01-06", 500),
  swipe("2032-01-06", 200, "收入", "退款"),
  swipe("2032-01-07", 310),
  swipe("2032-01-08", 90, "收入", "退刷"),
  swipe("2032-01-09", 400, "內部移轉", "信用卡繳款"),
  swipe("2032-01-09", 400, "內部移轉", "信用卡繳款", credit.debit),
  swipe("2032-01-11", 500, "內部移轉", "轉帳"),
  swipe("2032-01-12", 900, "收入", "待確認"),
  swipe("2032-01-21", 10000),
  swipe("2032-01-05", 1100, "支出", "其他卡", "別張卡"),
];
const estimate = (
  tx = demoCharges,
  manual = [],
  today = "2032-01-20",
  config = credit,
) => cardLedger(config, manual, tx, today.slice(0, 7), today);
const projected = estimate();
assert.deepEqual(projected.bill, {
  month: "2032-01",
  billed: 1500,
  paid: 400,
  unbilled: 220,
  dueDate: "2032-01-23",
});
assert.equal(projected.available, 80680);
assert.deepEqual(
  [
    projected.charges.length,
    projected.pending.length,
    projected.payments.length,
    projected.review.length,
  ],
  [3, 2, 1, 2],
);
assert.equal(estimate(null).bill, undefined);
assert.equal(estimate([]).available, null);
assert.equal(estimate(demoCharges, [bill]).bill, bill);
assert.equal(
  estimate(demoCharges, [bill]).history.filter((x) => x.month === bill.month)
    .length,
  1,
);
assert.equal(estimate(demoCharges.slice(0, 6)).bill.paid, 0);
assert.equal(estimate([...demoCharges, demoCharges[6]]).bill.paid, 0);
const pair = {
  ...demoCharges[5],
  editor: { from: credit.debit, to: credit.name, direction: "支出" },
};
assert.equal(estimate([...demoCharges.slice(0, 5), pair]).bill.paid, 400);
assert.equal(
  estimate([...demoCharges.slice(0, 5), { ...pair, editor: { to: "其他卡" } }])
    .bill.paid,
  0,
);
assert.equal(
  estimate([swipe("2031-12-06", 125), swipe("2032-01-06", 90)]).charges.length,
  1,
);
assert.equal(
  estimate([swipe("2032-01-04", 55)], [], "2032-01-05").bill.unbilled,
  55,
);
const leap = estimate(
  [swipe("2032-02-29", 120), swipe("2032-03-01", 90)],
  [],
  "2032-03-02",
  { ...credit, close: 31, due: 30 },
);
assert.equal(leap.bill.dueDate, "2032-03-30");
assert.equal(leap.bill.billed, 120);
assert.equal(leap.bill.unbilled, 90);
assert.equal(
  estimate(demoCharges.slice(0, 7), [], "2032-02-09").bill.billed,
  1320,
);
assert.equal(
  estimate(demoCharges.slice(0, 7), [bill], "2032-02-09").bill.billed,
  5920,
);
assert(
  cardReminders(
    { saveBill: [], saveCard: [credit] },
    [{ name: credit.debit, balance: 1000 }],
    "2032-01-20",
    demoCharges,
  )[0].includes("扣款帳戶餘額不足"),
);
console.log(
  "Card cycles, refunds, pair matching, manual override, limits, history and warnings OK",
);
for (const [month, close, due, expected] of [
  ["2031-02", 28, 31, "2031-03-31"],
  ["2031-02", 29, 30, "2031-03-30"],
  ["2031-02", 27, 31, "2031-02-28"],
  ["2032-02", 28, 31, "2032-02-29"],
  ["2032-02", 29, 30, "2032-03-30"],
  ["2032-02", 30, 31, "2032-03-31"],
  ["2032-01", 31, 30, "2032-02-29"],
  ["2031-01", 31, 30, "2031-02-28"],
  ["2032-04", 30, 31, "2032-05-31"],
  ["2032-12", 31, 31, "2033-01-31"],
  ["2100-02", 28, 29, "2100-03-29"],
]) {
  assert.equal(dueDate({ close, due }, month), expected);
}
for (const month of ["2031-02", "2032-02", "2032-04", "2032-12"]) {
  for (let close = 1; close <= 31; close++) {
    const closing = closingDate({ close }, month);
    assert.equal(api.closingDate_(month, close), closing);
    for (let due = 1; due <= 31; due++) {
      const actual = dueDate({ close, due }, month);
      assert(actual > closing);
      assert.equal(new Date(actual).toISOString().slice(0, 10), actual);
      assert.equal(
        actual.startsWith(month),
        Math.min(
          due,
          new Date(
            Date.UTC(+month.slice(0, 4), +month.slice(5), 0),
          ).getUTCDate(),
        ) > Number(closing.slice(-2)),
      );
    }
  }
}
console.log(
  "Card calendar: 3844 short-month, leap and year boundary combinations OK",
);
assert.equal(dueDate({ due: 31, close: 12 }, "2032-02"), "2032-02-29");
assert.equal(dueDate({ due: 2, close: 28 }, "2031-12"), "2032-01-02");
assert.equal(dueInfo(bill, 4200, "2032-01-20").warning, true);
assert.equal(dueInfo(bill, 5700, "2032-01-24").label, "逾期 1 天");
assert.equal(dueInfo(bill, 5800, "2032-01-23").label, "今天到期");
assert.equal(cardReminders(p3, dashboard().accounts, "2032-01-20").length, 1);
assert(
  cardReminders(p3, dashboard().accounts, "2032-02-01")[0].includes("逾期"),
);
assert.equal(cardReminders(p3, dashboard().accounts, "2031-12-20").length, 0);
const balance = amortization(p3.saveLoan[0], p3.savePayment);
assert.equal(balance.remaining, 191014);
assert.equal(balance.interest, 382);
assert.equal(balance.principal, 6918);
assert.equal(balance.terms, 27);
assert.equal(balance.maturity, "2034-04-15");
assert.equal(
  amortization({ ...ldata, rate: 0, method: "本金平均" }, []).principal,
  7000,
);
assert.equal(amortization({ ...ldata, monthly: 20 }, []).terms, null);
assert.equal(amortization({ ...ldata, opening: 0 }, []).terms, 0);
const inputSheet = sheets.get("月底資產來源");
assert.throws(() => api.captureMonthEnd(), /unauthorized/);
props.FINANCE_SNAPSHOT_ENABLED = "yes";
executor = "";
assert.throws(() => api.captureMonthEnd(), /unauthorized/);
executor = props.FINANCE_USER;
assert.equal(api.captureMonthEnd(), "非月底");
serverNow = "2032-01-31T15:05:00Z";
const saved = assets.values.pop();
assert.throws(() => api.captureMonthEnd(), /missing/);
inputSheet.values.push(["2032-01", "", false, false]);
assert.throws(() => api.captureMonthEnd(), /missing/);
inputSheet.values[1][1] = 93000;
const prefRows = sheets.get("帳戶設定").values;
const lost = prefRows.pop();
assert.throws(() => api.captureMonthEnd(), /missing/);
prefRows.push(lost);
const bs = sheets.get("信用卡帳單").values;
const removed = bs.splice(2, 1);
assert.throws(() => api.captureMonthEnd(), /missing/);
bs.splice(2, 0, ...removed);
assert.equal(api.captureMonthEnd(), "已新增");
assert.equal(api.captureMonthEnd(), "已保存");
assert.deepEqual(Array.from(assets.values.pop()), [
  "2032-01",
  25440,
  93000,
  7750,
  191014,
  8240,
]);
assets.values.push(saved);
serverNow = "2032-01-20T06:00:00Z";
delete props.FINANCE_SNAPSHOT_ENABLED;
assert.deepEqual(unchanged, accounts.values);
assert.equal(
  call({ ...query, action: "captureMonthEnd" }).error,
  "unauthorized",
);
const loansTable = sheets.get("貸款管理");
loansTable.values[0].push("錯誤欄位");
assert.equal(dashboard().portfolio.saveLoan, null);
assert.equal(dashboard().portfolio.saveCard.length, 2);
assert.equal(
  api.initializePortfolio().find((a) => a.name === "貸款管理").status,
  "停止",
);
loansTable.values[0].pop();
console.log(
  "Accounts, card dues, loan principal/interest, snapshots, isolation and replay OK",
);

let editorSheets;
// Exercise the optional editor-only setup against a fresh in-memory workbook.
{
  const manifest = JSON.parse(
    readFileSync("finance-script/sandbox/appsscript.json", "utf8"),
  );
  assert.equal(manifest.webapp, undefined);
  assert.equal(manifest.executionApi, undefined);
  assert.equal(manifest.timeZone, "Asia/Taipei");
  const tempProps = { ...props, FINANCE_ACTIONS: "month,dashboard" };
  const temp = new Map();
  let created = 0,
    tz = "";
  const workbook = {
    getSheetByName: (name) => temp.get(name),
    getId: () => "isolated",
    getSpreadsheetTimeZone: () => tz,
    setSpreadsheetTimeZone: (value) => {
      tz = value;
    },
    insertSheet(name) {
      assert(!temp.has(name));
      const rows = [];
      const sheet = {
        getLastColumn: () => rows[0]?.length || 0,
        getDataRange: () => ({ getValues: () => structuredClone(rows) }),
        getRange: () => ({
          setNumberFormat() {},
          getValues: () => structuredClone(rows.slice(0, 1)),
          setValues(data) {
            rows.push(...structuredClone(data));
          },
        }),
      };
      temp.set(name, sheet);
      return sheet;
    },
  };
  const context = vm.createContext({
    Date,
    Utilities: api.Utilities,
    LockService: api.LockService,
    Session: { ...api.Session, getScriptTimeZone: () => manifest.timeZone },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperties: () => ({ ...tempProps }),
        getProperty: (k) => tempProps[k],
        setProperty: (k, v) => {
          tempProps[k] = v;
        },
      }),
    },
    SpreadsheetApp: {
      create: () => {
        created++;
        return workbook;
      },
      flush() {},
      openById(id) {
        assert.equal(id, "isolated");
        return workbook;
      },
    },
  });
  vm.runInContext(
    source + "\n" + readFileSync("finance-script/sandbox/Sandbox.gs", "utf8"),
    context,
  );
  assert.throws(() => context.createFinanceSandbox(), /conflict/);
  delete tempProps.FINANCE_SHEET_ID;
  tempProps.FINANCE_SNAPSHOT_ENABLED = "yes";
  assert.throws(() => context.createFinanceSandbox(), /invalid/);
  delete tempProps.FINANCE_SNAPSHOT_ENABLED;
  tempProps.FINANCE_ACTIONS = "saveBudget";
  assert.throws(() => context.createFinanceSandbox(), /invalid/);
  tempProps.FINANCE_ACTIONS = "month,dashboard";
  assert.equal(created, 0);
  context.createFinanceSandbox();
  assert.equal(temp.size, 4);
  assert.throws(() => context.createFinanceSandbox(), /conflict/);
  assert.throws(() => context.verifyFinanceSandbox(), /schema/);
  for (let pass = 0; pass < 2; pass++) {
    context.initializeFinance();
    context.initializePlanning();
    context.initializePortfolio();
    assert.match(context.verifyFinanceSandbox(), /通過/);
    assert.equal(temp.size, 14);
  }
  assert.equal(created, 1);
  editorSheets = temp;
  console.log(
    "Isolated workbook setup, manifest, read-only verification and refusal to reuse IDs OK",
  );
}

async function checkReadOnly(execute, change, live = false) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(4500);
    await p.clock.setFixedTime(new Date("2032-02-20T03:00:00Z"));
    await p.route("https://**/*", (r) => r.abort());
    await mockGoogle(p);
    const calls = [];
    await p.route("https://script.googleapis.com/**", (route) => {
      const request = route.request();
      const expectedId = live
        ? process.env.FINANCE_EXPECTED_ID || readId
        : readId;
      assert.equal(request.url(), runURL(expectedId));
      assert(request.headers().authorization === "Bearer " + token);
      const body = request.postDataJSON();
      const q = command(body);
      assert.equal(q.action, "dashboard");
      calls.push(q.month);
      return route.fulfill({
        json: { done: true, response: { result: execute(body.parameters[0]) } },
        headers: { "Access-Control-Allow-Origin": "http://localhost:3003" },
      });
    });
    await p.goto("http://localhost:3003/adam_os/#/finance");
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const see = (text) => p.getByText(text, { exact: true }).first().waitFor();
    await click("連線");
    assert.equal(await p.locator("input[type=password]").count(), 0);
    await see("已連線");
    for (const [name, expected] of [
      ["總覽", "資產趨勢資料不足"],
      ["分析", "NT$ 74"],
      ["預算", "1 天"],
      ["帳戶", "NT$ 926"],
      ["對帳", "尚未連線秘書長。發票與帳單比對結果會顯示在這裡。"],
      ["顧問", "資料不足"],
    ]) {
      await p.getByRole("navigation").getByText(name, { exact: true }).click();
      await see(expected);
      await see(live ? "正式帳本 · 唯讀" : "Google 試算表 · 唯讀驗收");
      if (name === "預算")
        assert.equal(await p.locator(".fBig").innerText(), "資料不足");
      if (name === "帳戶")
        await p
          .locator(".pfRow")
          .filter({ hasText: "測試錢包" })
          .getByText("NT$ 926")
          .waitFor();
      if (name === "顧問")
        assert.equal(await p.locator(".reviewScore").innerText(), "資料不足");
      assert.equal(
        await p
          .getByRole("button", { name: /編輯|新增|登錄|確認建立|修改/ })
          .count(),
        0,
      );
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await p.screenshot({
        path: (live ? "shots/ledger-" : "shots/readonly-") + name + ".png",
      });
    }
    assert.deepEqual(calls, ["2032-02"]);
    await click("分析");
    change();
    await click("更新");
    await see("NT$ 81");
    await click("帳戶");
    await see("NT$ 919");
    await click("上個月");
    await see("該月無資料");
    await click("總覽");
    await see("該月無交易");
    await click("下個月");
    await see("已連線");
    await click("鎖定");
    await see("已鎖定");
    assert.equal(await p.locator(".fAsset").count(), 0);
    assert.deepEqual(calls, ["2032-02", "2032-02", "2032-01", "2032-02"]);
    console.log(
      "Read-only Chromium: generated executable, six tabs, missing data, refresh, month switch and lock OK",
    );
  } finally {
    await browser.close();
  }
}

// The real two-file API executable, backed only by a virtual Sheets v4 service.
{
  const manifest = JSON.parse(
    readFileSync("finance-script/execution/appsscript.json", "utf8"),
  );
  assert.deepEqual(manifest.oauthScopes, scope.split(" "));
  assert.deepEqual(manifest.executionApi, { access: "MYSELF" });
  const properties = {
    ...props,
    FINANCE_ACTIONS: "month,dashboard",
    FINANCE_ENVIRONMENT: "SANDBOX",
  };
  let reads = 0,
    timezone = "Asia/Taipei";
  const serialize = (book) =>
    new Map(
      [...book].map(([name, s]) => [
        name,
        s
          .getDataRange()
          .getValues()
          .map((row) => {
            const arr = row.map((value) =>
              value instanceof Date
                ? (value.getTime() + 8 * 3600000) / 86400000 + 25569
                : value,
            );
            while (arr.at(-1) === "") arr.pop();
            return arr;
          }),
      ]),
    );
  let tables = serialize(sheets);
  let liveMode = false;
  const ctx = vm.createContext({
    Date,
    Utilities: api.Utilities,
    Session: api.Session,
    PropertiesService: {
      getScriptProperties: () => ({ getProperties: () => ({ ...properties }) }),
    },
    Sheets: {
      Spreadsheets: {
        get(id) {
          assert.equal(id, "sandbox");
          reads++;
          return {
            properties: { timeZone: timezone },
            sheets: [...tables.keys()].map((title) => ({
              properties: { title },
            })),
          };
        },
        Values: {
          batchGet(id, args) {
            assert.equal(id, "sandbox");
            assert.equal(args.valueRenderOption, "UNFORMATTED_VALUE");
            assert.equal(args.dateTimeRenderOption, "SERIAL_NUMBER");
            if (liveMode)
              assert.deepEqual(
                [...args.ranges],
                ["'明細'!A:I", "'帳戶'!A:G", "'出勤'!A:B"],
              );
            return {
              valueRanges: args.ranges.map((name) => ({
                values: tables.get(name.split("!")[0].slice(1, -1)),
              })),
            };
          },
        },
      },
    },
  });
  vm.runInContext(await buildReader(), ctx);
  assert.deepEqual(
    Object.keys(ctx).filter(
      (k) => typeof ctx[k] === "function" && k !== "Date",
    ),
    ["financeRead"],
  );
  const run = (q) => JSON.parse(ctx.financeRead(JSON.stringify(q)));
  for (const action of [
    "saveAccount",
    "savePayment",
    "saveCard",
    "saveLoan",
    "saveBill",
    "saveBudget",
    "saveGoal",
    "confirmFixed",
    "initializeFinance",
    "captureMonthEnd",
    "doPost",
    "readBook_",
  ]) {
    assert.equal(run({ ...query, action }).error, "permission");
  }
  assert.equal(run({ ...query, key: key() }).error, "invalid");
  for (user of ["", "wrong@example.invalid"])
    assert.equal(run(query).error, "unauthorized");
  user = props.FINANCE_USER;
  executor = "wrong@example.invalid";
  assert.equal(run(query).error, "unauthorized");
  executor = user;
  assert.equal(run({ ...query, range: "A:A" }).error, "invalid");
  properties.FINANCE_ACTIONS = "month,dashboard,saveBudget";
  assert.equal(run(query).error, "permission");
  properties.FINANCE_ACTIONS = "month,dashboard";
  delete properties.FINANCE_ENVIRONMENT;
  assert.equal(run(query).error, "permission");
  properties.FINANCE_ENVIRONMENT = "SANDBOX";
  assert.equal(reads, 0);
  assert.deepEqual(run(query).data, call(query));
  const full = { ...query, action: "dashboard" };
  assert.deepEqual(run(full).data, dashboard());
  tables.delete("信用卡帳單");
  assert.equal(run(full).data.portfolio.saveBill, null);
  assert.equal(run(full).data.accounts.length, names.length);
  tables = serialize(editorSheets);
  const february = { ...full, month: "2032-02" };
  const feb = run(february).data;
  assert.deepEqual(feb.issues, []);
  assert.equal(feb.months[0].days, 1);
  assert.equal(feb.transactions[0].amount, 74);
  assert.equal(feb.transactions[0].impact, 74);
  assert.equal(feb.accounts[0].balance, 926);
  const updateFixture = () => {
    tables.get("明細")[1][5] = 81;
    tables.get("帳戶")[1][5] = 919;
  };
  if (process.env.FINANCE_READONLY_BROWSER === "1")
    await checkReadOnly(ctx.financeRead, updateFixture);
  else updateFixture();
  const changed = run(february).data;
  assert.equal(changed.transactions[0].amount, 81);
  assert.equal(changed.accounts[0].balance, 919);
  assert.equal(run({ ...february, action: "month" }).data.data.days, 1);
  properties.FINANCE_SNAPSHOT_ENABLED = "yes";
  assert.equal(run(query).error, "permission");
  delete properties.FINANCE_SNAPSHOT_ENABLED;
  delete properties.FINANCE_ACTIONS;
  assert.equal(run(query).error, "permission");
  properties.FINANCE_ACTIONS = "month,dashboard";
  timezone = "UTC";
  assert.equal(run(query).error, "timezone");
  liveMode = true;
  tables = serialize(editorSheets);
  timezone = "Etc/GMT";
  const before = reads;
  vm.runInContext(await buildReader(true), ctx);
  assert.equal(run(february).error, "permission");
  properties.FINANCE_ENVIRONMENT = "LIVE_READONLY";
  assert.equal(run(february).error, "permission");
  properties.FINANCE_ACTIONS = "dashboard";
  for (const action of [
    "month",
    "saveBudget",
    "saveAccount",
    "captureMonthEnd",
  ])
    assert.equal(run({ ...february, action }).error, "permission");
  assert.equal(run({ ...february, key: key() }).error, "invalid");
  user = "other@example.invalid";
  assert.equal(run(february).error, "unauthorized");
  user = executor;
  assert.equal(reads, before);
  const attendance = tables.get("出勤");
  attendance.splice(1, attendance.length, ["2032-02-29", "有"]);
  const details = tables.get("明細");
  details[1][0] = "2032-02-01";
  const ledger = run(february);
  assert.equal(ledger.source, "adam-ledger-readonly-v2");
  assert.equal(ledger.data.transactions[0].day, "2032-02-01");
  assert.equal(ledger.data.months[0].days, 1);
  assert.deepEqual(ledger.data.months[0].limits, []);
  assert.equal(ledger.data.assets, null);
  assert.equal(ledger.data.accounts[0].balance, 926);
  if (process.env.FINANCE_LEDGER_BROWSER === "1")
    await checkReadOnly(ctx.financeRead, updateFixture, true);
  attendance.push(["2032-02-02~2032-02-08", "有（2天，日期未記）"]);
  assert.equal(run(february).data.months[0].days, 3);
  attendance.push([Date.UTC(2032, 1, 3) / 86400000 + 25569, true]);
  assert.equal(run(february).data.months[0].days, null);
  attendance.pop();
  attendance[2][0] = "2032-01-29~2032-02-03";
  assert.equal(run(february).data.months[0].days, null);
  attendance.pop();
  attendance[1][0] = "2032-02-30";
  assert.equal(run(february).data.months[0].days, null);
  details[1][0] = "2032-13-01";
  assert.equal(run(february).data.transactions, null);
  timezone = "America/New_York";
  assert.equal(run(february).error, "timezone");
  console.log(
    "Live read-only build: identity, scopes, ranges, calendar dates and ambiguous attendance OK",
  );
  console.log("2032-02 sandbox 1/74/926 and dynamic changes 81/919 OK");
  console.log(
    "Generated executable: one entry point, read-only scopes, Sheets serial dates, identity, permissions and v1/v2 parity OK",
  );
  // Independent settings executable, virtual services only. No API calls.
  timezone = "Etc/GMT";
  tables = serialize(editorSheets);
  const ledgerBefore = structuredClone(tables);
  const service = ctx.Sheets.Spreadsheets;
  const getLedger = service.get,
    readLedger = service.Values.batchGet;
  let created = 0,
    appends = 0,
    held = false,
    blocked = false;
  const rows = new Map();
  const nameOf = (range) => range.split("!")[0].slice(1, -1);
  ctx.LockService = {
    getScriptLock: () => ({
      tryLock() {
        if (held || blocked) return false;
        held = true;
        return true;
      },
      releaseLock() {
        held = false;
      },
    }),
  };
  ctx.PropertiesService.getScriptProperties = () => ({
    getProperties: () => ({ ...properties }),
    setProperty(name, value) {
      assert.equal(name, "FINANCE_SETTINGS_ID");
      properties[name] = value;
    },
  });
  service.create = (book) => {
    assert(held);
    created++;
    for (const s of book.sheets) {
      rows.set(
        s.properties.title,
        s.data?.[0].rowData.map((r) =>
          r.values.map((v) => Object.values(v.userEnteredValue)[0]),
        ) ?? [],
      );
    }
    return { spreadsheetId: "settings" };
  };
  service.get = (id) =>
    id === "sandbox"
      ? getLedger(id)
      : {
          spreadsheetId: id,
          sheets: Array.from(rows.keys(), (title) => ({
            properties: { title },
          })),
        };
  service.Values.batchGet = (id, args) =>
    id === "sandbox"
      ? readLedger(id, args)
      : {
          valueRanges: args.ranges.map((range) => ({
            values: structuredClone(rows.get(nameOf(range))),
          })),
        };
  service.Values.append = (body, id, range, opts) => {
    assert(held);
    assert.equal(id, "settings");
    assert.equal(opts.valueInputOption, "RAW");
    rows.get(nameOf(range)).push(body.values[0]);
    appends++;
    return { updates: { updatedRows: 1 } };
  };
  vm.runInContext(await buildReader(true, true), ctx);
  assert.equal(run(save).error, "permission");
  properties.FINANCE_SETTINGS_ACTIONS = localActions
    .split(",")
    .slice(2)
    .join(",");
  assert.equal(run({ ...save, key: key() }).error, "invalid");
  assert.equal(run({ ...save, action: "saveTransaction" }).error, "permission");
  assert.equal(run({ ...save, rule: { ...rule, base: -1 } }).error, "invalid");
  assert.equal(run({ ...save, sheetId: "sandbox" }).error, "invalid");
  blocked = true;
  assert.equal(run(save).error, "busy");
  blocked = false;
  assert.equal(run(full).source, "adam-settings-v2");
  assert.equal(created, 0);
  assert.equal(run(save).data.revision, 1);
  assert.equal(run(save).data.revision, 1);
  assert.equal(created, 1);
  assert.equal(appends, 0);
  assert.equal(
    run({ ...save, rule: { ...rule, id: "r" + key() } }).error,
    "conflict",
  );
  const update = {
    ...save,
    rule: { ...rule, id: "r" + key(), daily: 0, expected: 1 },
  };
  assert.equal(run(update).data.revision, 2);
  assert.equal(run(full).data.months[0].limits[0].amount, 8000);
  const g = record({ ...goal.rule.data, account: "" });
  assert.equal(run(g).data.revision, 1);
  assert.equal(run(g).data.revision, 1);
  assert.equal(run(full).data.goals.length, 1);
  assert.equal(
    run(record({ category: "交通", item: "月票", amount: 500 }, "confirmFixed"))
      .data.revision,
    1,
  );
  const pref = record(
    { name: "測試錢包", kind: "信用卡", rank: 1, hidden: false, liquid: false },
    "saveAccount",
  );
  assert.equal(run(pref).data.revision, 1);
  const cardSettings = record(
    { ...cdata, name: "測試錢包", debit: "" },
    "saveCard",
  );
  assert.equal(run(cardSettings).data.revision, 1);
  assert.equal(
    run(
      record(
        { ...bill, card: cardSettings.rule.id, status: "未設定" },
        "saveBill",
      ),
    ).data.revision,
    1,
  );
  const loanSettings = record({ ...ldata, asOf: "2020-01-01" }, "saveLoan");
  assert.equal(run(loanSettings).data.revision, 1);
  assert.equal(
    run(
      record(
        { ...payment, loan: loanSettings.rule.id, date: "2021-01-01" },
        "savePayment",
      ),
    ).data.revision,
    1,
  );
  assert.equal(appends, 8);
  properties.FINANCE_SETTINGS_ID = "sandbox";
  assert.equal(run(update).error, "permission");
  assert.deepEqual(tables, ledgerBefore);
  assert(!held);
  console.log(
    "Settings: separate workbook, 8 actions, lock, replay, conflict and unchanged ledger OK",
  );
  vm.runInContext(await buildReader(true, true, true), ctx);
  const { testJournal } = await import("./finance.journal.test.mjs");
  await testJournal({ api, properties, run, ctx });
}

const [reviewLib] = await build({
  configFile: false,
  logLevel: "silent",
  build: {
    lib: { entry: "src/finance/review.ts", formats: ["es"] },
    write: false,
  },
});
const { report, split, match, categorized, inbox } = await import(
  "data:text/javascript;base64," +
    Buffer.from(reviewLib.output[0].code).toString("base64")
);
const example = {
  id: "invoice-01",
  transactionId: "txn-01",
  vendor: "日光生活市集",
  account: "生活帳戶",
  day: "2032-01-19",
  amount: 460,
  discount: 1,
  confirmed: false,
  lines: [
    { name: "茶包", category: "餐飲", item: "飲品", qty: 2, price: 100 },
    { name: "咖啡", category: "餐飲", item: "飲品", qty: 1, price: 100 },
    { name: "燈泡", category: "居家", item: "燈具", qty: 1, price: 161 },
  ],
};
const ready = { ...example, confirmed: true };
const rows = ["txn-01", "txn-02"].map((id) => ({
  ...snapshot.transactions.find((t) => t.amount === 460),
  id,
}));
assert.deepEqual(
  split(ready).map((g) => g.amount),
  [299, 161],
);
assert.equal(split({ ...ready, discount: 2 }), null);
assert.equal(split({ ...ready, lines: [] }), null);
assert.equal(match(ready, [ready], rows), "已核對");
assert.equal(match(ready, [ready, ready], rows), "關聯待核對");
assert.equal(match({ ...ready, transactionId: null }, [ready], rows), "待補登");
assert.equal(match({ ...ready, amount: 459 }, [ready], rows), "帳目不符");
assert.equal(categorized(rows, [ready]).length, 3);
assert.equal(
  categorized(rows, [ready]).reduce((a, t) => a + t.amount, 0),
  920,
);
assert.equal(
  inbox.safeParse({ payments: [ready, ready], runs: [] }).success,
  false,
);
assert.equal(report(snapshot, stats, true).spent, 1110);
assert.equal(report(snapshot, stats, false).rise.name, "餐飲");
assert.equal(report(snapshot, stats, false).rise.delta, 1420);
assert.equal(report(snapshot, stats, false).spent, stats.current.spent);
assert.equal(report({ ...snapshot, goals: null }, stats, false).score, null);
const complete = report(
  { ...snapshot, goals: [{ target: 100, saved: 100, paid: 0 }] },
  stats,
  false,
);
assert(complete.score > 0 && complete.score <= 100);
console.log(
  "Payment identity, discounts, split conservation, report periods and missing data OK",
);

if (!process.env.FINANCE_BROWSER) process.exit(0);
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const empty = await browser.newPage();
  await empty.goto("http://localhost:3000/adam_os/");
  await empty.getByRole("button", { name: "財務管理" }).click();
  await empty.getByRole("link", { name: "財務中心" }).click();
  await empty.waitForURL("**/#/finance");
  for (const suffix of [
    "/advisor",
    "/reconcile",
    "/accounts",
    "/budget",
    "/analysis",
    "",
  ]) {
    await empty.goto("http://localhost:3000/adam_os/#/finance" + suffix);
    await empty.reload();
    await empty.getByText("尚未設定連線").waitFor({ timeout: 5000 });
    assert.equal(await empty.locator("nav button:disabled").count(), 0);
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
    let injectCard = false;
    let slow = false;
    await mockGoogle(p);
    await p.route("https://script.googleapis.com/**", async (route) => {
      const req = route.request();
      assert.equal(req.url(), runURL(mockId));
      assert.equal(req.method(), "POST");
      assert(req.headers().authorization === "Bearer " + token);
      const reply = call(command(req.postDataJSON()));
      if (reply.transactions && reply.month === query.month) {
        if (injectCard)
          reply.transactions.push(
            ...demoCharges.map((r) => ({
              ...r,
              account: r.account === credit.name ? "森林卡" : r.account,
              day: r.item === "信用卡繳款" ? "2032-01-19" : r.day,
            })),
            swipe("2032-01-20", 320, "支出", "街角咖啡", "森林卡"),
          );
        reply.transactions.find((t) => t.amount === 460).id = "txn-01";
        reply.inbox = {
          payments: [
            example,
            {
              ...example,
              id: "invoice-02",
              vendor: "松庭咖啡",
              day: "2032-01-18",
              transactionId: null,
              lines: [],
              discount: 0,
              amount: 95,
            },
          ],
          runs: [
            {
              source: "電子發票",
              at: "2032-01-20T07:00:00+08:00",
              state: "成功",
            },
          ],
        };
      }
      const json = operation(reply);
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
    await p.goto(
      "http://localhost:3002/adam_os/#/finance" +
        (width === 390 ? "/accounts/cards" : ""),
    );
    await see("尚未連線");
    const input = p.locator("input[type=month]");
    const connect = async () => {
      await p
        .getByRole("button", { name: "連線", exact: true, disabled: false })
        .press("Enter");
      assert.equal(await p.locator("input[type=password]").count(), 0);
    };
    await input.fill(query.month);
    await connect();
    if (width === 390) {
      await see("信用卡管理");
      const accountNav = p.getByRole("group", { name: "帳戶管理" });
      await accountNav
        .getByRole("button", { name: "貸款", exact: true })
        .click();
      await p.waitForURL("**/#/finance/accounts/loans");
      await p.goBack();
      await see("信用卡管理");
      await p.getByRole("navigation").getByText("總覽").click();
    }
    await see("NT$ 8,037");
    await see("NT$ 358,800");
    assert.equal(await p.locator(".fTx").count(), 5);
    assert(!(await p.getByLabel("2031-12 資產").isVisible()));
    await p.locator(".assetHistory summary").press("Enter");
    await p.getByLabel("2031-12 資產").click();
    await see("NT$ 362,100");
    await p.getByLabel("2032-01 資產").click();
    await p.locator(".assetHistory summary").click();
    await p.locator(".finTasks summary").click();
    await see("檢視消費分析");
    await p.locator(".finTasks summary").click();
    await p.getByRole("button", { name: "全部", exact: true }).click();
    await p.getByLabel("搜尋交易").waitFor();
    await p.waitForURL("**/#/finance/analysis/transactions");
    await p.getByRole("navigation").getByText("總覽").click();
    await p.getByRole("button", { name: /待核對付款/ }).click();
    await see("2 筆需要確認");
    await p.getByRole("navigation").getByText("總覽").click();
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
      for (const tab of ["總覽", "分析", "預算", "對帳", "顧問"]) {
        await nav(tab);
        if (tab === "對帳") await see("2 筆需要確認");
        if (tab === "顧問") {
          await see("每週簡報");
          await p.screenshot({
            path: "shots/week-" + width + "-" + colorScheme + ".png",
          });
          await p.getByText("月度報告", { exact: true }).click();
          await p.getByText("預算、存款與負債").click();
          await see("檢視預算與目標");
          await p.getByText("預算、存款與負債").click();
          await p.evaluate(() =>
            window.scrollTo({ top: 0, behavior: "instant" }),
          );
        }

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
      await nav("帳戶");
      const portfolioTab = async (name) =>
        p
          .getByRole("group", { name: "帳戶管理" })
          .getByRole("button", { name, exact: true })
          .click();
      for (const tab of ["帳戶", "信用卡", "貸款", "資產歷史"]) {
        await portfolioTab(tab);
        if (tab === "帳戶") await see("NT$ 8,240");
        if (tab === "信用卡") await see("剩 3 天 · 扣款帳戶餘額不足");
        if (tab === "貸款") await see("NT$ 191,014");
        if (tab === "資產歷史") await see("每月快照");
        await p.keyboard.press("Tab");
        assert(
          await p.evaluate(() => !!document.querySelector(":focus-visible")),
        );
        await p.evaluate(() => {
          document.activeElement?.blur();
          window.scrollTo(0, 0);
        });
        assert(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          width + " " + tab,
        );
        if (width === 390) {
          await p.screenshot({
            path:
              "shots/viewport-" +
              tab +
              "-" +
              width +
              "-" +
              colorScheme +
              ".png",
          });
          const full = await p.evaluate(
            () => document.documentElement.scrollHeight,
          );
          await p.setViewportSize({ width, height: full });
          await p.screenshot({
            path:
              "shots/phase3-" + tab + "-" + width + "-" + colorScheme + ".png",
          });
          await p.setViewportSize({ width, height });
        } else
          await p.screenshot({
            path:
              "shots/phase3-" + tab + "-" + width + "-" + colorScheme + ".png",
          });
        await p.getByLabel("隱藏金額").click();
        assert(!(await p.locator("main").innerText()).includes("NT$"));
        await p.getByLabel("顯示金額").click();
      }
      await p.getByLabel("趨勢期間").selectOption("6");
      await see("6 筆");
      await p.getByLabel("趨勢期間").selectOption("0");
      await see("13 筆");
      await p.locator(".pf").getByText("負債", { exact: true }).first().click();
      await see("NT$ 55,200");
      await portfolioTab("帳戶");
      await p.locator(".pfRow").first().click();
      await p.getByRole("dialog").getByText("燈具").first().waitFor();
      await p.keyboard.press("Escape");
      if (width === 390 && colorScheme === "dark") {
        const button = (name) =>
          p
            .locator(".pf")
            .getByRole("button", { name, exact: true })
            .first()
            .click();
        const field = (n) => p.locator('[name="' + n + '"]');
        const save = async () => {
          assert.equal(await p.locator("input[type=password]").count(), 0);
          await p.getByText("確認儲存").click();
          await see("已連線");
          await p.locator(".pf").waitFor();
        };
        await button("管理");
        await p.locator(".pfRow").nth(2).click();
        await field("rank").fill("1");
        await field("hidden").check();
        await save();
        assert.equal(await p.locator(".pfRow").count(), 5);
        await see("NT$ 8,240");
        await button("管理");
        await p.locator(".pfRow").first().click();
        assert(await field("hidden").isChecked());
        await field("hidden").uncheck();
        await field("rank").fill("30");
        await save();
        await portfolioTab("信用卡");
        await p
          .getByText(/歷史帳單/)
          .first()
          .click();
        await see("2031-12 · 已扣款");
        await button("設定海洋卡");
        await field("limit").fill("83000");
        await save();
        await see("信用額度 NT$ 83,000");
        await button("編輯帳單");
        await field("paid").fill("9800");
        await p.getByText("確認儲存").click();
        await p.getByRole("alert").waitFor();
        await field("paid").fill("3100");
        await save();
        await see("NT$ 5,600");
        await button("編輯帳單");
        await field("paid").fill("3000");
        await save();
        await portfolioTab("貸款");
        await button("登錄還款");
        await field("principal").fill("1000");
        await field("interest").fill("0");
        await field("early").check();
        p.once("dialog", (d) => d.dismiss());
        await p.getByText("確認儲存").click();
        assert.equal(dashboard().portfolio.savePayment.length, 7);
        p.once("dialog", (d) => d.accept());
        await save();
        await see("NT$ 190,014");
        await p.getByText(/還款紀錄 ·/).click();
        await p
          .getByText(/2032-01-20 · 提前還款/)
          .first()
          .waitFor();
        // Restore only the ephemeral sheet fixture before testing the next viewport.
        sheets.get("還款紀錄").values.pop();
        await button("新增貸款");
        await field("name").fill("練習房貸");
        await field("kind").selectOption("房貸");
        await field("method").selectOption("本金平均");
        for (const [name, value] of Object.entries({
          original: "600000",
          opening: "480000",
          terms: "60",
          rate: "2.15",
          monthly: "8860",
        }))
          await field(name).fill(value);
        await save();
        await see("練習房貸");
        await see("NT$ 480,000");
        sheets.get("貸款管理").values.pop();
        const cardRows = sheets.get("信用卡管理").values;
        const before = cardRows.splice(2, 1);
        injectCard = true;
        await p.getByText("更新", { exact: true }).click();
        await see("已連線");
        await portfolioTab("信用卡");
        await button("新增卡片");
        await field("name").selectOption("森林卡");
        await field("close").fill("18");
        await field("due").fill("3");
        await field("limit").fill("60000");
        await field("debit").selectOption(credit.debit);
        await save();
        await see("信用額度 NT$ 60,000");
        const cardPane = p.locator(".pfCard").filter({ hasText: "森林卡" });
        await cardPane.locator(".pfLedger > summary").click();
        await cardPane
          .getByText("雲杉書店", { exact: false })
          .first()
          .waitFor();
        await cardPane
          .getByText("其他移轉或待核對", { exact: false })
          .waitFor();
        await cardPane.getByText("前期結轉").waitFor();
        await cardPane.getByText("結帳後繳款").waitFor();
        await p.setViewportSize({
          width,
          height: await p.evaluate(() => document.documentElement.scrollHeight),
        });
        await p.evaluate(() => window.scrollTo(0, 0));
        await cardPane.screenshot({ path: "shots/estimated-card.png" });
        await p.setViewportSize({ width, height });
        await p.getByLabel("隱藏金額").click();
        assert(!(await cardPane.innerText()).includes("NT$"));
        await p.getByLabel("顯示金額").click();
        await button("新增帳單");
        assert.equal(await field("billed").inputValue(), "1720");
        assert.equal(await field("paid").inputValue(), "400");
        assert.equal(await field("unbilled").inputValue(), "320");
        injectCard = false;
        assert.equal(await field("dueDate").inputValue(), "2032-02-03");
        await field("billed").fill("135");
        await field("paid").fill("10");
        await field("unbilled").fill("50");
        await field("dueDate").fill("2032-01-18");
        await p.getByText("確認儲存").click();
        await p.getByText(/繳款期限必須晚於結帳日/).waitFor();
        await field("dueDate").fill("2032-02-03");
        await save();
        await see("NT$ 125");
        sheets.get("信用卡帳單").values.pop();
        cardRows.pop();
        cardRows.splice(2, 0, ...before);
        assert.deepEqual(unchanged, accounts.values);
      }
      await nav("總覽");
      await p.screenshot({
        path: "shots/finance-" + width + "-" + colorScheme + ".png",
      });
    }
    if (width === 390) {
      await nav("對帳");
      await p.getByText("日光生活市集").click();
      await p.getByText("核對與修改").click();
      await p.getByText("確認拆分").click();
      await see("1 筆需要確認");
      await p.getByText("松庭咖啡").click();
      await p.getByText("手動補登").click();
      await p.getByText("新增商品").click();
      for (const [name, value] of [
        ["品名", "咖啡"],
        ["分類", "餐飲"],
        ["項目", "飲品"],
      ])
        await p.getByLabel(name, { exact: true }).fill(value);
      await p.getByText("模擬補登").click();
      await see("本月已核對完成");
      await nav("顧問");
      await p.getByLabel("隱藏金額").click();
      assert(!(await p.locator("main").innerText()).includes("NT$"));
      await p.getByLabel("顯示金額").click();
      await nav("對帳");
      await p.getByText("更新", { exact: true }).click();
      await see("2 筆需要確認");
      await nav("總覽");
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
      await p.getByText("交易查詢", { exact: true }).click();
      await p.getByText("按日期查看").click();
      await p.locator(".fCalendar button").nth(18).click();
      await p.getByLabel("搜尋交易").fill("燈具");
      await see("交易 · 2 筆");
      await p.getByText("消費概況", { exact: true }).click();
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
    ledger.values.push(...mixedRows);
    await nav("預算");
    await p.getByText("更新", { exact: true }).click();
    await see("已連線");
    ledger.values.splice(-mixedRows.length);
    const foodBlock = p
      .locator(".fBlock")
      .filter({ has: p.getByLabel("編輯餐飲") });
    await foodBlock.getByText("已用 NT$ 2,332", { exact: true }).waitFor();
    await foodBlock.getByText("1 筆待確認", { exact: true }).waitFor();
    await foodBlock.getByText(/實際支出 NT\$ 2,580/).click();
    assert(
      (await foodBlock.locator(".fTx summary").first().innerText()).includes(
        "待確認",
      ),
    );
    await foodBlock
      .getByText(/未計入/)
      .first()
      .waitFor();
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (width === 390)
      await foodBlock
        .locator(".budgetRows > summary")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
    if (width === 390)
      await p.screenshot({ path: "shots/category-budget.png" });
    await p.getByLabel("隱藏金額").click();
    assert(!(await foodBlock.innerText()).includes("NT$"));
    await p.getByLabel("顯示金額").click();
    await nav("總覽");
    if (width === 390) {
      ledger.values[0].push("未識別");
      await p.getByText("更新", { exact: true }).click();
      await p.getByText(/部分資料不完整/).waitFor();
      assert.equal(await p.locator(".fTx").count(), 0);
      assert(!(await p.locator(".fTiles").innerText()).includes("$"));
      ledger.values[0].pop();
    }
    await nav("預算");
    await input.fill("2032-02");
    await see("0 天");
    await see("NT$ 8,200");
    await input.fill("2032-04");
    await see("該月無資料");
    await nav("總覽");
    assert.equal(await p.locator(".fTx").count(), 0);
    await nav("預算");
    await input.fill(query.month);
    await see("1 天");
    await nav("總覽");
    user = "wrong@example.invalid";
    await p.getByText("更新", { exact: true }).click();
    await see("帳號驗證失敗，請使用本人 Google 帳號。");
    user = props.FINANCE_USER;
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
      }, token),
    );
    await p.close();
    console.log(width, "finance UI OK");
  }
} finally {
  await browser.close();
}
