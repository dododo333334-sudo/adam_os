// Adam OS · version-pinned API executable.
function financeRead(payload) {
  const live = /* LIVE */ false;
  const settingsEnabled = /* SETTINGS */ false;
  const editing = /* EDIT */ false;
  const source = editing
    ? "adam-journal-v1"
    : settingsEnabled
      ? "adam-settings-v1"
      : live
        ? "adam-ledger-readonly-v1"
        : "adam-sheets-v1";
  const summaries = [];
  const grid = new Map();
  // SHARED_READERS

  function readBook_(id, action) {
    const metadata = Sheets.Spreadsheets.get(id, {
      fields: "properties(timeZone),sheets(properties(title))",
    });
    require_(
      metadata.properties?.timeZone === zone ||
        (live && metadata.properties?.timeZone === "Etc/GMT"),
      "timezone",
    );
    const existing = new Set(metadata.sheets.map((x) => x.properties.title));
    const names = live ? ["明細", "帳戶", "出勤"] : ["預算設定", "出勤"];
    if (!live && action === "dashboard")
      names.push(
        "明細",
        "帳戶",
        "資產歷史",
        "財務目標",
        "固定支出",
        ...Object.values(portfolioTables_()),
      );
    const present = names.filter((name) => existing.has(name));
    require_(
      live ? present.length === names.length : present.length,
      "missing",
    );
    const columns = { 明細: "A:I", 帳戶: "A:G", 出勤: "A:B" };
    const batch = editing
      ? readGrids_(id, present, columns, grid)
      : Sheets.Spreadsheets.Values.batchGet(id, {
          ranges: present.map(
            (name) => "'" + name + "'" + (live ? "!" + columns[name] : ""),
          ),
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
        const normalized = rows.map((row, index) => {
          require_(row.length <= width, "schema");
          const result = Array.from({ length: width }, (_, j) => row[j] ?? "");
          // Sheets serials represent local wall time. The legacy ledger stores calendar labels even in GMT.
          if (live && index && dateCol === 0) {
            if (name === "明細" && result.some((v) => v !== ""))
              result[0] = ledgerDay_(result[0]);
          } else if (
            index &&
            dateCol >= 0 &&
            typeof result[dateCol] === "number"
          ) {
            result[dateCol] = new Date(
              Math.round((result[dateCol] - 25569) * 86400000) - 8 * 3600000,
            );
          }
          if (editing && index && name === "明細")
            result.editor = grid.get(name).rows[index - 1]?.editor;
          return result;
        });
        return live && name === "出勤"
          ? ledgerAttendance_(normalized, summaries)
          : normalized;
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
      (settingsEnabled || fields_(q, ["action", "month", "key"])) &&
        typeof q.month === "string" &&
        monthPattern.test(q.month),
    );
    require_(validKey_(q.key, p.FINANCE_KEY_SHA256), "unauthorized");
    if (settingsEnabled) return settingsRequest_(p, q);
    const allowed = (p.FINANCE_ACTIONS || "").split(",").map((x) => x.trim());
    require_(
      p.FINANCE_ENVIRONMENT === (live ? "LIVE_READONLY" : "SANDBOX") &&
        (!live ||
          (p.FINANCE_ACTIONS === "dashboard" && q.action === "dashboard")) &&
        !!p.FINANCE_SHEET_ID &&
        p.FINANCE_SNAPSHOT_ENABLED === undefined &&
        allowed.every((a) => financeReads.includes(a)) &&
        financeReads.includes(q.action) &&
        allowed.includes(q.action),
      "permission",
    );
    const ss = readBook_(p.FINANCE_SHEET_ID, q.action);
    if (live) return ledgerDashboard_(ss, q.month, summaries);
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
    return JSON.stringify({ source, data: readRequest_() });
  } catch (e) {
    const codes = [
      "invalid",
      "settings",
      "busy",
      "duplicate",
      "uncertain",
      "protected",
      "conflict",
      "unauthorized",
      "permission",
      "missing",
      "schema",
      "marker",
      "timezone",
    ];
    return JSON.stringify({
      source,
      error: codes.includes(e?.message) ? e.message : "unavailable",
    });
  }
}
