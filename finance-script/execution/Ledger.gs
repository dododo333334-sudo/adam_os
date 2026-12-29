// Calendar dates in this ledger are local labels, not UTC instants.
function ledgerDay_(value) {
  if (typeof value === "number") {
    require_(
      Number.isInteger(value) && value >= 1 && value <= 2958465,
      "schema",
    );
    return new Date((value - 25569) * 86400000 - 8 * 3600000);
  }
  require_(
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value),
    "schema",
  );
  const date = new Date(value + "T00:00:00+08:00");
  require_(
    Number.isFinite(date.getTime()) &&
      Utilities.formatDate(date, zone, "yyyy-MM-dd") === value,
    "schema",
  );
  return date;
}

function ledgerAttendance_(rows, summaries) {
  const daily = [rows[0]];
  for (const [label, mark] of rows.slice(1)) {
    if (label === "" && mark === "") continue;
    const range =
      typeof label === "string" &&
      label.match(/^(\d{4}-\d{2}-\d{2})~(\d{4}-\d{2}-\d{2})$/);
    if (range) {
      const start = ledgerDay_(range[1]),
        end = ledgerDay_(range[2]);
      const count =
        typeof mark === "string" &&
        mark.match(/^有（([1-9]\d?)天，日期未記）$/);
      require_(
        count &&
          start <= end &&
          Number(count[1]) <= 1 + (end - start) / 86400000,
        "marker",
      );
      summaries.push({
        start,
        end,
        days: Number(count[1]),
        month: range[1].slice(0, 7),
        last: range[2].slice(0, 7),
      });
    } else {
      daily.push([ledgerDay_(label), mark === "有" ? true : mark]);
    }
  }
  for (const s of summaries) {
    s.ambiguous =
      s.month !== s.last ||
      daily.slice(1).some(([day]) => day >= s.start && day <= s.end) ||
      summaries.some((t) => s !== t && s.start <= t.end && s.end >= t.start);
  }
  return daily;
}

// Aggregate only. Never manufacture attendance dates or double count overlapping rows.
function ledgerDashboard_(book, month, summaries, span = 1) {
  const data = dashboard_(book, month, span);
  if (data.issues.some((x) => x.startsWith("出勤"))) return data;
  for (const row of data.months) {
    const spans = summaries.filter(
      (s) => s.month <= row.month && row.month <= s.last,
    );
    if (!spans.length) continue;
    if (spans.some((s) => s.ambiguous)) {
      row.days = null;
      data.issues.push("出勤 " + row.month + " 區間待確認");
    } else {
      row.days = spans.reduce((n, s) => n + s.days, row.days ?? 0);
    }
  }
  return data;
}
