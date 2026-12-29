import type { Dashboard, Entry, Fixed, Cap } from "./client";
export const colors = [
  "#199a89",
  "#6184e4",
  "#f2a454",
  "#ae83d8",
  "#e77d8d",
  "#5aa7c2",
  "#96ac60",
];
export const sum = (a: Entry[]) => a.reduce((s, t) => s + t.amount, 0);
export const keyOf = (x: Pick<Fixed, "item" | "category">) =>
  JSON.stringify([x.category, x.item]);
export function monthAt(m: string, offset: number) {
  const [y, n] = m.split("-").map(Number);
  return new Date(Date.UTC(y, n - 1 + offset, 1)).toISOString().slice(0, 7);
}
export function lengthOf(m: string) {
  const [y, n] = m.split("-").map(Number);
  return new Date(Date.UTC(y, n, 0)).getUTCDate();
}
export function group(rows: Entry[], by: (e: Entry) => string) {
  const map = new Map<string, Entry[]>();
  for (const r of rows) {
    const k = by(r);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(r);
  }
  return [...map]
    .map(([name, list]) => ({ name, list, amount: sum(list) }))
    .sort((a, b) => b.amount - a.amount);
}
// Match width and surrounding-space variants only when a single configured
// category owns the spelling. Keep the original name for edits and writes.
export const categoryKey = (name: string) => name.normalize("NFKC").trim();
function budgetRows(limits: Cap[], rows: Entry[]) {
  const names = new Map<string, string | null>();
  for (const cap of limits) {
    if (!cap.category) continue;
    const key = categoryKey(cap.category);
    names.set(key, names.has(key) ? null : cap.category);
  }
  return rows.map((r) => {
    const key = categoryKey(r.category);
    const category = names.has(key) ? names.get(key) : key;
    return category && category !== r.category ? { ...r, category } : r;
  });
}
export function budget(
  cap: Cap | undefined,
  rows: Entry[],
  category = "",
  elapsed = 0,
  days = 0,
) {
  const subset = rows.filter((r) => !category || r.category === category);
  const pending = subset.filter((r) => r.impact === null);
  const confirmed = subset.filter((r) => r.impact !== null);
  // An unresolved entry must not erase the other confirmed amounts or
  // imply that an entirely unknown category has used zero.
  const used =
    !rows.length || (pending.length && !confirmed.length)
      ? null
      : confirmed.reduce((s, r) => s + r.impact!, 0);
  const delta = category
    ? 0
    : rows.reduce((total, r) => total + (r.budgetDelta ?? 0), 0);
  const amount = cap?.amount == null ? null : cap.amount + delta;
  const left =
    pending.length || used === null || amount === null ? null : amount - used;
  return {
    used,
    pending,
    delta,
    amount,
    left,
    rate: used !== null && amount !== null && amount > 0 ? used / amount : null,
    perDay:
      left !== null && elapsed > 0
        ? Math.floor(Math.max(0, left) / (days - elapsed + 1))
        : null,
    forecast:
      !pending.length && used !== null && elapsed
        ? Math.round((used * days) / elapsed)
        : null,
  };
}
export function metrics(
  d: Dashboard,
  today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(
    new Date(),
  ),
) {
  const days = lengthOf(d.month),
    now = today.slice(0, 7),
    elapsed =
      d.month === now ? Number(today.slice(-2)) : d.month < now ? days : 0;
  function period(offset: number, until = 31) {
    const month = monthAt(d.month, -offset);
    const rows = (d.transactions || []).filter(
      (t) => t.day.startsWith(month) && Number(t.day.slice(-2)) <= until,
    );
    const expenses = rows.filter((r) => r.kind === "支出");
    const income = sum(rows.filter((r) => r.kind === "收入")),
      spent = sum(expenses);
    return {
      month,
      rows,
      expenses,
      income,
      spent,
      net: income - spent,
      rate: income ? (income - spent) / income : null,
    };
  }
  const current = period(0, d.month === now ? elapsed : 31),
    history = d.months.map((_, i) => (i === 0 ? current : period(i)));
  const compare = [1, 12, ...Array.from({ length: 6 }, (_, i) => i + 1)].map(
    (i) => period(i, elapsed),
  );
  const avg = compare.slice(2);
  const lastSix = history.slice(1, 7);
  const comparisons = [
    compare[0].rows.length ? compare[0].spent : null,
    compare[1].rows.length ? compare[1].spent : null,
    lastSix.every((v) => v.rows.length)
      ? Math.round(lastSix.reduce((s, x) => s + x.spent, 0) / 6)
      : null,
    avg.every((v) => v.rows.length)
      ? Math.round(avg.reduce((s, x) => s + x.spent, 0) / 6)
      : null,
  ];
  const alerts: string[] = [],
    suggestions: Fixed[] = [];
  const seen = new Set<string>();
  for (const t of current.expenses) {
    const id = JSON.stringify([t.day, t.account, keyOf(t), t.amount]);
    if (seen.has(id)) alerts.push(t.day + " " + t.item + " 疑似重複扣款");
    seen.add(id);
  }
  if (current.rows.some((x) => x.impact === null))
    alerts.push("部分交易的預算影響待確認");
  const prior = history.slice(1, 7).flatMap((p) => p.expenses);
  const confirmed = new Map(d.fixed?.map((x) => [keyOf(x), x]));
  for (const { name, list } of group([...current.expenses, ...prior], keyOf)) {
    const first = list[0];
    const months = new Set(list.map((t) => t.day.slice(0, 7)));
    const prev = list.find((t) => !t.day.startsWith(d.month));
    const baseline = confirmed.get(name)?.amount ?? prev?.amount;
    if (
      first.day.startsWith(d.month) &&
      baseline &&
      first.amount > baseline * 1.2
    )
      alerts.push(first.item + " 較基準漲逾 20%");
    if (
      d.fixed !== null &&
      first.amount > 0 &&
      !confirmed.has(name) &&
      months.size >= 3 &&
      list.length === months.size &&
      [...months].some(
        (m) => months.has(monthAt(m, -1)) && months.has(monthAt(m, -2)),
      ) &&
      Math.max(...list.map((t) => +t.day.slice(-2))) -
        Math.min(...list.map((t) => +t.day.slice(-2))) <=
        7
    )
      suggestions.push({
        category: first.category,
        item: first.item,
        amount: first.amount,
      });
  }
  for (const { name, amount } of group(current.expenses, (t) => t.category)) {
    const past = avg.map((p) =>
      sum(p.expenses.filter((t) => t.category === name)),
    );
    const mean = past.reduce((a, b) => a + b, 0) / 6;
    if (comparisons[3] !== null && mean > 0 && amount > mean * 1.5)
      alerts.push(name + " 支出較半年同期平均高逾 50%");
  }
  const config = d.months[0];
  const total = budget(
    config.limits.find((r) => !r.category),
    current.rows,
    "",
    elapsed,
    days,
  );
  const rows = budgetRows(config.limits, current.rows);
  const names = new Set(config.limits.map((c) => c.category).filter(Boolean));
  for (const r of rows)
    if (r.kind === "支出" || r.impact === null || r.impact)
      names.add(r.category);
  const categories = [...names].map((name) => {
    const cap = config.limits.find((c) => c.category === name);
    const t = budget(cap, rows, name);
    const items = current.rows.filter(
      (r, i) =>
        rows[i].category === name &&
        (r.kind === "支出" || r.impact === null || r.impact),
    );
    const spent = sum(items.filter((r) => r.kind === "支出"));
    if ((t.left ?? 0) < 0) alerts.push(name + " 預算超支");
    return { name, cap, t, items, spent };
  });
  if (total.left !== null && total.left < 0) alerts.push("本月總預算超支");
  return {
    current,
    history,
    elapsed,
    days,
    comparisons,
    alerts: [...new Set(alerts)],
    suggestions,
    total,
    categories,
    config,
    now,
  };
}
export type Stats = ReturnType<typeof metrics>;
