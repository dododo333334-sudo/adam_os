// Adam OS · isolated read-only API executable.
function financeRead(payload) {
  // SHARED_READERS

  function readBook_(id, action) {
    const metadata = Sheets.Spreadsheets.get(id, {
      fields: "properties(timeZone),sheets(properties(title))",
    });
    require_(metadata.properties?.timeZone === zone, "timezone");
    const existing = new Set(metadata.sheets.map((x) => x.properties.title));
    const names = ["預算設定", "出勤"];
    if (action === "dashboard")
      names.push(
        "明細",
        "帳戶",
        "資產歷史",
        "財務目標",
        "固定支出",
        ...Object.values(portfolioTables_()),
      );
    const present = names.filter((name) => existing.has(name));
    require_(present.length, "missing");
    const batch = Sheets.Spreadsheets.Values.batchGet(id, {
      ranges: present.map((name) => "'" + name + "'"),
      majorDimension: "ROWS",
      valueRenderOption: "UNFORMATTED_VALUE",
      dateTimeRenderOption: "SERIAL_NUMBER",
    });
    require_(batch.valueRanges?.length === present.length, "schema");
    const sheets = new Map();
    present.forEach((name, i) => {
      const rows = batch.valueRanges[i].values || [];
      const width = rows[0]?.length || 0;
      const dateCol =
        name === "預算設定" ? 8 : ["明細", "出勤"].includes(name) ? 0 : -1;
      const values = () => {
        require_(width > 0, "schema");
        return rows.map((row, index) => {
          require_(row.length <= width, "schema");
          const result = Array.from({ length: width }, (_, j) => row[j] ?? "");
          // Sheets serials represent local wall time. The workbook must be in Taipei.
          if (index && dateCol >= 0 && typeof result[dateCol] === "number") {
            result[dateCol] = new Date(
              Math.round((result[dateCol] - 25569) * 86400000) - 8 * 3600000,
            );
          }
          return result;
        });
      };
      sheets.set(name, {
        getDataRange: () => ({ getValues: values }),
        getRange: () => ({ getValues: () => [rows[0] || []] }),
      });
    });
    return { getSheetByName: (name) => sheets.get(name) };
  }

  function readRequest_() {
    const p = ownerProperties_();
    require_(typeof payload === "string" && payload.length < 4096);
    const q = JSON.parse(payload);
    require_(
      fields_(q, ["action", "month", "key"]) &&
        typeof q.month === "string" &&
        monthPattern.test(q.month),
    );
    require_(validKey_(q.key, p.FINANCE_KEY_SHA256), "unauthorized");
    const allowed = (p.FINANCE_ACTIONS || "").split(",").map((x) => x.trim());
    require_(
      p.FINANCE_ENVIRONMENT === "SANDBOX" &&
        !!p.FINANCE_SHEET_ID &&
        p.FINANCE_SNAPSHOT_ENABLED === undefined &&
        allowed.every((a) => financeReads.includes(a)) &&
        financeReads.includes(q.action) &&
        allowed.includes(q.action),
      "permission",
    );
    const ss = readBook_(p.FINANCE_SHEET_ID, q.action);
    if (q.action === "dashboard") return dashboard_(ss, q.month);
    const rules = rules_(ss.getSheetByName("預算設定"));
    const days = read_(ss.getSheetByName("出勤"), ["日期", "出勤"]);
    return {
      version: 1,
      timeZone: zone,
      month: q.month,
      data: calculate_(days, rules, q.month),
    };
  }

  try {
    return JSON.stringify({ source: "adam-sheets-v1", data: readRequest_() });
  } catch (e) {
    const codes = [
      "invalid",
      "unauthorized",
      "permission",
      "missing",
      "schema",
      "marker",
      "timezone",
    ];
    return JSON.stringify({
      source: "adam-sheets-v1",
      error: codes.includes(e?.message) ? e.message : "unavailable",
    });
  }
}
