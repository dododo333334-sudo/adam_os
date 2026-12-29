// Editor only. Copy into a fresh, isolated test project only.
// No input IDs, no writes to existing workbooks, no deployment or triggers.
function sandboxConfig_() {
  const p = ownerProperties_();
  require_(
    Session.getScriptTimeZone() === zone &&
      /^[0-9a-f]{64}$/.test(p.FINANCE_KEY_SHA256) &&
      p.FINANCE_ACTIONS === "month,dashboard" &&
      p.FINANCE_SNAPSHOT_ENABLED === undefined,
    "invalid",
  );
  return p;
}

function createFinanceSandbox() {
  return locked_(() => {
    const p = sandboxConfig_();
    require_(p.FINANCE_SHEET_ID === undefined, "conflict");
    const book = SpreadsheetApp.create("Adam OS 財務驗收（虛構資料）");
    book.setSpreadsheetTimeZone(zone);
    const day = new Date("2032-02-17T04:00:00Z");
    const tables = [
      [
        "明細",
        [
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
          [day, "測試錢包", "支出", "交通", "單程票", 74, "計入預算", "", ""],
        ],
      ],
      [
        "帳戶",
        [
          ["帳戶", "收入", "支出", "淨額", "起始餘額", "目前餘額", "備註"],
          ["測試錢包", 0, 74, -74, 1000, 926, ""],
        ],
      ],
      [
        "出勤",
        [
          ["日期", "出勤"],
          [day, true],
        ],
      ],
      ["月統計", [["僅供人工驗收，不建立公式"]]],
    ];
    for (const [name, rows] of tables) {
      book
        .insertSheet(name)
        .getRange(1, 1, rows.length, rows[0].length)
        .setValues(rows);
    }
    SpreadsheetApp.flush();
    PropertiesService.getScriptProperties().setProperty(
      "FINANCE_SHEET_ID",
      book.getId(),
    );
    return "已建立隔離試算表，請先執行 previewFinance。";
  });
}

// No write, no key input, no identity, URLs, sheet IDs or row values in the report.
function verifyFinanceSandbox() {
  const p = sandboxConfig_();
  require_(p.FINANCE_SHEET_ID, "missing");
  const book = SpreadsheetApp.openById(p.FINANCE_SHEET_ID);
  require_(book.getSpreadsheetTimeZone() === zone, "invalid");
  const checks = previewFinance();
  require_(
    checks.every((x) => x.status === "相符" || x.status === "人工核對區塊"),
    "schema",
  );
  const d = dashboard_(book, "2032-02");
  require_(
    d.issues.length === 0 &&
      d.months[0].days === 1 &&
      d.transactions?.length === 1 &&
      d.transactions[0].impact === 74 &&
      d.accounts?.length === 1 &&
      d.accounts[0].balance === 926,
    "schema",
  );
  return "隔離資料檢查通過，尚未驗證瀏覽器或網頁應用程式。";
}
