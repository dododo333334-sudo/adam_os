// Same standalone project as Code.gs. Only the five versioned commands are public.
function portfolioTables_() {
  return {
    saveAccount: "帳戶設定",
    saveCard: "信用卡管理",
    saveBill: "信用卡帳單",
    saveLoan: "貸款管理",
    savePayment: "還款紀錄",
  };
}
function monthEndColumns_() {
  return ["月份", "投資總額", "確認無信用卡", "確認無貸款"];
}
function portfolioHeaders_() {
  return [
    ...Object.values(portfolioTables_()).map((n) => [n, recordColumns]),
    ["資產歷史", assetColumns],
    ["月底資產來源", monthEndColumns_()],
  ];
}
function initializePortfolio() {
  const p = ownerProperties_();
  return locked_(() => {
    const ss = SpreadsheetApp.openById(p.FINANCE_SHEET_ID);
    const preview = previewFinance();
    return portfolioHeaders_().map(([name, headers]) => {
      const plan = preview.find((x) => x.name === name);
      if (plan.status !== "可新增") return plan;
      const sheet = ss.insertSheet(name);
      sheet.getRange("A:A").setNumberFormat("@");
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      return { name, status: "已新增" };
    });
  });
}
function portfolio_(ss, source, history) {
  const result = { history };
  for (const [action, name] of Object.entries(portfolioTables_()))
    result[action] = source(name, () => records_(ss, action).items);
  return result;
}
function dateOnly_(s) {
  return (
    typeof s === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  );
}
function validatePortfolio_(action, d) {
  const day = (n) => cash_(n) && n >= 1 && n <= 31;
  switch (action) {
    case "saveAccount":
      return require_(
        fields_(d, ["name", "kind", "rank", "hidden", "liquid"]) &&
          text_(d.name) &&
          ["銀行存款", "現金", "電子支付", "信用卡"].includes(d.kind) &&
          cash_(d.rank) &&
          d.rank <= 9999 &&
          typeof d.hidden === "boolean" &&
          typeof d.liquid === "boolean" &&
          !(d.kind === "信用卡" && d.liquid),
      );
    case "saveCard":
      return require_(
        fields_(d, ["name", "close", "due", "limit", "debit"]) &&
          text_(d.name) &&
          day(d.close) &&
          day(d.due) &&
          cash_(d.limit) &&
          d.limit > 0 &&
          (d.debit === "" || (text_(d.debit) && d.debit !== d.name)),
      );
    case "saveBill":
      return require_(
        fields_(d, [
          "card",
          "month",
          "billed",
          "unbilled",
          "paid",
          "status",
          "dueDate",
        ]) &&
          id_(d.card) &&
          typeof d.month === "string" &&
          monthPattern.test(d.month) &&
          cash_(d.billed) &&
          cash_(d.unbilled) &&
          cash_(d.paid) &&
          d.paid <= d.billed &&
          dateOnly_(d.dueDate) &&
          d.dueDate.slice(0, 7) >= d.month &&
          ["未設定", "待扣款", "已扣款", "扣款失敗"].includes(d.status) &&
          (d.status !== "已扣款" || d.paid === d.billed),
      );
    case "saveLoan":
      return require_(
        fields_(d, [
          "name",
          "kind",
          "original",
          "opening",
          "rate",
          "method",
          "monthly",
          "terms",
          "asOf",
        ]) &&
          text_(d.name) &&
          ["房貸", "車貸", "信貸", "自訂"].includes(d.kind) &&
          cash_(d.original) &&
          d.original > 0 &&
          cash_(d.opening) &&
          d.opening <= d.original &&
          Number.isFinite(d.rate) &&
          d.rate >= 0 &&
          d.rate <= 100 &&
          ["本息平均", "本金平均", "自訂"].includes(d.method) &&
          cash_(d.monthly) &&
          d.monthly > 0 &&
          cash_(d.terms) &&
          d.terms > 0 &&
          d.terms <= 1200 &&
          dateOnly_(d.asOf),
      );
    case "savePayment":
      return require_(
        fields_(d, ["loan", "date", "principal", "interest", "early"]) &&
          id_(d.loan) &&
          dateOnly_(d.date) &&
          cash_(d.principal) &&
          cash_(d.interest) &&
          d.principal + d.interest > 0 &&
          typeof d.early === "boolean" &&
          (!d.early || d.principal > 0),
      );
    default:
      require_(false);
  }
}
// Apply the same month-end rule to manual overrides and direct API writes.
// Do not rewrite old bills when a card schedule changes.
function closingDate_(month, close) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return month + "-" + String(Math.min(close, last)).padStart(2, "0");
}
function checkPortfolio_(ss, q, items, old) {
  const d = q.rule.data,
    others = items.filter((r) => r !== old);
  const load = (a) => records_(ss, a).items;
  if (d.name) require_(!others.some((r) => r.name === d.name), "conflict");
  switch (q.action) {
    case "saveAccount": {
      require_(
        (!old || old.name === d.name) &&
          accounts_(ss).some((r) => r.name === d.name),
      );
      for (const c of load("saveCard")) {
        if (c.name === d.name) require_(d.kind === "信用卡", "conflict");
        if (c.debit === d.name) require_(d.kind === "銀行存款", "conflict");
      }
      break;
    }
    case "saveCard": {
      const accounts = accounts_(ss),
        prefs = load("saveAccount");
      const linked = (name, kind) =>
        accounts.some((a) => a.name === name) &&
        prefs.some((a) => a.name === name && a.kind === kind);
      require_(
        (!old || old.name === d.name) &&
          linked(d.name, "信用卡") &&
          (!d.debit || linked(d.debit, "銀行存款")),
      );
      break;
    }
    case "saveBill": {
      const card = load("saveCard").find((c) => c.id === d.card);
      require_(
        card &&
          (card.debit || d.status === "未設定") &&
          q.month === d.month &&
          d.dueDate > closingDate_(d.month, card.close),
      );
      require_(
        (!old || (old.card === d.card && old.month === d.month)) &&
          !others.some((b) => b.card === d.card && b.month === d.month),
        "conflict",
      );
      break;
    }
    case "saveLoan":
      require_(d.asOf <= Utilities.formatDate(new Date(), zone, "yyyy-MM-dd"));
      loanBalance_(
        d,
        load("savePayment").filter((r) => r.loan === q.rule.id),
      );
      break;
    case "savePayment": {
      const loan = load("saveLoan").find((l) => l.id === d.loan);
      require_(
        loan &&
          (!old || old.loan === d.loan) &&
          d.date <= Utilities.formatDate(new Date(), zone, "yyyy-MM-dd"),
      );
      loanBalance_(loan, [...others.filter((p) => p.loan === d.loan), d]);
      break;
    }
  }
}
function loanBalance_(loan, payments) {
  let balance = loan.opening;
  for (const p of payments) {
    require_(p.date >= loan.asOf, "conflict");
    balance -= p.principal;
  }
  require_(balance >= 0, "conflict");
  return balance;
}

// Schedule only by explicit owner configuration. Excluded from the API executable.
function captureMonthEnd() {
  return locked_(() => {
    const props = PropertiesService.getScriptProperties().getProperties();
    const email = Session.getEffectiveUser().getEmail();
    require_(
      email &&
        email === props.FINANCE_USER &&
        /^[a-f0-9]{64}$/.test(props.FINANCE_KEY_SHA256) &&
        props.FINANCE_SNAPSHOT_ENABLED === "yes",
      "unauthorized",
    );
    const day = Utilities.formatDate(new Date(), zone, "yyyy-MM-dd");
    if (new Date(Date.parse(day) + 86400000).getUTCDate() !== 1)
      return "非月底";
    return snapshot_(SpreadsheetApp.openById(props.FINANCE_SHEET_ID), day);
  });
}
function snapshot_(ss, day) {
  const month = day.slice(0, 7);
  if (assets_(ss, "", month).some((row) => row.month === month))
    return "已保存";
  const inputs = read_(
    ss.getSheetByName("月底資產來源"),
    monthEndColumns_(),
  ).filter((row) => row[0] === month);
  require_(inputs.length === 1 && cash_(inputs[0][1]), "missing");
  const [, investment, noCards, noLoans] = inputs[0];
  const accounts = accounts_(ss),
    load = (a) => records_(ss, a).items;
  const prefs = load("saveAccount"),
    cards = load("saveCard"),
    bills = load("saveBill"),
    loans = load("saveLoan"),
    payments = load("savePayment");
  require_(
    accounts.length &&
      accounts.length === prefs.length &&
      new Set(prefs.map((p) => p.name)).size === prefs.length,
    "missing",
  );
  require_(
    noCards === (cards.length === 0) && noLoans === (loans.length === 0),
    "missing",
  );
  require_(
    new Set(cards.map((c) => c.name)).size === cards.length &&
      new Set(loans.map((l) => l.name)).size === loans.length,
    "schema",
  );
  let funds = 0,
    liquid = 0,
    credit = 0,
    debt = 0;
  for (const a of accounts) {
    const pref = prefs.find((p) => p.name === a.name);
    require_(pref, "missing");
    if (pref.kind === "信用卡") {
      require_(
        cards.some((c) => c.name === a.name),
        "missing",
      );
      continue;
    }
    require_(cash_(a.balance), "schema");
    funds += a.balance;
    if (pref.liquid) liquid += a.balance;
  }
  for (const card of cards) {
    require_(
      prefs.some((p) => p.name === card.name && p.kind === "信用卡"),
      "schema",
    );
    const rows = bills.filter((b) => b.card === card.id && b.month === month);
    require_(rows.length === 1, "missing");
    const b = rows[0];
    credit += b.billed - b.paid + b.unbilled;
  }
  for (const loan of loans) {
    require_(loan.asOf <= day, "missing");
    debt += loanBalance_(
      loan,
      payments.filter((p) => p.loan === loan.id && p.date <= day),
    );
  }
  require_([funds, credit, debt, liquid].every(cash_), "schema");
  ss.getSheetByName("資產歷史").appendRow([
    month,
    funds,
    investment,
    credit,
    debt,
    liquid,
  ]);
  return "已新增";
}
