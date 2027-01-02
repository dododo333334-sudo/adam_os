import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { build } from "./build.mjs";

const record = ["請求 ID", "資料 ID", "修訂版", "內容 JSON", "更新時間"];
const id = "id".repeat(10);
const row = (body) => [id, id, 1, JSON.stringify(body), "2026-12-01"];
const bill = {
  card: id,
  month: "2026-12",
  billed: 999,
  unbilled: 0,
  paid: 0,
  status: "待扣款",
  dueDate: "2027-01-07",
};
const books = {
  HOUSE: {
    家電: [
      ["編號", "", "", "名稱", "", "", "", "", "", "保固到期"],
      ["a", "", "", "冷氣", "", "", "", "", "", "2027-02-01"],
    ],
    週期: [
      ["編號", "家電編號", "項目", "首次到期", "間隔月數"],
      ["b", "a", "清洗", "2027-01-02", 1],
    ],
    紀錄: [
      ["編號", "家電編號", "類型", "項目", "日期", "", "", "", "週期編號"],
    ],
  },
  JET: {
    加油紀錄: [
      ["加油日期", "總里程 km", "金額 NT$", "95 元／公升"],
      ["2027-01-02", 5000, 150, 30],
    ],
    保養計畫: [
      ["保養項目", "目標里程 km", "完成里程 km", "完成日期"],
      ["機油", 5000, "", ""],
      ["輪胎", 6000, "", ""],
    ],
  },
  LEDGER: {
    明細: [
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
      ["2027-01-01", "測試", "支出", "食材", "肉", 200, "", "", ""],
    ],
    出勤: [
      ["日期", "出勤"],
      ["2026-12-01~2026-12-03", "有（2天，日期未記）"],
    ],
    帳戶: [
      ["帳戶", "收入", "支出", "淨額", "起始餘額", "目前餘額", "備註"],
      ["測試", 0, 0, 0, 0, 0, ""],
    ],
  },
  SETTINGS: {
    "adam-os-finance-settings-v1": [],
    預算設定: [
      [
        "設定 ID",
        "生效月份",
        "適用範圍",
        "分類",
        "基本額",
        "每出勤日加額",
        "當月調整",
        "修訂版",
        "更新時間",
      ],
      [id, "2026-12", "分類", "食材", 150, 0, 100, 1, "2026-12-01T10:00:00Z"],
    ],
    信用卡管理: [
      record,
      row({ name: "測試", close: 20, due: 7, limit: 3000, debit: "" }),
    ],
    信用卡帳單: [record, row(bill)],
    固定支出: [record],
  },
};
const state = { TELEGRAM_CHAT_ID: "123", TELEGRAM_BOT_TOKEN: "fake" };
for (const k in books) state["ADAM_" + k + "_ID"] = k.padEnd(22, "_");
const props = {
  getProperty: (k) => state[k] ?? null,
  setProperty: (k, v) => (state[k] = v),
  setProperties: (v) => Object.assign(state, v),
  deleteProperty: (k) => delete state[k],
};
let chatType = "private",
  fail = false,
  locked = false,
  date = "2027-01-02";
const messages = [],
  triggers = new Set([{ getHandlerFunction: () => "checkLowStock" }]);
const api = vm.createContext({
  console,
  PropertiesService: { getScriptProperties: () => props },
  LockService: {
    getScriptLock: () => ({ tryLock: () => !locked, releaseLock() {} }),
  },
  Utilities: {
    formatDate: (v) =>
      isNaN(+v)
        ? null
        : Math.abs(+v - Date.now()) < 5000
          ? date
          : new Date(+v + 28800000).toISOString().slice(0, 10),
    DigestAlgorithm: {},
    Charset: {},
    computeDigest: (_, x) => createHash("sha256").update(x).digest(),
    base64EncodeWebSafe: (b) => b.toString("base64url"),
  },
  SpreadsheetApp: {
    openById: (key) => ({
      getSpreadsheetTimeZone: () => "Asia/Taipei",
      getSheetByName(name) {
        const data = books[key.split("_")[0]][name];
        if (data)
          return {
            getLastRow: () => data.length,
            getRange: () => ({ getValues: () => structuredClone(data) }),
          };
      },
    }),
  },
  ScriptApp: {
    getProjectTriggers: () => [...triggers],
    deleteTrigger: (t) => triggers.delete(t),
    newTrigger: (name) => ({
      timeBased() {
        return this;
      },
      inTimezone() {
        return this;
      },
      atHour() {
        return this;
      },
      nearMinute() {
        return this;
      },
      everyDays() {
        return this;
      },
      create() {
        triggers.add({ getHandlerFunction: () => name });
      },
    }),
  },
  UrlFetchApp: {
    fetch(url, opts) {
      if (url.endsWith("/sendMessage")) {
        if (fail) throw Error(url);
        messages.push(JSON.parse(opts.payload));
      }
      return {
        getResponseCode: () => 200,
        getContentText: () =>
          JSON.stringify({ ok: true, result: { id: 123, type: chatType } }),
      };
    },
  },
});
assert.equal(
  readFileSync(new URL("AdamNotifications.gs", import.meta.url), "utf8"),
  build(),
);
vm.runInContext(build(), api);
const send = api.checkAdamNotifications;
assert.throws(send, /收件人/);
chatType = "group";
assert.throws(api.setupAdamNotifications, /私人/);
chatType = "private";
api.setupAdamNotifications();
api.setupAdamNotifications();
assert.equal(triggers.size, 2);
assert.equal(messages.length, 0);
locked = true;
assert.throws(send, /其他作業/);
locked = false;
fail = true;
assert.throws(send, /Telegram 連線/);
fail = false;
assert.equal(state.ADAM_SEEN_jet, undefined);
send();
send();
assert.equal(messages.length, 1);
const first = messages[0];
assert.equal(first.reply_markup.inline_keyboard.length, 4);
assert.match(first.text, /保固　新增 2/);
assert.match(first.text, /消費提醒　新增 1/);
assert.doesNotMatch(JSON.stringify(first), /測試|肉|冷氣|999|fake/);
state.TELEGRAM_CHAT_ID = "456";
assert.throws(send, /收件人/);
state.TELEGRAM_CHAT_ID = "123";
books.HOUSE.紀錄.push(["e", "a", "保養", "清洗", date, "", "", "", "b"]);
books.JET.保養計畫[1] = ["機油", 5000, 5000, date];
books.SETTINGS.信用卡帳單[1] = row({ ...bill, paid: 999, status: "已扣款" });
books.LEDGER.明細[1][5] = 100;
send();
assert.equal(messages.length, 1);
books.LEDGER.明細[1][5] = 220;
const saved = books.JET.保養計畫;
delete books.JET.保養計畫;
assert.throws(send, /JET SL/);
assert.equal(messages.length, 2);
books.JET.保養計畫 = saved;
send();
assert.equal(messages.length, 2);
date = "2027-02-02";
send();
assert.match(messages.at(-1).text, /保固　新增 1/);
assert.equal(messages.length, 3);
api.stopAdamNotifications();
assert.equal(triggers.size, 1);
assert.throws(send, /未啟用/);
console.log(
  "Private routing, actual rule bundle, isolation, deduplication and trigger lifecycle passed.",
);
