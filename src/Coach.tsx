import { useState } from "react";
import { ChevronDown, HeartPulse, Moon, Activity } from "lucide-react";
import { type Row, shift } from "./fitnessData";
import { baseline, type healthSeries, note, topics } from "./coachData";
import { delta, display, totalKg } from "./progress";
import { ProgressChart } from "./ProgressChart";
import "./coach.css";

export function WeeklyReport({
  reviews,
  sets,
  today,
  message,
}: {
  reviews: Row[];
  sets?: Row[];
  today: string;
  message: string;
}) {
  const [selected, select] = useState(0);
  const index = reviews[selected] ? selected : 0;
  const row = reviews[index];
  if (!row)
    return (
      <section className="panel">
        <h2>教練週報</h2>
        <p>{message}</p>
      </section>
    );
  const start = String(row.週起始日);
  const last = shift(start, 6);
  const end = last > today ? today : last;
  const training = sets?.filter(
    (r) => String(r.日期) >= start && String(r.日期) <= end,
  );
  const days = new Set(training?.map((r) => r.日期)).size;
  const adjustment = note(row.課表調整與原因);
  const deload = note(row.是否需要減量週);
  return (
    <section className="panel coachReport">
      <div className="bar">
        <h2>教練週報</h2>
        <select
          aria-label="週報起始日"
          value={index}
          onChange={(e) => select(Number(e.target.value))}
        >
          {reviews.map((r, i) => (
            <option value={i} key={i}>
              {r.週起始日}
              {reviews.some(
                (other, j) => j !== i && other.週起始日 === r.週起始日,
              )
                ? " · " + (i + 1)
                : ""}
            </option>
          ))}
        </select>
      </div>
      <div key={index}>
        {training && (
          <p className="weekFacts">
            {start === end
              ? start.slice(5)
              : start.slice(5) + " 至 " + end.slice(5)}
            　訓練 {days} 天 · {training.length} 組
            {training.length > 0 && " · " + display(totalKg(training), "kg")}
          </p>
        )}
        <div className="coachLead" aria-live="polite">
          <h3>課表調整與原因</h3>
          <p>{adjustment || "這期週報未填寫調整建議。"}</p>
          {deload && (
            <div>
              <b>是否需要減量週</b> {deload}
            </div>
          )}
        </div>
        {topics.map(
          (key) =>
            note(row[key]) && (
              <details key={key}>
                <summary>
                  {key}
                  <ChevronDown aria-hidden="true" />
                </summary>
                <p>{note(row[key])}</p>
              </details>
            ),
        )}
      </div>
    </section>
  );
}

const icons = [Moon, HeartPulse, Activity];
function valueText(value: number, unit: string) {
  if (unit !== "分鐘" || value < 60) return display(value, unit);
  const minutes = Math.round(value);
  return Math.floor(minutes / 60) + " 時 " + (minutes % 60) + " 分";
}
export function Recovery({
  series,
  health,
  steps,
  connected,
}: {
  series: ReturnType<typeof healthSeries>;
  health?: Row[];
  steps?: Row[];
  connected: boolean;
}) {
  const [metric, choose] = useState(""),
    [date, pick] = useState("");
  const active =
    series.find((s) => s.name === metric && s.latest) ??
    series.find((s) => s.latest) ??
    series[0];
  const { name, unit, points } = active;
  const index = points.findIndex((p) => p.day === date);
  const pos = index < 0 ? points.length - 1 : index;
  const reading = points[pos];
  const prior = reading ? baseline(points, reading.day) : null;
  const select = (key: string) => {
    choose(key);
    pick("");
  };
  return (
    <section className="panel recovery">
      <h2>恢復與活動</h2>
      {!connected ? (
        <p>連線後可查看已匯入的 Apple 健康紀錄與前 14 天平均。</p>
      ) : (
        <>
          {!health && <p>暫時無法讀取健康數據。</p>}
          {!steps && <p>暫時無法讀取步數。</p>}
          {health && (
            <div className="recoveryQuick">
              {series.slice(0, 3).map(({ name: key, unit, latest }, i) => {
                const Icon = icons[i];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => select(key)}
                    aria-pressed={name === key}
                    disabled={!latest}
                  >
                    <span>
                      <Icon aria-hidden="true" />
                      {key}
                    </span>
                    <b>{latest ? valueText(latest.value, unit) : "—"}</b>
                    <span>{latest ? latest.day.slice(5) : "尚無資料"}</span>
                  </button>
                );
              })}
            </div>
          )}
          {series.some((s) => s.latest) ? (
            <div className="trend">
              <label className="musclePicker">
                健康指標
                <select value={name} onChange={(e) => select(e.target.value)}>
                  {series.map((s) => (
                    <option key={s.name} value={s.name} disabled={!s.latest}>
                      {s.name}
                      {!s.latest && "（無資料）"}
                    </option>
                  ))}
                </select>
              </label>
              {reading && prior ? (
                <>
                  <div aria-live="polite">
                    <strong>{valueText(reading.value, unit)}</strong>
                    <span>{reading.day}</span>
                    <p className="baseline">
                      {prior.mean === null ? (
                        "這天之前的 14 天沒有可比較的紀錄。"
                      ) : (
                        <>
                          前 14 天平均 {valueText(prior.mean, unit)}（
                          {prior.count} 天）
                          <br />
                          比平均值{" "}
                          {delta(
                            reading.value - prior.mean,
                            unit === "%" ? "個百分點" : unit,
                          )}
                        </>
                      )}
                    </p>
                  </div>
                  <ProgressChart
                    key={name}
                    points={points}
                    index={pos}
                    select={pick}
                    label={name}
                    unit={unit}
                    calendar
                  />
                  <p>
                    顯示近 90 天的匯入紀錄。平均值只採計量測日前 14
                    天內有紀錄的日子。
                  </p>
                </>
              ) : (
                <p>這個指標目前沒有紀錄，請切換其他指標。</p>
              )}
            </div>
          ) : (
            (health || steps) && <p>近 90 天沒有可顯示的紀錄。</p>
          )}
        </>
      )}
    </section>
  );
}
