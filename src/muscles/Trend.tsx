import { useState } from "react";
import { volume, type Row } from "../fitnessData";
import { historyByDay } from "./catalog";
import { ProgressChart } from "../ProgressChart";
import { performance, metrics, display, type Metric } from "../progress";
const kg = (x: number | null) => display(x, "kg");
export function Trend({ rows }: { rows: Row[] }) {
  const [choice, pick] = useState(""),
    [metric, choose] = useState<Metric>("容量");
  const series = historyByDay(rows).map(({ day, sets }) => ({
    day,
    sets,
    value: performance(sets, metric),
  }));
  if (!series.length) return <p>這個動作還沒有正式組紀錄。</p>;
  const index = series.findIndex((s) => s.day === choice),
    pos = index < 0 ? series.length - 1 : index,
    current = series[pos];
  const previous = series[pos - 1]?.value;
  const best = Math.max(...series.map((s) => s.value ?? -1));
  const prior = series
    .slice(0, pos)
    .flatMap((s) => (s.value == null ? [] : [s.value]));
  const record =
    current.value != null &&
    prior.length > 0 &&
    current.value > Math.max(...prior);
  const change =
    previous && current.value != null
      ? (current.value / previous - 1) * 100
      : null;
  const unit = metric === "次數" ? "次" : "kg";
  return (
    <div className="trend">
      <h3>肌力進步</h3>
      <div className="rangeBar strength" role="group" aria-label="肌力指標">
        {metrics.map((m) => (
          <button key={m} aria-pressed={m === metric} onClick={() => choose(m)}>
            {m}
          </button>
        ))}
      </div>
      <div className="bar">
        <span>{metric === "容量" ? "單日容量" : "單組最高" + metric}</span>
        <span>期間最高 {display(best < 0 ? null : best, unit)}</span>
      </div>
      <div aria-live="polite">
        <strong>{display(current.value, unit)}</strong>
        {change != null && (
          <span>
            較前次 {change > 0 ? "+" : ""}
            {change.toFixed(1)}%
          </span>
        )}
        {record && <b className="newBest">當日創新高</b>}
      </div>
      <ProgressChart
        points={series}
        index={pos}
        select={pick}
        unit={unit}
        label={metric}
      />
      {metric === "估算 1RM" && (
        <p>
          估算單次最大重量。只計 1～10 次的負重組，1 次取原重，其餘用重量
          ×（1＋次數 ÷ 30）。僅供同動作追蹤。
        </p>
      )}
      {metric === "次數" && <p>取當天單組最多次數，不限重量。</p>}
      {current.value == null && <p>這天的紀錄不足以計算此指標。</p>}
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
        比較範圍為已載入的訓練日。排除熱身及空槓，每邊重量計兩側，磅換算成公斤。缺重量或單位時，當日容量留空。
      </p>
    </div>
  );
}
