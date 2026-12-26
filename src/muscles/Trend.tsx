import { useState } from "react";
import { volume, type Row } from "../fitnessData";
import { historyByDay } from "./catalog";
const kg = (x: number | null) =>
  x === null
    ? "—"
    : x.toLocaleString("zh-TW", { maximumFractionDigits: 2 }) + " kg";
export function Trend({ rows }: { rows: Row[] }) {
  const series = historyByDay(rows),
    [choice, pick] = useState("");
  if (!series.length) return <p>這個動作還沒有正式組紀錄。</p>;
  const index = series.findIndex((s) => s.day === choice);
  const pos = index < 0 ? series.length - 1 : index,
    current = series[pos];
  const best = Math.max(...series.map((s) => s.total ?? -1));
  const previous = series[pos - 1]?.total;
  const change =
    previous && current.total !== null
      ? (current.total / previous - 1) * 100
      : null;
  const x = (i: number) =>
    series.length === 1 ? 150 : 12 + (276 * i) / (series.length - 1);
  const y = (total: number) => 96 - (total * 82) / Math.max(1, best);
  return (
    <div className="trend">
      <div className="bar">
        <h3>單日容量</h3>
        <span>最高 {kg(best < 0 ? null : best)}</span>
      </div>
      <strong>{kg(current.total)}</strong>{" "}
      {change !== null && (
        <span>
          較前次 {change > 0 ? "+" : ""}
          {change.toFixed(1)}%
        </span>
      )}
      <svg
        viewBox="0 0 300 110"
        role="img"
        aria-label="依訓練日排序的容量趨勢，下方可切換日期"
      >
        {[14, 55, 96].map((v) => (
          <path key={v} d={"M12 " + v + "H288"} stroke="var(--line)" />
        ))}
        {series.map(({ day, total }, i) => {
          const prev = series[i - 1]?.total;
          return total === null ? null : (
            <g key={day} onClick={() => pick(day)}>
              {prev != null && (
                <line
                  x1={x(i - 1)}
                  y1={y(prev)}
                  x2={x(i)}
                  y2={y(total)}
                  stroke="var(--accent)"
                  strokeWidth="2"
                />
              )}
              <circle
                cx={x(i)}
                cy={y(total)}
                r={i === pos ? 5 : 3}
                stroke="var(--card)"
                fill={i === pos ? "var(--mainMuscle)" : "var(--accent)"}
              />
              <circle
                cx={x(i)}
                cy={y(total)}
                r="12"
                fill="transparent"
                cursor="pointer"
              />
            </g>
          );
        })}
      </svg>
      <div className="bar">
        <span>{series[0].day.slice(5)}</span>
        <span>共 {series.length} 天</span>
        <span>{series.at(-1)!.day.slice(5)}</span>
      </div>
      <label className="musclePicker">
        訓練日
        <select value={current.day} onChange={(e) => pick(e.target.value)}>
          {[...series].reverse().map((s) => (
            <option key={s.day} value={s.day}>
              {s.day}　{kg(s.total)}
            </option>
          ))}
        </select>
      </label>
      <ol>
        {current.sets.map((r) => (
          <li key={String(r.ID)} className="bar">
            <span>
              第 {r.第幾組} 組　
              {r.每邊 === "是" || r.每邊 === true ? "每邊 " : ""}
              {r.重量 ?? "—"} {r.單位} × {r.次數}
            </span>
            <b>{kg(volume(r))}</b>
          </li>
        ))}
      </ol>
      <p>
        排除熱身及空槓，單邊重量計兩側，磅換算為公斤。重量或單位不全時，不估算當日總量。
      </p>
    </div>
  );
}
