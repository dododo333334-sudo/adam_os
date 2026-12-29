import { z } from "zod";
import type { Dashboard, Entry } from "./client";
import { sum, type Stats, group } from "./metrics";
const text = z.string().trim().max(100),
  label = text.min(1),
  cash = z.int().min(0).max(1e12);
const line = z.strictObject({
  name: label,
  category: text,
  item: text,
  qty: z.int().min(1).max(100000),
  price: cash,
});
export const receipt = z.strictObject({
  id: label,
  transactionId: label.nullable(),
  day: z.iso.date(),
  vendor: label,
  account: label,
  amount: cash,
  discount: cash,
  lines: line.array().max(100),
  confirmed: z.boolean(),
});
export type Receipt = z.infer<typeof receipt>;
export const inbox = z
  .strictObject({
    payments: receipt.array(),
    runs: z
      .strictObject({
        source: label,
        at: z.iso.datetime({ offset: true }),
        state: z.enum(["成功", "失敗", "中斷", "逾時"]),
      })
      .array(),
  })
  .refine(
    (x) => new Set(x.payments.map((p) => p.id)).size === x.payments.length,
  );
export function split(p: Receipt) {
  if (!p.lines.length || !receipt.safeParse(p).success) return null;
  const gross = p.lines.map((l) => l.price * l.qty);
  const total = gross.reduce((a, b) => a + b, 0);
  if (
    !total ||
    total !== p.amount + p.discount ||
    p.lines.some((l) => !l.item.trim() || !l.category.trim())
  )
    return null;
  // Allocate residual dollars by largest remainder, breaking ties by invoice order.
  const parts = gross.map((v, i) => {
    const share = BigInt(v) * BigInt(p.discount);
    return {
      i,
      discount: Number(share / BigInt(total)),
      rest: share % BigInt(total),
    };
  });
  const left = p.discount - parts.reduce((a, x) => a + x.discount, 0);
  [...parts]
    .sort((a, b) => Number(b.rest - a.rest))
    .slice(0, left)
    .forEach((x) => x.discount++);
  const groups = new Map<
    string,
    { category: string; item: string; amount: number }
  >();
  p.lines.forEach(({ category, item }, i) => {
    const k = JSON.stringify([category, item]);
    const g = groups.get(k) ?? { category, item, amount: 0 };
    g.amount += gross[i] - parts[i].discount;
    groups.set(k, g);
  });
  return [...groups.values()];
}
export function match(p: Receipt, all: Receipt[], rows: Entry[]) {
  if (!p.transactionId) return "待補登";
  const found = rows.filter((r) => r.id === p.transactionId);
  if (
    found.length !== 1 ||
    all.filter((v) => v.transactionId === p.transactionId).length !== 1
  )
    return "關聯待核對";
  const r = found[0];
  if (
    r.amount !== p.amount ||
    r.kind !== "支出" ||
    r.account !== p.account ||
    r.day !== p.day
  )
    return "帳目不符";
  return p.confirmed && split(p) ? "已核對" : "待確認";
}
export function categorized(rows: Entry[], payments: Receipt[]) {
  return rows.flatMap((r): Entry[] => {
    const p = r.id && payments.find((v) => v.transactionId === r.id);
    if (!p || match(p, payments, rows) !== "已核對") return [r];
    return split(p)!.map((g, i) => ({
      ...r,
      ...g,
      budgetDelta: i ? 0 : r.budgetDelta,
      impact: r.impact === r.amount ? g.amount : r.impact === 0 ? 0 : null,
    }));
  });
}
export function report(d: Dashboard, s: Stats, weekly: boolean) {
  const end = d.month + "-" + String(s.elapsed || 1).padStart(2, "0");
  const shift = (n: number) =>
    new Date(Date.parse(end) - n * 86400000).toISOString().slice(0, 10);
  const start = weekly ? shift(6) : d.month + "-01";
  const rows = (d.transactions ?? []).filter(
    (t) => t.day >= start && t.day <= end && s.elapsed > 0,
  );
  const before = weekly
    ? (d.transactions ?? []).filter((t) => t.day >= shift(13) && t.day < start)
    : s.history[1].rows.filter((t) => Number(t.day.slice(-2)) <= s.elapsed);
  const expenses = rows.filter((t) => t.kind === "支出");
  const spent = rows.length ? sum(expenses) : null;
  const change =
    spent !== null && before.length
      ? spent - sum(before.filter((t) => t.kind === "支出"))
      : null;
  const income = rows.length
    ? sum(rows.filter((t) => t.kind === "收入"))
    : null;
  const saving = income !== null && spent !== null ? income - spent : null;
  const fixed = d.fixed?.reduce((a, x) => a + x.amount, 0) ?? null;
  const assets = d.portfolio?.history?.find((x) => x.month === d.month);
  const goals = d.goals?.filter((g) => !g.archived);
  const progress = goals?.map((g) => {
    const saved = g.account
      ? d.accounts?.find((a) => a.name === g.account)?.balance
      : g.saved;
    return saved == null || g.target <= 0
      ? null
      : Math.min(1, (Math.max(0, saved) + g.paid) / g.target);
  });
  const goal =
    progress?.length && progress.every((n) => n !== null)
      ? progress.reduce((a, n) => a + n, 0) / progress.length
      : null;
  const c = s.current,
    limit = s.total.amount;
  const factor = (v: number | null) =>
    v === null ? null : Math.round(Math.min(1, Math.max(0, v)) * 25);
  const points = [
    factor(c.income > 0 ? c.net / c.income / 0.2 : null),
    factor(
      limit !== null &&
        limit > 0 &&
        !s.total.pending.length &&
        s.total.used !== null
        ? 2 - s.total.used / limit
        : null,
    ),
    factor(
      assets?.assets && assets.debt != null
        ? 1 - assets.debt / assets.assets
        : null,
    ),
    factor(goal),
  ];
  const score =
    points.every((n) => n !== null) && s.elapsed
      ? points.reduce((a, b) => a + b, 0)
      : null;
  const banks = d.portfolio?.saveAccount
    ?.filter((a) => a.kind === "銀行存款")
    .map((a) => d.accounts?.find((b) => b.name === a.name)?.balance);
  const deposit =
    banks?.length && banks.every((v) => v !== undefined)
      ? banks.reduce((a, b) => a + b, 0)
      : null;
  const groups = group(expenses, (t) => t.category);
  const prior = new Map(
    group(
      before.filter((t) => t.kind === "支出"),
      (t) => t.category,
    ).map((g) => [g.name, g.amount]),
  );
  const rise =
    change != null && change > 0
      ? groups
          .map((g) => ({ ...g, delta: g.amount - (prior.get(g.name) ?? 0) }))
          .sort((a, b) => b.delta - a.delta)[0]
      : undefined;
  return {
    rise,
    deposit,
    start,
    end,
    spent,
    income,
    saving,
    change,
    fixed,
    assets,
    goal,
    points,
    score,
    groups,
  };
}
