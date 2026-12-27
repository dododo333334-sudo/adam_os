import { z } from "zod";
const endpoint = import.meta.env.VITE_FINANCE_ENDPOINT;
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
async function post<T>(body: object, reply: z.ZodType<T>, signal: AbortSignal) {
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
// Integration harness only. No write credential in the read page.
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
