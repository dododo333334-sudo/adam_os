import { z } from "zod";
const row = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);
export type Row = z.infer<typeof row>;
const names = [
  "menu",
  "records",
  "steps",
  "body",
  "health",
  "reviews",
  "settings",
  "exercises",
] as const;
type Section = (typeof names)[number];
const response = z.object({
  version: z.literal(1),
  result: z.enum(["partial", "success"]),
  today: z.string(),
  from: z.string(),
  to: z.string(),
  timeZone: z.literal("Asia/Taipei"),
  fetchedAt: z.string().datetime(),
  data: z.record(z.string(), z.array(row)),
  unavailable: z.array(z.string()),
});
export type Snapshot = {
  since: string;
  data: Partial<Record<Section, Row[]>>;
  missing: string[];
  fetchedAt: string;
};
const url = import.meta.env.VITE_FITNESS_ENDPOINT || "";
export const configured =
  /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url);
export function taipei(d: Date) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(
    d,
  );
}
export function shift(day: string, n: number) {
  return new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10);
}
export function week(day: string) {
  const start = shift(day, -((new Date(day).getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => shift(start, i));
}
export async function loadFitness(
  key: string,
  today: string,
  signal: AbortSignal,
  before?: string,
): Promise<Snapshot> {
  if (!configured) throw new Error();
  const from = shift(before || today, before ? -365 : -89);
  const to = before ? shift(before, -1) : week(today)[6];
  const sections = before ? (["records"] as const) : names;
  const r = await fetch(url, {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal,
    headers: { "Content-Type": "text/plain;charset=UTF-8" },
    body: JSON.stringify({
      action: "fitness",
      key,
      from,
      to,
      sections,
    }),
  });
  if (!r.ok) throw new Error();
  const payload = await r.json();
  if (payload?.error === "unauthorized") throw new Error("auth");
  const parsed = response.parse(payload);
  if (parsed.today !== today || parsed.from !== from || parsed.to !== to)
    throw new Error();
  const missing = sections.filter(
    (n) => parsed.unavailable.includes(n) || !Array.isArray(parsed.data[n]),
  );
  if (missing.length === sections.length) throw new Error();
  const data: Snapshot["data"] = {};
  for (const n of sections) if (!missing.includes(n)) data[n] = parsed.data[n];
  return { since: from, data, missing, fetchedAt: parsed.fetchedAt };
}
export function number(v: Row[string] | undefined) {
  if (typeof v !== "number" && (typeof v !== "string" || !v.trim()))
    return null;
  return Number.isFinite(Number(v)) ? Number(v) : null;
}
export function workSets(records: Row[] | undefined, today: string) {
  const seen = new Set();
  return records?.filter((r) => {
    if (
      !r.ID ||
      seen.has(r.ID) ||
      String(r.日期) > today ||
      !r.日期 ||
      !r.動作 ||
      !(Number(r.次數) > 0)
    )
      return false;
    seen.add(r.ID);
    return (
      ![true, "是", 1].includes(r.熱身組 as string | number | boolean) &&
      !r.空槓
    );
  });
}
export function weightKg(r: Row) {
  const w = number(r.重量);
  if (w === null || w < 0 || !["kg", "lb"].includes(String(r.單位)))
    return null;
  return (
    w *
    (r.每邊 === "是" || r.每邊 === true ? 2 : 1) *
    (r.單位 === "lb" ? 0.45359237 : 1)
  );
}

export function volume(r: Row) {
  const weight = weightKg(r),
    reps = number(r.次數);
  return weight == null || reps == null ? null : weight * reps;
}
