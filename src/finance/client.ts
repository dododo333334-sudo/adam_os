import { monthAt } from "./metrics";
import { inbox } from "./review";
import { portfolio, type Update } from "./portfolio";
import { z } from "zod";
import {
  authorization,
  expiredMessage,
  editorDeployment,
  journalMode,
} from "./oauth";
export { journalMode };
const ledgerDeployment =
  editorDeployment || import.meta.env.VITE_FINANCE_LIVE_DEPLOYMENT_ID;
export const liveLedger = Boolean(ledgerDeployment);
const deployment =
  ledgerDeployment || import.meta.env.VITE_FINANCE_DEPLOYMENT_ID;
export const endpoint =
  "https://script.googleapis.com/v1/scripts/" + deployment + ":run";
export const sandbox =
  !liveLedger &&
  import.meta.env.MODE === "finance-mock" &&
  deployment === "financeMock" &&
  (typeof window === "undefined" ||
    window.location.origin === "http://localhost:3002");
export const editable = journalMode || sandbox;
export const configured =
  sandbox ||
  (typeof deployment === "string" &&
    /^[A-Za-z0-9_-]{20,256}$/.test(deployment));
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
  expired: expiredMessage,
  cancelled: "已取消 Google 授權。",
  google: "無法開啟 Google 授權，請確認網路及彈出式視窗設定。",
  scope: journalMode
    ? "請確認已授予試算表編輯與電子郵件權限。"
    : "Google 授權範圍不符，請確認僅授予試算表唯讀與電子郵件權限。",
  permission: "沒有查詢權限，請核對 Google 帳號與財務服務設定。",
  deployment: "財務服務版本不符，請確認部署版本。",
  timezone: "試算表時區不相容，請核對服務版本。",
  invalid: "內容不符規則，請核對欄位。",
  settings: "無法驗證財務設定表，已停止寫入。",
  protected: "這筆資料包含受保護的欄位或無法配對，請先核對。",
  uncertain: "無法確認寫入結果。請重新連線並核對帳本，勿重複送出。",
  duplicate: "可能已記帳，請先核對。",
  busy: "其他操作進行中，請稍後重試。",
  unauthorized: "帳號驗證失敗，請使用本人 Google 帳號。",
  schema: "欄位或格式不合，請核對試算表。",
  missing: "缺少必要分頁，請核對試算表。",
  marker: "無法辨識出勤標記，請核對格式。",
  conflict: "資料已變更，請核對最新內容。",
  timeout: "連線逾時，請重新連線。",
  network: "瀏覽器未收到 Google 回應，請檢查連線。（N1）",
  response: "Google 回應格式異常，請重新連線。（N2）",
  service: "Google 服務暫時無法使用，請稍後再試。（G1）",
  quota: "Google 請求次數已達上限，請稍後再試。（G2）",
  request: "Google 拒絕請求，請核對部署設定。（G3）",
  execution: "Google 無法執行指令碼，請核對部署版本。（G4）",
  scriptRuntime: "指令碼執行時發生錯誤。（G8）",
  account: "請核對 Google 帳號與 FINANCE_USER。（P1）",
  backend: "財務服務回報錯誤，請核對指令碼設定。（S0）",
  entry: "找不到 financeRead，請核對部署版本。（G5）",
  scriptAuth: "指令碼需要授權，請核對部署的權限範圍。（G6）",
  scriptSyntax: "指令碼無法啟動，請核對程式版本。（G7）",
  unavailable: "無法取得資料，請重新連線。（N0）",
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
  candidate?: string,
) {
  if (!configured) throw Error("unavailable");
  if (
    journalMode &&
    ![
      "dashboard",
      "saveBudget",
      "saveGoal",
      "confirmFixed",
      "saveAccount",
      "saveCard",
      "saveBill",
      "saveLoan",
      "savePayment",
      "saveEntry",
      "deleteEntry",
      "restoreEntry",
      "saveDay",
    ].includes(body.action)
  )
    throw Error("permission");
  if (!journalMode && liveLedger && body.action !== "dashboard")
    throw Error("permission");
  if (!editable && !["month", "dashboard"].includes(body.action))
    throw Error("permission");
  const raw = await execute(JSON.stringify(body), signal, candidate);
  if (Object.hasOwn(raw, "error")) {
    const code = raw.error;
    if (
      typeof code !== "string" ||
      !Object.hasOwn(errors, code) ||
      code === "unavailable"
    )
      throw Error("backend");
    throw Error(code);
  }
  const result = reply.safeParse(raw.data);
  if (!result.success) throw Error("schema");
  return result.data;
}
// The pinned editor checks the owner, then rejects {} before locking
// or any Sheets call. Never treat this as an unlocked session.
export async function checkEditor(signal: AbortSignal) {
  if (!configured || !journalMode) throw Error("deployment");
  const raw = await execute("{}", signal);
  if (raw.error === "unauthorized") throw Error("account");
  if (raw.error === "unavailable") throw Error("backend");
  if (raw.error !== "invalid" || Object.hasOwn(raw, "data"))
    throw Error("deployment");
}
async function execute(
  payload: string,
  signal: AbortSignal,
  candidate?: string,
) {
  const auth = candidate ?? authorization();
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel);
  const timeout = setTimeout(cancel, journalMode ? 30000 : 12000);
  let received = false;
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json", Authorization: auth },
      body: JSON.stringify({
        function: "financeRead",
        parameters: [payload],
        devMode: false,
      }),
      signal: controller.signal,
    });
    received = true;
    if (res.status === 401) throw Error("expired");
    if (res.status === 403) throw Error("permission");
    if (res.status === 404) throw Error("deployment");
    if (res.status === 429) throw Error("quota");
    if (res.status >= 500) throw Error("service");
    if (!res.ok) throw Error("request");
    const operation = await res.json();
    if (operation?.error) {
      // Use only fixed categories. Never surface or persist Google exception text.
      const detail = operation.error.details?.[0];
      const reason = [operation.error.message, detail?.errorMessage]
        .filter((s) => typeof s === "string")
        .join(" ");
      if (
        /script function not found|function (?:financeRead )?not found|找不到指令碼函式/i.test(
          reason,
        )
      )
        throw Error("entry");
      if (
        /authorization is required|requires authorization|insufficient authentication scopes|required permissions|需要授權|必須授權/i.test(
          reason,
        )
      )
        throw Error("scriptAuth");
      if (
        detail?.errorType === "SyntaxError" ||
        /SyntaxError:|語法錯誤/.test(reason)
      )
        throw Error("scriptSyntax");
      if (
        ["ReferenceError", "TypeError", "RangeError"].includes(
          detail?.errorType,
        )
      )
        throw Error("scriptRuntime");
      const code = operation.error.code;
      if (code === 7) throw Error("permission");
      if (code === 16) throw Error("expired");
      if (code === 8) throw Error("quota");
      if (code === 14) throw Error("service");
      throw Error("execution");
    }
    if (
      operation.done !== true ||
      typeof operation.response?.result !== "string"
    )
      throw Error("deployment");
    const raw = JSON.parse(operation.response.result);
    if (
      raw?.source !==
      (journalMode
        ? "adam-journal-v2"
        : liveLedger
          ? "adam-ledger-readonly-v2"
          : "adam-sheets-v2")
    )
      throw Error("deployment");
    if (!candidate && authorization() !== auth) throw Error("expired");
    return raw as { error?: unknown; data?: unknown };
  } catch (e) {
    if (controller.signal.aborted) throw Error("timeout");
    if (!received) throw Error("network");
    if (e instanceof Error && Object.hasOwn(errors, e.message))
      throw Error(e.message);
    throw Error("response");
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", cancel);
  }
}
export function loadMonth(value: string, signal: AbortSignal) {
  return post(
    { action: "month", month: month.parse(value) },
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
  signal: AbortSignal,
) {
  const parsed = rule.safeParse(input);
  if (!parsed.success || !month.safeParse(value).success) throw Error("schema");
  return post(
    { action: "saveBudget", month: value, rule: parsed.data },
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
const rev = z.strictObject({ id: str, expected: str });
const dashboard = z.strictObject({
  version: z.literal(2),
  timeZone: z.literal("Asia/Taipei"),
  month,
  issues: z.array(str),
  journal: z
    .strictObject({
      deleted: z.array(
        rev.extend({ day: z.iso.date(), item: str, amount: cash }),
      ),
      days: z.array(rev.extend({ day: z.iso.date(), worked: z.boolean() })),
    })
    .optional(),
  portfolio: portfolio.optional(),
  inbox: inbox.nullish().catch(null),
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
    .length(journalMode ? 23 : 12),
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
        id: z.string().min(1).optional(),
        editor: rev
          .extend({
            from: str,
            to: str,
            note: str,
            direction: z.enum(["收入", "支出"]),
          })
          .optional(),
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
export type JournalChange = {
  action: "saveEntry" | "deleteEntry" | "restoreEntry" | "saveDay";
  rule: {
    request: string;
    id: string;
    expected: string;
    confirmed: boolean;
    data:
      | null
      | { day: string; worked: boolean }
      | {
          day: string;
          kind: string;
          account: string;
          to: string;
          category: string;
          item: string;
          amount: number;
          note: string;
        };
  };
};
export type Mutation =
  | JournalChange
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
export async function fetchDashboard(
  value: string,
  signal: AbortSignal,
  candidate?: string,
) {
  const result = await post(
    { action: "dashboard", month: month.parse(value) },
    dashboard.refine(
      (d) =>
        (!journalMode || !!d.journal) &&
        d.month === value &&
        d.months[0].month === value &&
        (!journalMode ||
          d.months.every((m, i) => m.month === monthAt(value, -i))),
    ),
    signal,
    candidate,
  );
  // Older journal v2 deployments return null for ordinary non-empty
  // notes. Only resolve those when the original note is available.
  if (journalMode) {
    for (const row of result.transactions ?? []) {
      if (
        row.impact !== null ||
        row.budgetDelta !== undefined ||
        row.kind === "內部移轉"
      )
        continue;
      const note = row.editor?.note.normalize("NFKC").replace(/\s+/g, "");
      if (note && !note.includes("預算")) {
        row.impact = row.kind === "支出" ? row.amount : 0;
      }
    }
  }
  return result;
}
export function commit(value: string, m: Mutation, signal: AbortSignal) {
  if (typeof m.rule.expected === "string")
    return post(
      { ...m, month: value },
      z.strictObject({
        version: z.literal(3),
        month: z.literal(value),
        id: z.literal(m.rule.id),
      }),
      signal,
    );
  if (m.action === "saveBudget") return saveBudget(value, m.rule, signal);
  return post(
    { ...m, month: value },
    z.strictObject({
      version: z.literal(2),
      month: z.literal(value),
      id: z.literal(m.rule.id),
      revision: z.literal(m.rule.expected + 1),
    }),
    signal,
  );
}
