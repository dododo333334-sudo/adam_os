import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import {
  mockGoogle,
  runURL,
  readId,
  command,
  token,
} from "./finance.fixture.mjs";
const uid = () => "j" + randomUUID();
const entry = (...values) => ({
  values: values.map((v) => {
    const value =
      typeof v === "number" ? { numberValue: v } : { stringValue: v };
    return { userEnteredValue: value, effectiveValue: value };
  }),
});
const raw = (r) =>
  Array.from(r.values, (c) => Object.values(c.effectiveValue || {})[0] ?? "");
export async function testJournal({ api, properties, run, ctx }) {
  const service = ctx.Sheets.Spreadsheets;
  const metadata = service.get;
  const grid = {
    明細: [
      entry(
        "日期",
        "帳戶",
        "收支",
        "分類",
        "項目",
        "金額",
        "備註",
        "家庭",
        "誰付的",
      ),
      entry(
        "2032-02-01",
        "測試錢包",
        "支出",
        "早餐",
        "飯糰",
        74,
        "",
        "家庭",
        "自己",
      ),
      entry(),
    ],
    出勤: [entry("日期", "出勤"), entry("2032-02-01", "有")],
    帳戶: [
      entry("帳戶", "收入", "支出", "淨額", "起始餘額", "目前餘額", "備註"),
      entry("測試錢包", 0, 74, -74, 1000, 926),
      entry("測試信用卡", 0, 0, 0, 0, 0),
    ],
  };
  const titles = Object.keys(grid);
  const legacy = grid.明細[1];
  legacy.values[0].note = "保留舊註解";
  const getName = (r) => r.split("'")[1];
  let race = false,
    patches = 0;
  ctx.Utilities = { ...api.Utilities, getUuid: randomUUID };
  service.get = (id, opts) => {
    if (!opts.ranges) return metadata(id);
    assert.equal(id, "sandbox");
    if (race && opts.ranges.length === 1) {
      race = false;
      grid.明細.push(
        entry("2032-02-09", "測試錢包", "收入", "獎金", "外勤", 250),
      );
    }
    return {
      sheets: opts.ranges.map((r) => {
        const title = getName(r);
        return {
          properties: { title, sheetId: titles.indexOf(title) },
          data: [{ rowData: grid[title] }],
        };
      }),
    };
  };
  service.batchUpdate = ({ requests }, id) => {
    assert.equal(id, "sandbox");
    patches++;
    for (const { appendCells, updateCells } of requests) {
      const a = appendCells || updateCells;
      const name = titles[appendCells ? a.sheetId : a.start.sheetId];
      assert(["出勤", "明細"].includes(name));
      a.rows.forEach((row) => {
        const out = appendCells ? entry() : grid[name][a.start.rowIndex];
        assert(row.values.length <= (name === "出勤" ? 2 : 7));
        row.values.forEach((c, i) => {
          const cell = (out.values[i] ??= {});
          if (a.fields.includes("userEnteredValue")) {
            assert(!c.userEnteredValue?.formulaValue);
            cell.effectiveValue = cell.userEnteredValue = c.userEnteredValue;
          }
          if (a.fields.includes("note")) cell.note = c.note;
        });
        if (appendCells) grid[name].push(out);
      });
    }
  };
  const call = (action, rule) =>
    run({
      action,
      month: "2032-02",
      ...(rule ? { rule } : {}),
    });
  const query = () => call("dashboard").data;
  const data = {
    kind: "支出",
    account: "測試錢包",
    day: "2032-02-06",
    category: "餐飲",
    item: "午餐",
    amount: 150,
    note: "計入預算",
    to: "",
  };
  const change = (d, old = {}, confirmed = false) => ({
    id: old.id ?? uid(),
    expected: old.expected ?? "",
    request: uid(),
    data: d,
    confirmed,
  });
  const check = (action, rule) => {
    const r = call(action, rule);
    assert.equal(r.error, undefined);
    assert.equal(r.data.version, 3);
  };
  delete properties.FINANCE_SETTINGS_ID;
  // A connection check must never reach the lock or the Sheets service.
  const lock = ctx.LockService,
    sheets = ctx.Sheets;
  let accesses = 0;
  try {
    ctx.LockService = ctx.Sheets = new Proxy(
      {},
      {
        get() {
          accesses++;
          throw Error("unexpected access");
        },
      },
    );
    // Two versioned deployments can share one project's script properties.
    // P0 verifies the editor's identity while ledger access is still disabled.
    assert.equal(properties.FINANCE_ENVIRONMENT, "LIVE_READONLY");
    const grants = properties.FINANCE_SETTINGS_ACTIONS;
    delete properties.FINANCE_SETTINGS_ACTIONS;
    assert.deepEqual(run({}), { source: "adam-journal-v2", error: "invalid" });
    assert.equal(call("dashboard").error, "permission");
    properties.FINANCE_SETTINGS_ACTIONS =
      grants + ",saveEntry,deleteEntry,restoreEntry,saveDay";
    assert.equal(call("saveEntry", change(data)).error, "permission");
    properties.FINANCE_ENVIRONMENT = "LIVE_EDIT";
    assert.deepEqual(run({}), { source: "adam-journal-v2", error: "invalid" });
    assert.equal(accesses, 0);
  } finally {
    ctx.LockService = lock;
    ctx.Sheets = sheets;
  }
  assert.equal(call("dashboard").source, "adam-journal-v2");
  assert.equal(
    call("saveEntry", change({ ...data, amount: -1 })).error,
    "invalid",
  );
  const initial = query();
  assert.equal(initial.months.length, 23);
  assert.equal(initial.months.at(-1).month, "2030-04");
  assert.equal(initial.transactions.length, 1);
  assert.equal(
    run({ month: "2032-02", action: "dashboard", key: "legacy" }).error,
    "invalid",
  );
  const owner = properties.FINANCE_USER;
  for (const other of ["", "another@example.invalid"]) {
    properties.FINANCE_USER = other;
    assert.equal(call("dashboard").error, "unauthorized");
    assert.equal(call("saveEntry", change(data)).error, "unauthorized");
    assert.equal(
      call("saveDay", change({ day: data.day, worked: true })).error,
      "unauthorized",
    );
  }
  properties.FINANCE_USER = owner;
  assert.equal(patches, 0);
  assert.equal(properties.FINANCE_SETTINGS_ID, undefined);
  const before = initial.transactions[0].editor;
  const add = change(data);
  check("saveEntry", add);
  check("saveEntry", add);
  assert.equal(patches, 1);
  assert.equal(grid.明細.length, 4);
  assert.deepEqual(raw(grid.明細[2]), []);
  assert.equal(call("saveEntry", change(data)).error, "duplicate");
  const invoice = { ...data, item: "代購", note: "AB-00001234", amount: 633 };
  check("saveEntry", change(invoice));
  assert.equal(
    query().transactions.find((t) => t.item === invoice.item).impact,
    invoice.amount,
  );
  assert.equal(
    call(
      "saveEntry",
      change({
        ...invoice,
        amount: 603,
        account: "測試信用卡",
        note: "AB00001234",
      }),
    ).error,
    "duplicate",
  );
  check(
    "saveEntry",
    change({ ...data, item: "飯糰", day: "2032-02-01", amount: 83 }, before),
  );
  assert.deepEqual(raw(legacy).slice(7), ["家庭", "自己"]);
  assert(legacy.values[0].note.startsWith("保留舊註解\n"));
  assert.equal(call("saveEntry", change(data, before)).error, "conflict");
  const saved = query().transactions.find((t) => t.item === "午餐");
  assert.equal(
    call("deleteEntry", change(null, saved.editor)).error,
    "protected",
  );
  check("deleteEntry", change(null, saved.editor, true));
  assert(!query().transactions.some((t) => t.item === "午餐"));
  check("restoreEntry", change(null, query().journal.deleted[0], true));
  assert.equal(query().journal.deleted.length, 0);
  const pair = {
    ...data,
    kind: "信用卡繳款",
    category: "轉帳",
    to: "測試信用卡",
    amount: 321,
  };
  check("saveEntry", change(pair));
  assert.equal(call("saveEntry", change(pair)).error, "duplicate");
  const transfer = query().transactions.filter((t) => t.category === "轉帳");
  assert.equal(transfer.length, 2);
  assert(transfer.every((t) => t.impact === 0 && t.kind === "內部移轉"));
  check("saveEntry", change({ ...pair, amount: 351 }, transfer[0].editor));
  assert.deepEqual(
    grid.明細.slice(-2).map((r) => raw(r)[5]),
    [351, 351],
  );
  const remove = query().transactions.find((t) => t.category === "轉帳");
  check("deleteEntry", change(null, remove.editor, true));
  assert(!query().transactions.some((t) => t.category === "轉帳"));
  check("restoreEntry", change(null, query().journal.deleted[0], true));
  const day = { day: "2032-02-03", worked: true };
  check("saveDay", change(day));
  assert.equal(call("saveDay", change(day)).error, "conflict");
  check(
    "saveDay",
    change(
      { ...day, worked: false },
      query().journal.days.find((t) => t.day === day.day),
    ),
  );
  assert.equal(query().months[0].days, 1);
  race = true;
  const n = patches;
  assert.equal(
    call("saveEntry", change({ ...data, item: "交通", amount: 521 })).error,
    "conflict",
  );
  assert.equal(patches, n);
  const row = entry("2032-02-09", "測試錢包", "支出", "餐飲", "受保護", 38);
  grid.明細.push(row);
  const old = query().transactions.find((t) => t.item === "受保護");
  row.values[5].userEnteredValue = { formulaValue: "=19*2" };
  assert.equal(
    call("deleteEntry", change(null, old.editor, true)).error,
    "conflict",
  );
  assert(!query().transactions.find((t) => t.item === "受保護").editor);
  assert.deepEqual(
    grid.帳戶
      .map(raw)
      .slice(1)
      .map((r) => r[5]),
    [926, 0],
  );
  console.log(
    "Journal VM: replay, duplicates, corrections, transfer pairs, recovery, attendance, concurrent append, formula and H:I protection OK",
  );
  if (process.env.JOURNAL_BROWSER === "1") await browserCheck(ctx.financeRead);
}
async function browserCheck(execute) {
  const b = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
  });
  try {
    for (const width of [390, 430, 768, 1440]) {
      const p = await b.newPage({
        viewport: { width, height: width === 390 ? 844 : 930 },
        serviceWorkers: "block",
        reducedMotion: "reduce",
        colorScheme: [430, 1440].includes(width) ? "dark" : "light",
      });
      p.setDefaultTimeout(6000);
      await p.clock.setFixedTime(new Date("2032-02-20T03:00:00Z"));
      await p.route("https://**/*", (r) => r.abort());
      await mockGoogle(p);
      const reads = [];
      let checking = true,
        attempts = 0,
        simulation = false;
      await p.route("https://script.googleapis.com/**", (route) => {
        const req = route.request();
        assert.equal(
          req.url(),
          runURL(process.env.FINANCE_EDIT_EXPECTED_ID || readId),
        );
        assert.equal(req.headers().authorization, "Bearer " + token);
        const body = req.postDataJSON();
        const payload = command(body);
        if (payload.action === "dashboard") reads.push(payload.month);
        if (checking) {
          attempts++;
          assert.deepEqual(payload, {});
          assert.deepEqual(body.parameters, ["{}"]);
          if (simulation)
            return route.fulfill({
              json: {
                done: true,
                error: {
                  code: 3,
                  details: [
                    {
                      errorMessage:
                        "Script function not found: financeRead private-sentinel",
                    },
                  ],
                },
              },
            });
        }
        const reply = JSON.parse(execute(body.parameters[0]));
        if (
          payload.action === "dashboard" &&
          payload.month === "2032-02" &&
          reply.data
        ) {
          // Simulate legacy journal responses with and without editable notes.
          const t = reply.data.transactions.find((r) => r.item === "代購");
          assert.equal(t.impact, 633);
          if (width === 390) {
            t.impact = null;
            reply.data.transactions.push(
              { ...t, category: "核對測試", item: "一般發票" },
              {
                ...t,
                category: "核對測試",
                item: "矛盾指示",
                editor: { ...t.editor, note: "不計入預算，計入預算" },
              },
              {
                ...t,
                category: "核對測試",
                item: "無備註權限",
                editor: undefined,
              },
              { ...t, category: "核對測試", item: "明確排除", impact: 0 },
            );
          }
        }
        return route.fulfill({
          json: {
            done: true,
            response: { result: JSON.stringify(reply) },
          },
          headers: { "Access-Control-Allow-Origin": "http://localhost:3004" },
        });
      });
      await p.goto("http://localhost:3004/adam_os/#/finance");
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).click();
      const see = (s) => p.getByText(s, { exact: true }).first().waitFor();
      const test = p.getByRole("button", {
        name: "檢查 Google 連線",
        exact: true,
      });
      await test.focus();
      await p.keyboard.press("Enter");
      await see("Google 帳號與編輯服務正常。（P0）");
      assert.equal(attempts, 1);
      assert.equal(
        await p.locator("input[type=password],.journalActions").count(),
        0,
      );
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (width === 390 || width === 1440) {
        simulation = true;
        await test.click();
        await see("找不到 financeRead，請核對部署版本。（G5）");
        assert.equal(attempts, 2);
        assert(
          !(await p.locator("body").innerText()).includes("private-sentinel"),
        );
        await p.screenshot({ path: "shots/check-" + width + ".png" });
        simulation = false;
      }
      checking = false;
      await click("連線");
      assert.equal(await p.locator("input[type=password]").count(), 0);
      await see("共用帳本 · 可編輯");
      assert(
        (await p.evaluate(() => window.grantOptions.scopes)).includes(
          "auth/spreadsheets ",
        ),
      );
      assert.deepEqual(reads, ["2032-02"]);
      if (width === 390) {
        const nav = p.getByRole("navigation");
        await nav.getByText("預算", { exact: true }).click();
        const block = p.locator(".fBlock").filter({ hasText: "核對測試" });
        await block.getByText("已用 NT$ 633", { exact: true }).waitFor();
        await block.getByText("2 筆待確認", { exact: true }).waitFor();
        await nav.getByText("總覽", { exact: true }).click();
      }
      await click("上個月");
      await see("該月無資料");
      await click("出勤");
      assert.equal(
        await p.locator("input[type=date]").inputValue(),
        "2032-01-01",
      );
      await p.keyboard.press("Escape");
      const picker = p.locator("input[type=month]");
      await picker.fill("2031-03");
      await see("該月無資料");
      await picker.fill("2032-02");
      await see("已連線");
      assert.deepEqual(reads, ["2032-02"]);
      if (width === 390) {
        await picker.fill("2031-02");
        await see("該月無資料");
        assert.deepEqual(reads, ["2032-02", "2031-02"]);
        await picker.fill("2032-02");
        await see("已連線");
        assert.equal(reads.length, 2);
        await click("更新");
        await see("已連線");
        assert.equal(reads.length, 3);
      }
      await click("記一筆");
      await p.locator("[name=amount]").fill("328");
      await p.locator("[name=category]").fill("生活");
      await p.locator("[name=item]").fill("日用品");
      assert(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            document.querySelector(".sheet").scrollWidth <=
              document.querySelector(".sheet").clientWidth + 1,
        ),
      );
      await p.screenshot({ path: "shots/edit-" + width + ".png" });
      if (width === 390) {
        await click("確認記帳");
        await see("已儲存並更新帳本");
        assert.equal(reads.length, 4);
        await click("上個月");
        await see("該月無資料");
        await click("下個月");
        await see("已連線");
        assert.equal(reads.length, 4);
        await p
          .locator("summary")
          .filter({ hasText: "日用品" })
          .first()
          .click();
        await click("編輯明細");
        p.on("dialog", (d) => d.accept());
        await click("刪除");
        await see("已儲存並更新帳本");
        await click("回收筒");
        await click("還原");
        await see("已儲存並更新帳本");
        await click("出勤");
        await p
          .getByRole("dialog")
          .getByRole("button", { name: "出勤", exact: true })
          .click();
        await see("已儲存並更新帳本");
        await p
          .getByRole("navigation")
          .getByText("預算", { exact: true })
          .click();
        await click("編輯");
        await p.locator("[name=base]").fill("15000");
        await click("確認儲存");
        await see("已儲存並更新帳本");
      } else await p.keyboard.press("Escape");
      await click("鎖定");
      await see("已鎖定");
      assert(!(await p.locator(".journalActions").count()));
      const last = reads.length;
      await click("連線");
      await see("已連線");
      assert.equal(reads.length, last + 1);
      await p.close();
      console.log("Journal browser", width, "OK");
    }
  } finally {
    await b.close();
  }
}
