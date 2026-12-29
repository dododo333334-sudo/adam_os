// App-generated notes carry identity across sorting, without adding ledger columns.
function fingerprint_(value) {
  return Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify(value),
    Utilities.Charset.UTF_8,
  )
    .map((n) => (n & 255).toString(16).padStart(2, "0"))
    .join("");
}
function readGrids_(id, names, columns, grid) {
  const book = Sheets.Spreadsheets.get(id, {
    ranges: names.map((n) => "'" + n + "'!" + columns[n]),
    fields:
      "sheets(properties(title,sheetId),data(rowData(values(userEnteredValue,effectiveValue,note))))",
  });
  return {
    valueRanges: names.map((name) => {
      const sheet = book.sheets.find((s) => s.properties.title === name);
      const raw = sheet?.data?.[0]?.rowData;
      require_(raw?.length, "schema");
      const width = columns[name].slice(-1).charCodeAt(0) - 64;
      const rows = raw.map(({ values = [] }, index) => {
        const cells = Array.from({ length: width }, (_, i) => values[i] || {});
        const vals = cells.map((c) =>
          c.effectiveValue?.errorValue
            ? null
            : (Object.values(c.effectiveValue || {})[0] ?? ""),
        );
        const note = cells[0].note || "";
        const tag = note.match(
          /(?:^|\n)AdamOS:([\w-]+):([\w-]+):([12]):([12])$/,
        );
        return {
          index,
          vals,
          note,
          base: tag ? note.slice(0, tag.index) : note,
          id: tag?.[1],
          request: tag?.[2],
          part: Number(tag?.[3]),
          count: Number(tag?.[4]),
          blocked: cells.some(
            (c) =>
              c.userEnteredValue?.formulaValue !== undefined ||
              (c.effectiveValue && !c.userEnteredValue) ||
              c.effectiveValue?.errorValue,
          ),
        };
      });
      const values = rows.map((r) => r.vals);
      grid.set(name, {
        sheetId: sheet.properties.sheetId,
        rows: rows.slice(1),
        header: values[0],
      });
      return { values };
    }),
  };
}
function calendar_(value) {
  return Utilities.formatDate(ledgerDay_(value), zone, "yyyy-MM-dd");
}
function groupRows_(grid, name) {
  const sheet = grid.get(name);
  const head =
    name === "明細"
      ? [
          "日期",
          "帳戶",
          "收支",
          "分類",
          "項目",
          "金額",
          "備註",
          "家庭",
          "誰付的",
        ]
      : ["日期", "出勤"];
  require_(!diff_(sheet.header, head).length, "schema");
  const groups = new Map();
  for (const r of sheet.rows) {
    if (!r.id && !r.vals.some((v) => v !== "")) continue;
    // An untagged legacy record must be a unique, unchanged full-row match.
    const id = r.id || "old" + fingerprint_([r.vals, r.note]);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(r);
  }
  const result = new Map();
  for (const [id, rs] of groups) {
    rs.sort((a, b) => a.part - b.part);
    const a = rs[0];
    if (
      rs.length !== (a.count || 1) ||
      rs.some(
        (r, i) =>
          r.blocked ||
          (a.id &&
            (r.part !== i + 1 ||
              r.count !== a.count ||
              r.request !== a.request)),
      )
    )
      continue;
    const expected = fingerprint_(rs.map((r) => [r.vals, r.note]));
    result.set(id, { id, expected, rs });
  }
  return result;
}
function intactPair_(rs) {
  const [a, b] = rs.map((r) => r.vals);
  return (
    b &&
    a[0] === b[0] &&
    a[1] !== b[1] &&
    a[2] === "支出" &&
    b[2] === "收入" &&
    a[3] === "轉帳" &&
    b[3] === "轉帳" &&
    a[4] === b[4] &&
    a[5] === b[5] &&
    a[6] === b[6]
  );
}
function logRows_(settings) {
  return settings.get("操作紀錄").getDataRange().getValues().slice(1);
}
function exposeJournal_(month, grid, settings, span) {
  const [year, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, m - span, 1)).toISOString().slice(0, 7);
  const inWindow = (day) => day.slice(0, 7) >= first && day.slice(0, 7) <= month;
  const deleted = [];
  const logs = new Map(logRows_(settings).map((row) => [row[0], row]));
  for (const { id, expected, rs } of groupRows_(grid, "明細").values()) {
    const a = rs[0],
      v = a.vals;
    if (!v[0]) {
      const log = logs.get(a.request);
      if (
        log?.[1] === "deleteEntry" &&
        rs.every((r) => r.vals.every((x) => x === ""))
      ) {
        const prev = JSON.parse(log[3]).before[0];
        const day = calendar_(prev[0]);
        if (inWindow(day))
          deleted.push({ id, expected, day, item: prev[4], amount: prev[5] });
      }
      continue;
    }
    if (rs.length > 1 && !intactPair_(rs)) continue;
    if (
      rs.length === 1 &&
      [v[2], v[3], v[4]].some((t) =>
        /轉帳|轉入|轉出|繳卡費|信用卡繳款|信用卡還款/.test(t),
      )
    )
      continue;
    for (const row of rs)
      row.editor = {
        id,
        expected,
        from: v[1],
        to: rs[1]?.vals[1] || "",
        note: v[6],
        direction: v[2],
      };
  }
  const days = [];
  for (const { id, expected, rs } of groupRows_(grid, "出勤").values()) {
    const [date, value] = rs[0].vals;
    if (!date || String(date).includes("~")) continue;
    const day = calendar_(date);
    if (inWindow(day))
      days.push({
        id,
        expected,
        day,
        worked: value === true || value === "有",
      });
  }
  return { deleted, days };
}
function duplicate_(old, v) {
  if (!old[0] || old[2] !== v[2]) return false;
  const stamp = (row) => ledgerDay_(row[0]).getTime();
  const difference = Math.abs(stamp(old) - stamp(v)) / 86400000;
  const refs = (row) =>
    String(row[6])
      .toUpperCase()
      .match(/[A-Z]{2}[- ]?\d{8}|[A-Z0-9]{12,}/g)
      ?.map((x) => x.replace(/[- ]/g, "")) || [];
  if (refs(old).some((x) => refs(v).includes(x))) return true;
  return (
    old[1] === v[1] &&
    difference <= 7 &&
    (old[5] === v[5] ||
      (old[4] === v[4] && old[3] !== "轉帳" && difference <= 1))
  );
}
function journalWrite_(p, q, combined, settings, grid, persist) {
  const x = q.rule;
  require_(
    fields_(x, ["id", "request", "expected", "data", "confirmed"]) &&
      id_(x.id) &&
      id_(x.request) &&
      typeof x.expected === "string" &&
      typeof x.confirmed === "boolean",
  );
  const attendance = q.action === "saveDay";
  const name = attendance ? "出勤" : "明細",
    width = attendance ? 2 : 7;
  const sheet = grid.get(name),
    groups = groupRows_(grid, name);
  const logs = logRows_(settings);
  const signature = fingerprint_([q.action, q.month, x]);
  const prior = logs.find((r) => r[0] === x.request);
  const receipt = { version: 3, id: x.id, month: q.month };
  if (prior) {
    require_(prior[4] === signature, "conflict");
    require_(
      verifiedRows_(sheet, x.request, JSON.parse(prior[3])),
      "uncertain",
    );
    return receipt;
  }
  const add = !x.expected;
  const old = groups.get(x.id);
  if (add)
    require_(
      !old && !sheet.rows.some((r) => r.id === x.id) && x.id.startsWith("j"),
      "conflict",
    );
  else require_(old && old.expected === x.expected, "conflict");
  const rs = old?.rs || [],
    before = rs.map((r) => r.vals.slice(0, width));
  const clearing = q.action === "deleteEntry",
    restoring = q.action === "restoreEntry";
  const d = x.data;
  let after;
  if (clearing || restoring) {
    require_(
      old &&
        d === null &&
        x.confirmed &&
        rs.every((r) => r.vals.slice(7).every((v) => v === "")),
      "protected",
    );
    if (clearing) {
      require_(
        before[0][0] && calendar_(before[0][0]).startsWith(q.month),
        "conflict",
      );
      after = rs.map(() => Array(width).fill(""));
    } else {
      const log = logs.find(
        (r) => r[0] === rs[0].request && r[1] === "deleteEntry",
      );
      require_(
        log && rs.every((r) => r.vals.every((v) => v === "")),
        "conflict",
      );
      after = JSON.parse(log[3]).before;
      require_(
        after.length === rs.length &&
          after.every(
            (row) =>
              row.length === 7 &&
              calendar_(row[0]).startsWith(q.month) &&
              cash_(row[5]),
          ),
        "protected",
      );
    }
  } else {
    require_(d && dateOnly_(d.day) && d.day.startsWith(q.month));
    if (attendance) {
      require_(fields_(d, ["day", "worked"]) && typeof d.worked === "boolean");
      require_(
        !sheet.rows.some((r) => {
          const v = r.vals[0];
          if (!v || rs.includes(r)) return false;
          if (String(v).includes("~")) {
            const [a, b] = v.split("~");
            return d.day >= a && d.day <= b;
          }
          return calendar_(v) === d.day;
        }),
        "conflict",
      );
      require_(add || calendar_(before[0][0]) === d.day);
      after = [[d.day, d.worked ? "有" : false]];
    } else {
      require_(
        fields_(d, [
          "day",
          "kind",
          "account",
          "to",
          "category",
          "item",
          "amount",
          "note",
        ]) &&
          ["收入", "支出", "轉帳", "信用卡繳款"].includes(d.kind) &&
          cash_(d.amount) &&
          d.amount > 0 &&
          typeof d.note === "string" &&
          d.note.length <= 500,
      );
      const pair = ["轉帳", "信用卡繳款"].includes(d.kind);
      require_(add || rs.length === (pair ? 2 : 1), "protected");
      require_(
        add || (before[0][0] && calendar_(before[0][0]).startsWith(q.month)),
        "conflict",
      );
      if (pair) {
        require_(d.to !== d.account && d.to && d.category === "轉帳");
        after = [
          [d.day, d.account, "支出", "轉帳", d.kind, d.amount, d.note],
          [d.day, d.to, "收入", "轉帳", d.kind, d.amount, d.note],
        ];
      } else {
        require_(
          d.to === "" &&
            text_(d.category) &&
            text_(d.item) &&
            ![d.category, d.item].some((t) =>
              /^(轉帳|轉入|轉出|繳卡費|信用卡繳款|信用卡還款)$/.test(t),
            ),
        );
        after = [
          [d.day, d.account, d.kind, d.category, d.item, d.amount, d.note],
        ];
      }
    }
  }
  if (!attendance) {
    if (rs.length === 2 && !restoring) require_(intactPair_(rs), "protected");
    if (
      rs.length === 1 &&
      !restoring &&
      before[0]
        .slice(2, 5)
        .some((v) => /轉帳|轉入|轉出|信用卡繳款|繳卡費|信用卡還款/.test(v))
    )
      throw Error("protected");
    const accounts = new Set(accounts_(combined).map((a) => a.name));
    for (const v of after)
      if (!clearing)
        require_(accounts.has(v[1]) && ["收入", "支出"].includes(v[2]));
    if (
      !clearing &&
      sheet.rows.some(
        (r) => !rs.includes(r) && after.some((v) => duplicate_(r.vals, v)),
      )
    )
      require_(q.action === "saveEntry" && x.confirmed, "duplicate");
  }
  const id = add ? x.id : rs[0].id || "j" + Utilities.getUuid();
  // Keep calendar dates numeric when updating a dated cell. Append new dates as
  // Sheets serials with a DATE format so existing date-based formulas work.
  if (!clearing && !restoring)
    for (const [i, row] of after.entries()) {
      if (add || typeof before[i][0] === "number")
        row[0] = Date.parse(row[0] + "T00:00:00Z") / 86400000 + 25569;
    }
  const log = { id, before, after };
  settings
    .get("操作紀錄")
    .appendRow([
      x.request,
      q.action,
      new Date().toISOString(),
      JSON.stringify(log),
      signature,
    ]);
  persist();
  const rows = after.map((values, i) => ({
    values: values.map((v, j) => {
      const cell = {};
      if (v !== "")
        cell.userEnteredValue =
          typeof v === "number"
            ? { numberValue: v }
            : typeof v === "boolean"
              ? { boolValue: v }
              : { stringValue: v };
      if (add && j === 0)
        cell.userEnteredFormat = {
          numberFormat: { type: "DATE", pattern: "yyyy-mm-dd" },
        };
      if (j === 0)
        cell.note =
          (rs[i]?.base ? rs[i].base + "\n" : "") +
          "AdamOS:" +
          id +
          ":" +
          x.request +
          ":" +
          (i + 1) +
          ":" +
          after.length;
      return cell;
    }),
  }));
  // Recheck after recording intent. A separate writer does not share this script lock.
  const latest = new Map();
  readGrids_(p.FINANCE_SHEET_ID, [name], { 明細: "A:I", 出勤: "A:B" }, latest);
  require_(fingerprint_(latest.get(name)) === fingerprint_(sheet), "conflict");
  const sheetId = sheet.sheetId;
  const requests = add
    ? [
        {
          appendCells: {
            sheetId,
            rows,
            fields: "userEnteredValue,note,userEnteredFormat.numberFormat",
          },
        },
      ]
    : rows.flatMap((row, i) => {
        const start = { sheetId, rowIndex: rs[i].index, columnIndex: 0 };
        return [
          { updateCells: { start, rows: [row], fields: "userEnteredValue" } },
          {
            updateCells: {
              start,
              rows: [{ values: [{ note: row.values[0].note }] }],
              fields: "note",
            },
          },
        ];
      });
  Sheets.Spreadsheets.batchUpdate({ requests }, p.FINANCE_SHEET_ID);
  const verify = new Map();
  readGrids_(p.FINANCE_SHEET_ID, [name], { 明細: "A:I", 出勤: "A:B" }, verify);
  require_(verifiedRows_(verify.get(name), x.request, log), "uncertain");
  return receipt;
}
function verifiedRows_(sheet, request, { id, after }) {
  const written = sheet.rows
    .filter((r) => r.request === request)
    .sort((a, b) => a.part - b.part);
  return (
    written.length === after.length &&
    written.every(
      (r, i) =>
        !r.blocked &&
        r.id === id &&
        r.part === i + 1 &&
        r.count === after.length &&
        JSON.stringify(r.vals.slice(0, after[i].length)) ===
          JSON.stringify(after[i]),
    )
  );
}
