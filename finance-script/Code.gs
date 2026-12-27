// Standalone V8 project. Only doPost accepts external requests.
const budgetColumns = [
  "設定 ID",
  "生效月份",
  "適用範圍",
  "分類",
  "基本額",
  "每出勤日加額",
  "當月調整",
  "修訂版",
  "更新時間",
];
const zone = "Asia/Taipei";
const monthPattern = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
function require_(ok, code = "invalid") {
  if (!ok) throw new Error(code);
}
function fields_(object, names) {
  return (
    object &&
    typeof object === "object" &&
    !Array.isArray(object) &&
    Object.keys(object).sort().join("|") === names.slice().sort().join("|") &&
    names.every((k) => Object.prototype.hasOwnProperty.call(object, k))
  );
}
function doPost(e) {
  let response;
  try {
    const body = e.postData.contents;
    require_(body.length < 4096);
    response = handle_(JSON.parse(body));
  } catch (error) {
    const known = [
      "invalid",
      "unauthorized",
      "missing",
      "schema",
      "marker",
      "conflict",
      "busy",
    ];
    response = {
      error: known.includes(error.message) ? error.message : "unavailable",
    };
  }
  return ContentService.createTextOutput(JSON.stringify(response)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
// Only these operations are exposed by doPost. Never accept an identity or role from JSON.
const financeReads = ["month", "dashboard"];
const financeWrites = [
  "saveBudget",
  "saveGoal",
  "confirmFixed",
  ...Object.keys(portfolioTables_()),
];
function ownerProperties_() {
  const p = PropertiesService.getScriptProperties().getProperties();
  const email = Session.getActiveUser().getEmail();
  require_(
    email &&
      email === p.FINANCE_USER &&
      email === Session.getEffectiveUser().getEmail(),
    "unauthorized",
  );
  return p;
}
// Store only a verifier for the owner's random 256-bit credential.
function validKey_(key, digest) {
  const hex = (s) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
  if (!hex(key) || !hex(digest)) return false;
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    key,
    Utilities.Charset.UTF_8,
  );
  let diff = 0;
  for (let i = 0; i < 32; i++)
    diff |= (bytes[i] & 255) ^ parseInt(digest.slice(i * 2, i * 2 + 2), 16);
  return diff === 0;
}
function authorize_(q) {
  const p = ownerProperties_();
  const actions = [...financeReads, ...financeWrites];
  const granted =
    p.FINANCE_ACTIONS === undefined
      ? actions
      : p.FINANCE_ACTIONS.split(",").map((name) => name.trim());
  require_(
    q &&
      actions.includes(q.action) &&
      granted.includes(q.action) &&
      validKey_(q.key, p.FINANCE_KEY_SHA256),
    "unauthorized",
  );
  return p;
}
function handle_(q) {
  authorize_(q);
  const write = financeWrites.includes(q.action);
  require_(
    fields_(
      q,
      write ? ["action", "key", "month", "rule"] : ["action", "key", "month"],
    ) &&
      typeof q.month === "string" &&
      monthPattern.test(q.month),
  );
  return locked_(() => {
    const ss = SpreadsheetApp.openById(authorize_(q).FINANCE_SHEET_ID);
    if (write && q.action !== "saveBudget") return writeRecord_(ss, q);
    if (q.action === "dashboard") return dashboard_(ss, q.month);
    const sheet = ss.getSheetByName("預算設定");
    const rules = rules_(sheet);
    if (write) return save_(sheet, rules, q);
    const attendance = read_(ss.getSheetByName("出勤"), ["日期", "出勤"]);
    return {
      version: 1,
      timeZone: zone,
      month: q.month,
      data: calculate_(attendance, rules, q.month),
    };
  });
}
function locked_(fn) {
  const lock = LockService.getScriptLock();
  require_(lock.tryLock(5000), "busy");
  try {
    return fn();
  } finally {
    try {
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
  }
}
function diff_(actual, expected) {
  return Array.from(
    { length: Math.max(actual.length, expected.length) },
    (_, i) =>
      actual[i] === expected[i]
        ? null
        : {
            column: i + 1,
            expected: expected[i] || "不應有欄位",
            actual: actual[i] || "缺少",
          },
  ).filter(Boolean);
}
function read_(sheet, headers) {
  require_(sheet, "missing");
  const [head, ...rows] = sheet.getDataRange().getValues();
  require_(!diff_(head, headers).length, "schema");
  return rows.filter((row) => row.some((v) => v !== ""));
}
function previewFinance() {
  ownerProperties_();
  const ss = SpreadsheetApp.openById(
    PropertiesService.getScriptProperties().getProperty("FINANCE_SHEET_ID"),
  );
  return [
    [
      "明細",
      [
        "日期",
        "帳戶",
        "收支",
        "分類",
        "項目",
        "金額",
        "備註",
        "家庭",
        "誰付的",
      ],
    ],
    ["帳戶", ["帳戶", "收入", "支出", "淨額", "起始餘額", "目前餘額", "備註"]],
    ["出勤", ["日期", "出勤"]],
    ["月統計", null],
    ["預算設定", budgetColumns],
    ["財務目標", recordColumns],
    ["固定支出", recordColumns],
    ...portfolioHeaders_(),
  ].map(([name, expected]) => {
    const sheet = ss.getSheetByName(name);
    if (!sheet)
      return {
        name,
        status: [
          "預算設定",
          "財務目標",
          "固定支出",
          ...portfolioHeaders_().map((x) => x[0]),
        ].includes(name)
          ? "可新增"
          : "缺表",
      };
    if (!expected) return { name, status: "人工核對區塊" };
    const header = sheet
      .getRange(1, 1, 1, Math.max(1, sheet.getLastColumn()))
      .getValues()[0];
    if (name === "帳戶" && /^起始餘額.*\d/.test(header[4]))
      header[4] = "起始餘額";
    const differences = diff_(header, expected);
    return { name, status: differences.length ? "停止" : "相符", differences };
  });
}
function initializeFinance() {
  ownerProperties_();
  return locked_(() => {
    const p = PropertiesService.getScriptProperties();
    const ss = SpreadsheetApp.openById(p.getProperty("FINANCE_SHEET_ID"));
    const plan = previewFinance().find((x) => x.name === "預算設定");
    if (plan.status !== "可新增") return plan;
    const sheet = ss.insertSheet("預算設定");
    sheet.getRange("A:D").setNumberFormat("@");
    sheet.getRange(1, 1, 1, budgetColumns.length).setValues([budgetColumns]);
    return { status: "已新增" };
  });
}
function valid_(r) {
  const money = (n) => Number.isSafeInteger(n) && Math.abs(n) <= 1e12;
  return (
    typeof r.id === "string" &&
    /^[a-zA-Z][\w-]{15,79}$/.test(r.id) &&
    typeof r.month === "string" &&
    monthPattern.test(r.month) &&
    ((r.scope === "總預算" && r.category === "") ||
      (r.scope === "分類" &&
        typeof r.category === "string" &&
        /^[\p{L}][\p{L}\p{N} _-]{0,39}$/u.test(r.category))) &&
    money(r.base) &&
    r.base >= 0 &&
    money(r.daily) &&
    r.daily >= 0 &&
    money(r.adjustment) &&
    Number.isSafeInteger(r.revision) &&
    r.revision > 0
  );
}
function parseRule_([
  id,
  month,
  scope,
  category,
  base,
  daily,
  adjustment,
  revision,
  updated,
]) {
  const r = { id, month, scope, category, base, daily, adjustment, revision };
  require_(
    valid_(r) && updated instanceof Date && Number.isFinite(updated.getTime()),
    "schema",
  );
  return r;
}
function save_(sheet, rules, q) {
  const x = q.rule;
  require_(
    fields_(x, [
      "id",
      "scope",
      "category",
      "base",
      "daily",
      "adjustment",
      "expected",
    ]) && Number.isSafeInteger(x.expected),
  );
  const r = { ...x, month: q.month, revision: x.expected + 1 };
  delete r.expected;
  require_(valid_(r));
  const duplicate = rules.find((v) => v.id === r.id);
  if (duplicate)
    require_(
      Object.keys(duplicate).every((k) => duplicate[k] === r[k]),
      "conflict",
    );
  else {
    const revision = rules.filter(
      (v) => v.month === r.month && v.category === r.category,
    ).length;
    require_(revision === x.expected, "conflict");
    sheet.appendRow([
      r.id,
      r.month,
      r.scope,
      r.category,
      r.base,
      r.daily,
      r.adjustment,
      r.revision,
      new Date(),
    ]);
  }
  return { version: 1, month: q.month, id: r.id, revision: r.revision };
}
function calculate_(attendance, rules, month) {
  const days = new Set();
  let observed = false;
  for (const [date, mark] of attendance) {
    require_(date instanceof Date && Number.isFinite(date.getTime()), "schema");
    const day = Utilities.formatDate(date, zone, "yyyy-MM-dd");
    if (day.slice(0, 7) !== month) continue;
    require_(typeof mark === "boolean", "marker");
    observed = true;
    if (mark) days.add(day);
  }
  if (!observed) return null;
  const latest = new Map();
  for (const r of rules) {
    const old = latest.get(r.category);
    if (
      r.month <= month &&
      (!old ||
        r.month > old.month ||
        (r.month === old.month && r.revision > old.revision))
    )
      latest.set(r.category, r);
  }
  const limits = Array.from(latest.values(), (r) => ({
    category: r.category,
    amount:
      r.base + days.size * r.daily + (r.month === month ? r.adjustment : 0),
    revision: r.month === month ? r.revision : 0,
  }));
  return { days: days.size, limits };
}

// Pure contract for later transaction mapping. Never mutates actual cash flow.
function impact_(limits, transaction) {
  const { category, expense, override, ambiguous } = transaction;
  const amount = override ?? (ambiguous ? null : expense);
  const cap = limits.find((item) => item.category === category && category);
  return {
    actual: expense,
    total: amount,
    category: cap ? amount : null,
    usage:
      cap && cap.amount > 0 && amount !== null ? amount / cap.amount : null,
    pending: amount === null,
  };
}

function rules_(sheet) {
  const rows = read_(sheet, budgetColumns);
  const rules = rows.map(parseRule_);
  const ids = new Set(),
    versions = new Map();
  for (const r of rules) {
    const k = JSON.stringify([r.month, r.category]);
    require_(
      !ids.has(r.id) && r.revision === (versions.get(k) || 0) + 1,
      "schema",
    );
    ids.add(r.id);
    versions.set(k, r.revision);
  }
  return rules;
}
const recordColumns = ["請求 ID", "資料 ID", "修訂版", "內容 JSON", "更新時間"];
const assetColumns = [
  "月份",
  "現金與存款",
  "投資總額",
  "信用卡未繳",
  "貸款本金",
  "可動用資金",
];
function initializePlanning() {
  ownerProperties_();
  return locked_(() => {
    const ss = SpreadsheetApp.openById(
      PropertiesService.getScriptProperties().getProperty("FINANCE_SHEET_ID"),
    );
    return previewFinance()
      .filter((x) => ["財務目標", "固定支出"].includes(x.name))
      .map((x) => {
        if (x.status !== "可新增") return x;
        ss.insertSheet(x.name)
          .getRange(1, 1, 1, recordColumns.length)
          .setValues([recordColumns]);
        return { name: x.name, status: "已新增" };
      });
  });
}
function id_(v) {
  return typeof v === "string" && /^[a-zA-Z][\w-]{15,79}$/.test(v);
}
function text_(v) {
  return (
    typeof v === "string" && v.trim() === v && v.length > 0 && v.length <= 100
  );
}
function cash_(v) {
  return Number.isSafeInteger(v) && v >= 0 && v <= 1e12;
}
function validateRecord_(goal, d) {
  if (typeof goal === "string") return validatePortfolio_(goal, d);
  if (goal) {
    require_(
      fields_(d, [
        "name",
        "target",
        "date",
        "account",
        "saved",
        "paid",
        "archived",
      ]) &&
        text_(d.name) &&
        cash_(d.target) &&
        d.target > 0 &&
        cash_(d.saved) &&
        cash_(d.paid) &&
        typeof d.archived === "boolean" &&
        (d.account === "" || (text_(d.account) && d.saved === 0)),
    );
    require_(
      typeof d.date === "string" &&
        (d.date === "" ||
          (/^\d{4}-\d\d-\d\d$/.test(d.date) &&
            Number.isFinite(Date.parse(d.date)) &&
            new Date(d.date).toISOString().slice(0, 10) === d.date)),
    );
  } else
    require_(
      fields_(d, ["category", "item", "amount"]) &&
        text_(d.category) &&
        text_(d.item) &&
        cash_(d.amount) &&
        d.amount > 0,
    );
}
function records_(ss, goal) {
  const sheet = ss.getSheetByName(
    typeof goal === "string"
      ? portfolioTables_()[goal]
      : goal
        ? "財務目標"
        : "固定支出",
  );
  const current = new Map(),
    requests = new Map();
  for (const [request, id, revision, body] of read_(sheet, recordColumns)) {
    require_(
      id_(request) &&
        id_(id) &&
        !requests.has(request) &&
        revision === (current.get(id)?.revision || 0) + 1,
      "schema",
    );
    const data = JSON.parse(body);
    validateRecord_(goal, data);
    current.set(id, { id, revision, ...data });
    requests.set(request, { id, revision, body });
  }
  return { sheet, items: Array.from(current.values()), requests };
}
function accounts_(ss) {
  const sheet = ss.getSheetByName("帳戶");
  require_(sheet, "missing");
  const title = sheet.getRange(1, 1, 1, 7).getValues()[0][4];
  require_(typeof title === "string" && title.startsWith("起始餘額"), "schema");
  const seen = new Set();
  return read_(sheet, [
    "帳戶",
    "收入",
    "支出",
    "淨額",
    title,
    "目前餘額",
    "備註",
  ]).map((row) => {
    const name = row[0],
      balance = row[5];
    require_(
      text_(name) && !seen.has(name) && Number.isSafeInteger(balance),
      "schema",
    );
    seen.add(name);
    return { name, balance };
  });
}
function writeRecord_(ss, q) {
  const x = q.rule,
    goal = Object.keys(portfolioTables_()).includes(q.action)
      ? q.action
      : q.action === "saveGoal";
  require_(
    fields_(x, ["id", "request", "expected", "data"]) &&
      id_(x.id) &&
      id_(x.request) &&
      Number.isSafeInteger(x.expected) &&
      x.expected >= 0,
  );
  validateRecord_(goal, x.data);
  const { sheet, items, requests } = records_(ss, goal);
  const body = JSON.stringify(x.data),
    revision = x.expected + 1;
  const prior = requests.get(x.request);
  if (prior)
    require_(
      prior.body === body && prior.id === x.id && prior.revision === revision,
      "conflict",
    );
  else {
    const old = items.find((r) => r.id === x.id);
    require_((old?.revision || 0) === x.expected, "conflict");
    if (typeof goal === "string") checkPortfolio_(ss, q, items, old);
    else if (goal) {
      require_(!old?.archived && (!x.data.archived || old), "conflict");
      if (x.data.account && !x.data.archived) {
        require_(accounts_(ss).some((a) => a.name === x.data.account));
        require_(
          !items.some(
            (r) => !r.archived && r.id !== x.id && r.account === x.data.account,
          ),
          "conflict",
        );
      }
    } else
      require_(
        !old &&
          !items.some(
            (r) => r.item === x.data.item && r.category === x.data.category,
          ),
        "conflict",
      );
    sheet.appendRow([x.request, x.id, revision, body, new Date()]);
  }
  return { version: 2, month: q.month, id: x.id, revision };
}
// Resolve exclusions before inclusions. An allowance change never becomes a second expense.
function noteImpact_(raw, kind, amount) {
  if (kind === "內部移轉") return { impact: 0 };
  const expense = kind === "支出" ? amount : 0;
  const text = raw.normalize("NFKC").replace(/\s+/g, "");
  if (!text) return { impact: expense };
  const pending = { impact: null };
  const excluded = /不(?:計|列)?入預算/.test(text);
  const rest = text.replace(/不(?:計|列)?入預算/g, "");
  const included = rest.includes("計入預算");
  if (
    (excluded && included) ||
    /(?:不要|未|非|取消|勿|暫緩|別|免|不再)(?:不?計入預算|總預算)|不總預算|[?]/.test(
      text,
    )
  )
    return pending;
  const override = text.match(/^預算影響:([+-]?\d+)$/);
  if (override && cash_(Math.abs(Number(override[1]))))
    return { impact: Number(override[1]) };
  if (text.includes("預算影響")) return pending;
  const adjustments = new Set();
  const remainder = rest.replace(
    /總預算(加|減|\+|-):?(?:NT\$|\$)?(金額|\d{1,3}(?:,\d{3})+|\d+)(?!\d|[,.]\d|萬|千|百|%)/gi,
    (_, op, n) => {
      const value = n === "金額" ? amount : Number(n.replace(/,/g, ""));
      adjustments.add((op === "減" || op === "-" ? -1 : 1) * value);
      return "";
    },
  );
  if (/總預算/.test(remainder) || adjustments.size > 1) return pending;
  if (adjustments.size) {
    const delta = Array.from(adjustments)[0];
    return cash_(Math.abs(delta))
      ? { impact: included ? expense : 0, budgetDelta: delta }
      : pending;
  }
  if (excluded) return { impact: 0 };
  return included ? { impact: expense } : pending;
}
function transactions_(ss, start, end) {
  const rows = read_(ss.getSheetByName("明細"), [
    "日期",
    "帳戶",
    "收支",
    "分類",
    "項目",
    "金額",
    "備註",
    "家庭",
    "誰付的",
  ]);
  const result = [];
  for (const [date, account, type, category, item, amount, note] of rows) {
    require_(date instanceof Date && Number.isFinite(date.getTime()), "schema");
    const day = Utilities.formatDate(date, zone, "yyyy-MM-dd");
    if (day.slice(0, 7) < start || day.slice(0, 7) > end) continue;
    require_(
      text_(account) &&
        text_(category) &&
        text_(item) &&
        cash_(amount) &&
        typeof note === "string",
      "schema",
    );
    const internal = [type, category, item].some((t) =>
      /^(轉帳|轉入|轉出|信用卡繳款|繳信用卡費|信用卡還款|信用卡費繳款|繳卡費|卡費繳款|貸款本金|償還本金|還貸本金)$/.test(
        t,
      ),
    );
    const kind = internal ? "內部移轉" : type;
    require_(["收入", "支出", "內部移轉"].includes(kind), "schema");
    result.push({
      day,
      account,
      kind,
      category,
      item,
      amount,
      ...noteImpact_(note, kind, amount),
      time: date.getTime(),
    });
  }
  return result.sort((a, b) => b.time - a.time);
}
function assets_(ss, start, end) {
  const seen = new Set();
  return read_(ss.getSheetByName("資產歷史"), assetColumns)
    .map(([month, cash, invest, card, loan, available]) => {
      require_(
        typeof month === "string" &&
          monthPattern.test(month) &&
          !seen.has(month),
        "schema",
      );
      seen.add(month);
      return {
        month,
        assets: [cash, invest].every(cash_) ? cash + invest : null,
        debt: [card, loan].every(cash_) ? card + loan : null,
        net: [cash, invest, card, loan].every(cash_)
          ? cash + invest - card - loan
          : null,
        available: cash_(available) ? available : null,
      };
    })
    .filter((r) => r.month > start && r.month <= end);
}
function dashboard_(ss, month) {
  const issues = [];
  function source(name, fn) {
    try {
      return fn();
    } catch (e) {
      issues.push(
        name +
          (e.message === "missing"
            ? "未連線"
            : e.message === "marker"
              ? "標記不明"
              : "格式不合"),
      );
      return null;
    }
  }
  const start =
    String(Number(month.slice(0, 4)) - 1).padStart(4, "0") + month.slice(4);
  const rules = source("預算設定", () => rules_(ss.getSheetByName("預算設定")));
  const attendance = source("出勤", () =>
    read_(ss.getSheetByName("出勤"), ["日期", "出勤"]),
  );
  const months = [];
  const [year, m] = month.split("-").map(Number);
  // Index attendance once, preserving absence versus explicitly marked days off.
  const byMonth =
    attendance &&
    source("出勤", () => {
      const map = new Map();
      for (const row of attendance) {
        require_(
          row[0] instanceof Date && Number.isFinite(row[0].getTime()),
          "schema",
        );
        const key = Utilities.formatDate(row[0], zone, "yyyy-MM-dd").slice(
          0,
          7,
        );
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(row);
      }
      return map;
    });
  for (let i = 0; i < 12; i++) {
    const key = new Date(Date.UTC(year, m - 1 - i, 1))
      .toISOString()
      .slice(0, 7);
    const snapshot =
      byMonth &&
      source("出勤 " + key, () =>
        calculate_(byMonth.get(key) || [], rules || [], key),
      );
    const latest = new Map();
    for (const r of rules || []) {
      const old = latest.get(r.category);
      if (r.month <= key && (!old || r.month >= old.month))
        latest.set(r.category, r);
    }
    const limits = Array.from(latest.values(), (r) => ({
      category: r.category,
      base: r.base,
      daily: r.daily,
      adjustment: r.month === key ? r.adjustment : 0,
      revision: r.month === key ? r.revision : 0,
      amount:
        snapshot?.limits.find((l) => l.category === r.category)?.amount ?? null,
    }));
    months.push({ month: key, days: snapshot?.days ?? null, limits });
  }
  const history = source("資產歷史", () => assets_(ss, "", month));
  return {
    version: 2,
    timeZone: zone,
    month,
    months,
    transactions: source("明細", () => transactions_(ss, start, month)),
    assets:
      history &&
      history
        .filter((r) => r.month > start)
        .map(({ month, net, available }) => ({ month, net, available })),
    portfolio: portfolio_(ss, source, history),
    accounts: source("帳戶", () => accounts_(ss)),
    goals: source("財務目標", () => records_(ss, true).items),
    fixed: source("固定支出", () => records_(ss, false).items),
    issues,
  };
}
