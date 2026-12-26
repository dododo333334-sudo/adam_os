import { useState } from "react";
import { number, shift, type Row } from "./fitnessData";
import { ProgressChart } from "./ProgressChart";
import { average, bodyFields, delta, display, measurements } from "./progress";

export function BodyProgress({
  rows,
  today,
  settings,
  message,
}: {
  rows: Row[];
  today: string;
  settings?: Row[];
  message: string;
}) {
  const [field, change] = useState("體重"),
    [choice, pick] = useState("");
  const [name, unit] = bodyFields.find(([key]) => key === field)!;
  const daily = measurements(
    rows,
    unit ? name + " (" + unit + ")" : name,
    today,
  );
  const current = average(daily, today),
    prior = average(daily, shift(today, -7));
  const diff =
    current.mean != null && prior.mean != null
      ? current.mean - prior.mean
      : null;
  const goal = number(settings?.find((r) => r.項目 === "目標" + field)?.設定值);
  const selected = daily.findIndex((p) => p.day === choice);
  const index = selected === -1 ? daily.length - 1 : selected;
  const reading = daily[index];
  const [rolling, toggle] = useState(false);
  const points = rolling
    ? daily.map(({ day }) => ({ day, value: average(daily, day).mean }))
    : daily;

  return (
    <section className="panel bodyProgress">
      <div className="bar">
        <h2>減脂成效</h2>
        <select
          aria-label="身體指標"
          value={field}
          onChange={(e) => {
            change(e.target.value);
            pick("");
          }}
        >
          {bodyFields.map(([key]) => (
            <option key={key}>{key}</option>
          ))}
        </select>
      </div>
      {!reading ? (
        <p>{!rows.length ? message : "近 90 天沒有" + name + "紀錄。"}</p>
      ) : (
        <>
          <div className="statLine" aria-live="polite">
            <div>
              近 7 天平均<strong>{display(current.mean, unit)}</strong>
              {current.count} 天量測
            </div>
            <div>
              前 7 天平均<strong>{display(prior.mean, unit)}</strong>
              {prior.count} 天量測
            </div>
            <div>
              平均變化
              <strong>
                {diff === null ? "—" : delta(diff, unit === "%" ? "" : unit)}
                {diff !== null && unit === "%" && (
                  <span className="diffUnit"> 個百分點</span>
                )}
              </strong>
            </div>
          </div>
          {diff == null && <p>兩段期間都要有量測紀錄才能比較。</p>}
          {goal != null && goal > 0 && (
            <p>
              目標{field} {display(goal, unit)}　最新量測{" "}
              {display(daily.at(-1)!.value, unit)}
            </p>
          )}
          <div className="trend">
            <div className="bar">
              <h3>{field}趨勢</h3>
              <div className="plotMode" role="group" aria-label="趨勢顯示方式">
                <button aria-pressed={!rolling} onClick={() => toggle(false)}>
                  單日
                </button>
                <button aria-pressed={rolling} onClick={() => toggle(true)}>
                  7 天平均
                </button>
              </div>
            </div>
            <strong>{display(points[index].value, unit)}</strong>
            <ProgressChart
              points={points}
              index={index}
              select={pick}
              unit={unit}
              label={field}
              calendar
            />
            <p>
              {rolling
                ? "每個點依該日及前 6 天的量測計算，選取日期有 " +
                  average(daily, reading.day).count +
                  " 天資料。"
                : "顯示近 90 天量測值。"}
              未量測的日期不計入平均。
            </p>
          </div>
        </>
      )}
    </section>
  );
}
