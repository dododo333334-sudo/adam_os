// Settings and journal executables share a single validation and locking path.
function settingsRequest_(p, q) {
  const actions = editing
    ? [...financeWrites, "saveEntry", "deleteEntry", "restoreEntry", "saveDay"]
    : financeWrites;
  const journal =
    editing && !financeWrites.includes(q.action) && q.action !== "dashboard";
  const write = actions.includes(q.action);
  const grants = (p.FINANCE_SETTINGS_ACTIONS || "")
    .split(",")
    .map((s) => s.trim());
  require_(
    p.FINANCE_ENVIRONMENT === (editing ? "LIVE_EDIT" : "LIVE_READONLY") &&
      p.FINANCE_ACTIONS === "dashboard" &&
      !!p.FINANCE_SHEET_ID &&
      p.FINANCE_SNAPSHOT_ENABLED === undefined &&
      grants.length === actions.length &&
      actions.every((name) => grants.includes(name)) &&
      (q.action === "dashboard" || (write && grants.includes(q.action))),
    "permission",
  );
  require_(
    fields_(
      q,
      write ? ["action", "month", "rule"] : ["action", "month"],
    ),
  );
  const lock = LockService.getScriptLock();
  require_(lock.tryLock(5000), "busy");
  try {
    // Reload after taking the lock so concurrent first saves see one destination.
    const props = PropertiesService.getScriptProperties();
    const current = ownerProperties_();
    for (const name of [
      "FINANCE_USER",
      "FINANCE_SHEET_ID",
      "FINANCE_SETTINGS_ACTIONS",
      "FINANCE_ENVIRONMENT",
      "FINANCE_ACTIONS",
      "FINANCE_SNAPSHOT_ENABLED",
    ])
      require_(current[name] === p[name], "permission");
    const target = current.FINANCE_SETTINGS_ID;
    require_(
      target === undefined || (!!target && target !== p.FINANCE_SHEET_ID),
      "permission",
    );
    const ledger = readBook_(p.FINANCE_SHEET_ID, "dashboard");
    const headers = new Map([
      ["預算設定", budgetColumns],
      ["財務目標", recordColumns],
      ["固定支出", recordColumns],
      ...Object.values(portfolioTables_()).map((name) => [name, recordColumns]),
    ]);
    if (editing)
      headers.set("操作紀錄", ["請求", "動作", "日期時間", "變更內容", "版本"]);
    const names = [...headers.keys()];
    const marker = "adam-os-finance-settings-v1";
    const columns = (name) =>
      "'" + name + "'!A:" + (name === "預算設定" ? "I" : "E");
    let ranges;
    if (target) {
      const meta = Sheets.Spreadsheets.get(target, {
        fields: "spreadsheetId,sheets(properties(title))",
      });
      require_(
        meta.spreadsheetId === target &&
          meta.sheets?.some((s) => s.properties.title === marker) &&
          meta.sheets?.length === names.length + 1 &&
          names.every((n) => meta.sheets.some((s) => s.properties.title === n)),
        "settings",
      );
      ranges = Sheets.Spreadsheets.Values.batchGet(target, {
        ranges: names.map(columns),
        majorDimension: "ROWS",
        valueRenderOption: "UNFORMATTED_VALUE",
      }).valueRanges;
      require_(ranges?.length === names.length, "settings");
    }
    // All writes go through the shared typed validators, before creating any file.
    const settings = new Map();
    let pending;
    names.forEach((name, i) => {
      const head = headers.get(name);
      const rows = target ? ranges[i]?.values : [head];
      require_(rows?.length && !diff_(rows[0], head).length, "settings");
      if (name === "預算設定")
        for (const row of rows.slice(1)) {
          require_(typeof row[8] === "string", "settings");
          row[8] = new Date(row[8]);
        }
      settings.set(name, {
        getDataRange: () => ({ getValues: () => rows }),
        appendRow: (row) => {
          require_(write && !pending && row.length === head.length);
          pending = {
            name,
            values: row.map((v) => (v instanceof Date ? v.toISOString() : v)),
          };
        },
      });
    });
    const combined = {
      getSheetByName: (name) =>
        settings.get(name) || ledger.getSheetByName(name),
    };
    if (!write) {
      const span = editing ? 12 : 1;
      const info = editing ? exposeJournal_(q.month, grid, settings, span) : null;
      const data = ledgerDashboard_(combined, q.month, summaries, span);
      for (const row of data.months)
        for (const cap of row.limits)
          cap.amount =
            row.days === null && cap.daily
              ? null
              : cap.base + (row.days ?? 0) * cap.daily + cap.adjustment;
      if (info) data.journal = info;
      return data;
    }
    if (journal) return journalWrite_(p, q, combined, settings, grid, persist);
    const budget = settings.get("預算設定");
    const receipt =
      q.action === "saveBudget"
        ? save_(budget, rules_(budget), q)
        : writeRecord_(combined, q);
    if (!pending) return receipt; // Exact replay of an already recorded request.
    persist();
    return receipt;
    function persist() {
      if (!target) {
        const rowData = (row) => ({
          values: row.map((value) => ({
            userEnteredValue:
              typeof value === "number"
                ? { numberValue: value }
                : { stringValue: value },
          })),
        });
        const created = Sheets.Spreadsheets.create(
          {
            properties: { title: "Adam OS 財務設定", timeZone: zone },
            sheets: [
              ...names.map((name) => ({
                properties: {
                  title: name,
                  gridProperties: { frozenRowCount: 1 },
                },
                data: [
                  {
                    rowData: [
                      rowData(headers.get(name)),
                      ...(name === pending.name
                        ? [rowData(pending.values)]
                        : []),
                    ],
                  },
                ],
              })),
              { properties: { title: marker, hidden: true } },
            ],
          },
          { fields: "spreadsheetId" },
        );
        require_(
          created.spreadsheetId && created.spreadsheetId !== p.FINANCE_SHEET_ID,
          "settings",
        );
        props.setProperty("FINANCE_SETTINGS_ID", created.spreadsheetId);
      } else {
        const result = Sheets.Spreadsheets.Values.append(
          { values: [pending.values] },
          target,
          columns(pending.name),
          {
            valueInputOption: "RAW",
            insertDataOption: "INSERT_ROWS",
          },
        );
        require_(result.updates?.updatedRows === 1, "unavailable");
      }
    }
  } finally {
    lock.releaseLock();
  }
}
