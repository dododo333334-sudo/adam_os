import { portfolio, type Update } from "./portfolio";
import { z } from "zod";
export const endpoint = import.meta.env.VITE_FINANCE_ENDPOINT;
// Identifies the isolated test harness only. Permission checks belong to the API.
export const sandbox =
  import.meta.env.MODE === "finance-mock" &&
  endpoint === "https://script.google.com/macros/s/financeMock/exec" &&
  (typeof window === "undefined" ||
    window.location.origin === "http://localhost:3002");
export const configured =
  typeof endpoint === "string" &&
  /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint) &&
  endpoint !== import.meta.env.VITE_FITNESS_ENDPOINT;
const month = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);
const limit = z.strictObject({
  category: z.string().max(40),
  amount: z.int(),
  revision: z.int().nonnegative(),
});
const snapshot = z
  .strictObject({ days: z.int().min(0).max(31), limits: z.array(limit) })
  .refine(
    (x) => new Set(x.limits.map((l) => l.category)).size === x.limits.length,
  );
export type Snapshot = z.infer<typeof snapshot>;
const errors = {
  invalid: "內容不符規則，請核對欄位。",
  busy: "其他操作進行中，請稍後重試。",
  unauthorized: "身分或金鑰驗證失敗，請重新連線。",
  schema: "欄位或格式不合，請核對試算表。",
  missing: "缺少必要分頁，請核對試算表。",
  marker: "無法辨識出勤標記，請核對格式。",
  conflict: "設定版本衝突，請重新讀取。",
  timeout: "連線逾時，請重新連線。",
  unavailable: "無法取得資料，請檢查連線後重試。",
};
export function message(error: unknown) {
  return error instanceof Error && Object.hasOwn(errors, error.message)
    ? errors[error.message as keyof typeof errors]
    : errors.unavailable;
}
async function post<T>(
  body: { action: string; [key: string]: unknown },
  reply: z.ZodType<T>,
  signal: AbortSignal,
) {
  if (!configured) throw Error("unavailable");
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel);
  const timeout = setTimeout(cancel, 12000);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok)
      throw Error(
        [401, 403].includes(res.status) ? "unauthorized" : "unavailable",
      );
    const raw = await res.json();
    if (typeof raw?.error === "string" && Object.hasOwn(errors, raw.error))
      throw Error(raw.error);
    const result = reply.safeParse(raw);
    if (!result.success) throw Error("schema");
    return result.data;
  } catch (e) {
    if (controller.signal.aborted) throw Error("timeout");
    throw Error(
      e instanceof Error && Object.hasOwn(errors, e.message)
        ? e.message
        : "unavailable",
    );
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", cancel);
  }
}
export function loadMonth(value: string, key: string, signal: AbortSignal) {
  return post(
    { action: "month", month: month.parse(value), key },
    z.strictObject({
      version: z.literal(1),
      timeZone: z.literal("Asia/Taipei"),
      month: z.literal(value),
      data: snapshot.nullable(),
    }),
    signal,
  );
}
const rule = z.strictObject({
  id: z.string().regex(/^[a-zA-Z][\w-]{15,79}$/),
  scope: z.enum(["總預算", "分類"]),
  category: z.string().max(40),
  base: z.int().nonnegative(),
  daily: z.int().nonnegative(),
  adjustment: z.int(),
  expected: z.int().nonnegative(),
});
export function saveBudget(
  value: string,
  input: z.infer<typeof rule>,
  key: string,
  signal: AbortSignal,
) {
  const parsed = rule.safeParse(input);
  if (!parsed.success || !month.safeParse(value).success) throw Error("schema");
  return post(
    { action: "saveBudget", month: value, rule: parsed.data, key },
    z.strictObject({
      version: z.literal(1),
      month: z.literal(value),
      id: z.literal(input.id),
      revision: z.literal(input.expected + 1),
    }),
    signal,
  );
}
const str = z.string(),
  num = z.int(),
  cash = num.nonnegative();
const goal = z.strictObject({
  name: str,
  target: num.positive(),
  date: str,
  account: str,
  saved: cash,
  paid: cash,
  archived: z.boolean(),
});
const fixed = z.strictObject({ item: str, category: str, amount: cash });
const meta = { id: str, revision: num.positive() };
const dashboard = z.strictObject({
  version: z.literal(2),
  timeZone: z.literal("Asia/Taipei"),
  month,
  issues: z.array(str),
  portfolio: portfolio.optional(),
  months: z
    .array(
      z.strictObject({
        month,
        days: num.min(0).max(31).nullable(),
        limits: z.array(
          limit.extend({
            base: cash,
            daily: cash,
            adjustment: num,
            amount: num.nullable(),
          }),
        ),
      }),
    )
    .length(12),
  goals: z.array(goal.extend(meta)).nullable(),
  fixed: z.array(fixed.extend(meta)).nullable(),
  accounts: z.array(z.strictObject({ name: str, balance: num })).nullable(),
  assets: z
    .array(
      z.strictObject({
        month,
        net: num.nullable(),
        available: cash.nullable(),
      }),
    )
    .nullable(),
  transactions: z
    .array(
      z.strictObject({
        day: z.iso.date(),
        kind: z.enum(["收入", "支出", "內部移轉"]),
        account: str,
        category: str,
        item: str,
        amount: cash,
        impact: num.nullable(),
        budgetDelta: num.optional(),
        time: num,
      }),
    )
    .nullable(),
});
export type Dashboard = z.infer<typeof dashboard>;
export type Entry = NonNullable<Dashboard["transactions"]>[number];
export type Goal = NonNullable<Dashboard["goals"]>[number];
export type Cap = Dashboard["months"][number]["limits"][number];
export type Fixed = z.infer<typeof fixed>;
export type Mutation =
  | Update
  | { action: "saveBudget"; rule: z.infer<typeof rule> }
  | {
      action: "saveGoal" | "confirmFixed";
      rule: {
        id: string;
        request: string;
        expected: number;
        data: z.infer<typeof goal> | Fixed;
      };
    };
export function fetchDashboard(
  value: string,
  key: string,
  signal: AbortSignal,
) {
  return post(
    { action: "dashboard", month: month.parse(value), key },
    dashboard.refine((d) => d.month === value && d.months[0].month === value),
    signal,
  );
}
export function commit(
  value: string,
  m: Mutation,
  key: string,
  signal: AbortSignal,
) {
  if (m.action === "saveBudget") return saveBudget(value, m.rule, key, signal);
  return post(
    { ...m, month: value, key },
    z.strictObject({
      version: z.literal(2),
      month: z.literal(value),
      id: z.literal(m.rule.id),
      revision: z.literal(m.rule.expected + 1),
    }),
    signal,
  );
}
