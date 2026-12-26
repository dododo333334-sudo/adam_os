import { number, shift, type Row } from "./fitnessData";

export const topics = [
  "上次調整成效",
  "肌力變化",
  "各肌群訓練量",
  "停滯動作",
  "減脂保肌成效",
  "恢復狀況",
] as const;

export function note(value: Row[string] | undefined) {
  if (typeof value === "boolean") return value ? "是" : "否";
  return String(value ?? "").trim();
}

function validDay(day: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    shift(day, 0) === day
  );
}

// Keep separate reports for the same week, with the last entry first.
export function reports(rows: Row[] = [], today: string) {
  const fields = ["課表調整與原因", "是否需要減量週", ...topics];
  const from = shift(today, -89);
  return rows
    .filter((r) => {
      const day = String(r.週起始日);
      return (
        day >= from &&
        day <= today &&
        validDay(day) &&
        fields.some((field) => note(r[field]))
      );
    })
    .reverse()
    .sort((a, b) => String(b.週起始日).localeCompare(String(a.週起始日)));
}

export const indicators = [
  ["睡眠", "分鐘"],
  ["靜止心率", "bpm"],
  ["HRV", "ms"],
  ["深層睡眠", "分鐘"],
  ["REM 睡眠", "分鐘"],
  ["步數", "步"],
  ["活動熱量", "kcal"],
  ["運動", "分鐘"],
  ["血氧", "%"],
  ["VO₂ Max", "mL/kg/min"],
  ["呼吸速率", "次/分"],
] as const;
type Indicator = (typeof indicators)[number];

function readings(rows: Row[], [label, unit]: Indicator, today: string) {
  const key = label === "步數" ? label : label + " (" + unit + ")";
  const values = new Map<string, number>();
  const from = shift(today, -89);
  const zeroAllowed = [
    "活動熱量",
    "運動",
    "步數",
    "深層睡眠",
    "REM 睡眠",
  ].includes(label);
  for (const row of rows) {
    const day = String(row.日期),
      value = number(row[key]);
    if (
      day < from ||
      day > today ||
      !validDay(day) ||
      value === null ||
      value < 0 ||
      (!value && !zeroAllowed)
    )
      continue;
    if ((unit === "%" && value > 100) || (unit === "分鐘" && value > 1440))
      continue;
    values.set(day, value);
  }
  return [...values]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, value]) => ({ day, value }));
}

export function healthSeries(
  health: Row[] | undefined,
  steps: Row[] | undefined,
  today: string,
) {
  return indicators.map((indicator) => {
    const [name, unit] = indicator;
    const source = name === "步數" ? steps : health;
    const points = readings(source ?? [], indicator, today);
    return { name, unit, points, latest: points.at(-1) };
  });
}

export function baseline(
  points: { day: string; value: number }[],
  day: string,
) {
  const from = shift(day, -14);
  const prior = points.filter((p) => p.day >= from && p.day < day);
  return {
    count: prior.length,
    mean: prior.length
      ? prior.reduce((sum, p) => sum + p.value, 0) / prior.length
      : null,
  };
}
