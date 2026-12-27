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
function handle_(q) {
  const p = PropertiesService.getScriptProperties().getProperties();
  const email = Session.getActiveUser().getEmail();
  const write = q.action === "saveBudget";
  const keys = [p.FINANCE_READ_KEY, p.FINANCE_WRITE_KEY];
  require_(
    email &&
      email === p.FINANCE_USER &&
      keys.every((k) => typeof k === "string" && /^[a-f0-9]{64}$/.test(k)) &&
      keys[0] !== keys[1] &&
      (write
        ? p.FINANCE_WRITES === "enabled" && q.key === keys[1]
        : q.action === "month" && q.key === keys[0]),
    "unauthorized",
  );
  require_(
    fields_(
      q,
      write ? ["action", "key", "month", "rule"] : ["action", "key", "month"],
    ) &&
      typeof q.month === "string" &&
      monthPattern.test(q.month),
  );
  return locked_(() => {
    const ss = SpreadsheetApp.openById(p.FINANCE_SHEET_ID);
    const sheet = ss.getSheetByName("預算設定");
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
  ].map(([name, expected]) => {
    const sheet = ss.getSheetByName(name);
    if (!sheet)
      return { name, status: name === "預算設定" ? "可新增" : "缺表" };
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
  const {category,expense,override,ambiguous}=transaction
  const amount=override ?? (ambiguous?null:expense)
  const cap=limits.find(item=>item.category===category && category)
  return {actual:expense,total:amount,category:cap?amount:null,
    usage:cap&&cap.amount>0&&amount!==null?amount/cap.amount:null,
    pending:amount===null}
}
