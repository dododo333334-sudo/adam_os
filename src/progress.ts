import { number, shift, volume, weightKg, type Row } from "./fitnessData";

export const display = (value: number | null, unit = "") =>
  value == null
    ? "—"
    : (
        value.toLocaleString("zh-TW", { maximumFractionDigits: 2 }) +
        " " +
        unit
      ).trim();
export const delta = (value: number, unit: string) =>
  (value >= 0.005 ? "+" : "") +
  display(Math.abs(value) < 0.005 ? 0 : value, unit);

export function totalKg(rows: Row[]) {
  let sum = 0;
  for (const row of rows) {
    const v = volume(row);
    if (v == null || v < 0) return null;
    sum += v;
  }
  return sum;
}

export const metrics = ["容量", "重量", "次數", "估算 1RM"] as const;
export type Metric = (typeof metrics)[number];
export function performance(sets: Row[], metric: Metric) {
  if (metric === "容量") return totalKg(sets);
  const values: number[] = [];
  for (const r of sets) {
    const reps = number(r.次數);
    if (!reps || reps < 1 || !Number.isInteger(reps)) continue;
    if (metric === "次數") {
      values.push(reps);
      continue;
    }
    const kg = weightKg(r);
    if (kg === null || kg <= 0) continue;
    if (metric === "重量") values.push(kg);
    else if (reps <= 10) values.push(reps === 1 ? kg : kg * (1 + reps / 30));
  }
  return values.length ? Math.max(...values) : null;
}

export type Point = { day: string; value: number | null };
export const bodyFields = [
  ["體重", "kg"],
  ["體脂率", "%"],
  ["腰圍", "cm"],
  ["脂肪量", "kg"],
  ["除脂體重", "kg"],
  ["骨骼肌量", "kg"],
  ["BMI", ""],
] as const;

export function measurements(rows: Row[], field: string, today: string) {
  const days = new Map<string, number>();
  const from = shift(today, -89);
  for (const r of rows) {
    const day = String(r.日期),
      v = number(r[field]);
    if (
      day >= from &&
      day <= today &&
      v != null &&
      v > 0 &&
      !(field === "體脂率 (%)" && v > 100)
    )
      days.set(day, v);
  }
  return [...days]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, value]) => ({ day, value }));
}
export function average(daily: Point[], end: string) {
  const from = shift(end, -6);
  const values = daily.filter(
    (p) => p.day >= from && p.day <= end && p.value !== null,
  );
  return {
    count: values.length,
    mean: values.length
      ? values.reduce((sum, p) => sum + Number(p.value), 0) / values.length
      : null,
  };
}
