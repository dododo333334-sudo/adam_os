import type { Entry } from "./client";
import { z } from "zod";
import { lengthOf, monthAt } from "./metrics";

const cash = z.int().nonnegative().max(1e12),
  name = z.string().trim().min(1).max(100),
  day = z.int().min(1).max(31),
  month = z.string().regex(/^\d{4}-(0[1-9]|1[012])$/);
export const kinds = ["銀行存款", "現金", "電子支付", "信用卡"] as const;
export const loanKinds = ["房貸", "車貸", "信貸", "自訂"] as const;
export const methods = ["本息平均", "本金平均", "自訂"] as const;
export const statuses = ["未設定", "待扣款", "已扣款", "扣款失敗"] as const;
const meta = { id: name, revision: z.int().positive() };
export const commands = {
  saveAccount: z.strictObject({
    name,
    kind: z.enum(kinds),
    rank: z.int().min(0).max(9999),
    hidden: z.boolean(),
    liquid: z.boolean(),
  }),
  saveCard: z.strictObject({
    name,
    close: day,
    due: day,
    limit: cash.positive(),
    debit: z.string(),
  }),
  saveBill: z.strictObject({
    card: name,
    month,
    billed: cash,
    unbilled: cash,
    paid: cash,
    status: z.enum(statuses),
    dueDate: z.iso.date(),
  }),
  saveLoan: z.strictObject({
    name,
    kind: z.enum(loanKinds),
    original: cash.positive(),
    opening: cash,
    rate: z.number().min(0).max(100),
    method: z.enum(methods),
    monthly: cash.positive(),
    terms: z.int().min(1).max(1200),
    asOf: z.iso.date(),
  }),
  savePayment: z.strictObject({
    loan: name,
    date: z.iso.date(),
    principal: cash,
    interest: cash,
    early: z.boolean(),
  }),
};
export const portfolio = z.strictObject({
  saveAccount: commands.saveAccount.extend(meta).array().nullable(),
  saveCard: commands.saveCard.extend(meta).array().nullable(),
  saveBill: commands.saveBill.extend(meta).array().nullable(),
  saveLoan: commands.saveLoan.extend(meta).array().nullable(),
  savePayment: commands.savePayment.extend(meta).array().nullable(),
  history: z
    .strictObject({
      month,
      assets: z.int().nonnegative().nullable(),
      debt: z.int().nonnegative().nullable(),
      net: z.int().nullable(),
      available: cash.nullable(),
    })
    .array()
    .nullable(),
});
export type Portfolio = z.infer<typeof portfolio>;
export type Action = keyof typeof commands;
export type Row<A extends Action> = NonNullable<Portfolio[A]>[number];
export type Update = {
  action: Action;
  rule: {
    id: string;
    request: string;
    expected: number;
    data: z.infer<(typeof commands)[Action]>;
  };
};
export function localDay() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(
    new Date(),
  );
}
function inMonth(m: string, n: number) {
  return m + "-" + String(Math.min(n, lengthOf(m))).padStart(2, "0");
}
export function closingDate(card: Pick<Row<"saveCard">, "close">, m: string) {
  return inMonth(m, card.close);
}
export function dueDate(
  card: Pick<Row<"saveCard">, "close" | "due">,
  m: string,
) {
  const candidate = inMonth(m, card.due);
  // Both dates can collapse onto the same month end. Preserve the nominal
  // due day when clamping it again in the following month.
  return candidate > closingDate(card, m)
    ? candidate
    : inMonth(monthAt(m, 1), card.due);
}
export function dueInfo(
  b: Pick<Row<"saveBill">, "billed" | "paid" | "dueDate">,
  balance: number | undefined,
  today = localDay(),
) {
  const left = b.billed - b.paid,
    days = (Date.parse(b.dueDate) - Date.parse(today)) / 86400000;
  return {
    left,
    days,
    warning: left > 0 && balance !== undefined && balance < left,
    label: !left
      ? "已繳清"
      : days < 0
        ? "逾期 " + -days + " 天"
        : days === 0
          ? "今天到期"
          : "剩 " + days + " 天",
  };
}
export function amortization(l: Row<"saveLoan">, all: Row<"savePayment">[]) {
  const payments = all
    .filter((x) => x.loan === l.id)
    .sort((a, b) => a.date.localeCompare(b.date));
  let remaining = l.opening;
  const points = [{ label: l.asOf, value: remaining }];
  let paidTerms = 0;
  for (const p of payments) {
    remaining -= p.principal;
    if (!p.early) paidTerms++;
    points.push({ label: p.date, value: remaining });
  }
  const ratio = (l.original - remaining) / l.original;
  // Project only. Never create actual payments or reduce balances by a forecast.
  const interest = Math.round((remaining * l.rate) / 1200);
  const principalFor = (i: number) =>
    l.method === "本金平均" ? Math.ceil(l.opening / l.terms) : l.monthly - i;
  const principal = Math.min(remaining, Math.max(0, principalFor(interest)));
  let balance = remaining,
    count = 0;
  while (balance > 0 && count < 1200 && l.method !== "自訂") {
    const part = principalFor(Math.round((balance * l.rate) / 1200));
    if (part <= 0) break;
    balance -= part;
    count++;
  }
  const terms =
    remaining === 0
      ? 0
      : l.method === "自訂"
        ? Math.max(0, l.terms - paidTerms)
        : balance > 0
          ? null
          : count;
  const maturity = terms
    ? inMonth(
        monthAt(l.asOf.slice(0, 7), paidTerms + terms),
        Number(l.asOf.slice(-2)),
      )
    : null;
  return {
    payments,
    points,
    remaining,
    ratio,
    terms,
    maturity,
    principal,
    interest,
  };
}

type BillAmounts = Pick<
  Row<"saveBill">,
  "month" | "billed" | "unbilled" | "paid" | "dueDate"
>;

function paymentLabel(r: Entry) {
  return /信用卡繳款|繳信用卡費|信用卡還款|信用卡費繳款|繳卡費|卡費繳款|繳交卡費/.test(
    r.category + " " + r.item,
  );
}
function movement(r: Entry, card: Row<"saveCard">, entries: Entry[]) {
  const pair = r.editor;
  if (paymentLabel(r)) {
    if (pair?.to) return pair.to === r.account ? "payment" : "ignore";
    if (r.kind === "收入" || pair?.direction === "收入") return "payment";
    // Legacy transfers lose their direction in the read contract. Only infer
    // a card payment for a unique, labelled pair with its configured bank.
    if (!pair && card.debit && r.kind === "內部移轉") {
      const matches = entries.filter(
        (x) =>
          x.kind === "內部移轉" &&
          x.day === r.day &&
          x.amount === r.amount &&
          paymentLabel(x),
      );
      if (
        matches.length === 2 &&
        matches.some((x) => x !== r && x.account === card.debit && !x.editor)
      )
        return "payment";
    }
    return "review";
  }
  if (r.kind === "內部移轉" || /^(轉帳|轉入|轉出)$/.test(r.category))
    return "review";
  if (r.kind === "支出") return "charge";
  return /退費|退款|退刷|退貨|折讓|刷退|沖銷/.test(r.category + " " + r.item)
    ? "refund"
    : "review";
}

// The oldest month supplies the tail of the first complete statement cycle.
// A payment on closing day belongs to the preceding statement.
export function cardLedger(
  card: Row<"saveCard">,
  bills: Portfolio["saveBill"],
  entries: Entry[] | null,
  month: string,
  today = localDay(),
) {
  const manual = (bills ?? []).filter((x) => x.card === card.id);
  const end = month + "-" + lengthOf(month);
  const asOf = end < today ? end : today;
  const current = closingDate(card, month) > asOf ? monthAt(month, -1) : month;
  const latest = manual.find((b) => b.month === month)?.month ?? current;
  const rows = (entries ?? []).filter(
    (r) =>
      r.account === card.name && r.day <= asOf && month <= today.slice(0, 7),
  );
  const classified = rows.map((r) => ({
    row: r,
    type: movement(r, card, entries ?? []),
  }));
  const history: (BillAmounts & { status: string })[] = [...manual];
  let carry = 0;
  let forecast: BillAmounts | undefined;
  let broughtForward = 0;
  const amounts = (list: Entry[]) =>
    list.reduce((n, r) => n + (r.kind === "收入" ? -r.amount : r.amount), 0);
  const period = (m: string) => {
    const start = closingDate(card, monthAt(m, -1)),
      close = closingDate(card, m),
      next = closingDate(card, monthAt(m, 1));
    const charges: Entry[] = [],
      pending: Entry[] = [],
      payments: Entry[] = [],
      review: Entry[] = [];
    for (const { row, type } of classified) {
      if (row.day <= start || row.day > next) continue;
      if (type === "charge" || type === "refund")
        (row.day <= close ? charges : pending).push(row);
      if (type === "payment" && row.day > close) payments.push(row);
      if (type === "review") review.push(row);
    }
    return { start, close, charges, pending, payments, review };
  };
  for (let i = 11; i >= 0; i--) {
    const m = monthAt(month, -i);
    if (m > current || month > today.slice(0, 7)) break;
    const { charges, pending, payments } = period(m);
    const known = manual.find((b) => b.month === m);
    if (m === latest) broughtForward = carry;
    const total = carry + amounts(charges);
    const billed = Math.max(0, total);
    const received = payments.reduce((n, r) => n + r.amount, 0);
    const paid = Math.min(billed, received);
    // Payments above the known balance may settle debt outside the window.
    const net = total - paid;
    const unbilled = Math.max(0, amounts(pending) + Math.min(0, net));
    const estimate = {
      month: m,
      billed,
      paid,
      unbilled,
      dueDate: dueDate(card, m),
    };
    if (
      entries &&
      (charges.length || pending.length || carry !== 0 || payments.length)
    ) {
      if (m === latest) forecast = estimate;
      if (!known && (charges.length || carry > 0))
        history.push({ ...estimate, status: "帳本預估" });
    }
    // A manually reconciled statement replaces that cycle, never add it twice.
    carry = known ? known.billed - known.paid : net;
  }
  const saved = manual.find((b) => b.month === latest);
  const bill = saved ?? forecast;
  const selected = period(latest);
  return {
    bill,
    forecast,
    saved,
    latest,
    asOf,
    ...selected,
    broughtForward,
    netCharges: amounts(selected.charges),
    history: history.sort((a, b) => b.month.localeCompare(a.month)),
    available: bill
      ? Math.max(0, card.limit - bill.billed + bill.paid - bill.unbilled)
      : null,
  };
}

// A statement closed last month may still be due this month. Never sum
// different months for the same card, since each bill includes carry-over.
export function cardReminders(
  p: Portfolio | undefined,
  accounts: { name: string; balance: number }[] | null,
  today = localDay(),
  entries?: Entry[] | null,
) {
  const result: string[] = [];
  for (const card of p?.saveCard ?? []) {
    const ledger =
      entries && p
        ? cardLedger(card, p.saveBill, entries, today.slice(0, 7), today)
        : null;
    const latest =
      ledger?.bill ??
      p?.saveBill
        ?.filter((b) => b.card === card.id && b.month <= today.slice(0, 7))
        .sort((a, b) => b.month.localeCompare(a.month))[0];
    if (!latest) continue;
    const balance = card.debit
      ? accounts?.find((x) => x.name === card.debit)?.balance
      : undefined;
    const due = dueInfo(latest, balance, today);
    if (!due.left) continue;
    const issue =
      "status" in latest && latest.status === "扣款失敗"
        ? "扣款失敗"
        : due.warning
          ? "扣款帳戶餘額不足"
          : card.debit && balance === undefined
            ? "扣款帳戶未連線"
            : "";
    if (issue || due.days <= 7)
      result.push(
        [
          card.name,
          latest.month + (latest === ledger?.forecast ? " 預估帳單" : " 帳單"),
          due.label,
          issue,
        ]
          .filter(Boolean)
          .join(" · "),
      );
  }
  return result;
}
