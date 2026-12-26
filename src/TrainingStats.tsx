import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { shift, week, type Row } from "./fitnessData";
import { display, totalKg } from "./progress";

export function TrainingStats({
  sets,
  menu,
  today,
  since,
}: {
  sets?: Row[];
  menu?: Row[];
  today: string;
  since?: string;
}) {
  const [range, choose] = useState("本週");
  const month = today.slice(0, 7);
  const start =
    range === "本週"
      ? week(today)[0]
      : range === "本月"
        ? month + "-01"
        : range === "近 90 天"
          ? shift(today, -89)
          : since || today;
  const rows = sets?.filter(
    (r) => String(r.日期) >= start && String(r.日期) <= today,
  );
  const days = new Set(rows?.map((r) => String(r.日期)));
  const kg = rows?.length ? totalKg(rows) : null;
  const scheduled = new Set(menu?.map((r) => String(r.日期)));
  const plans = [...scheduled].filter((day) => day >= start && day <= today);
  const hits = plans.filter((day) => days.has(day)).length;
  const covered = start >= shift(today, -89);
  const [selected, pick] = useState("");
  const months = Array.from({ length: 90 }, (_, i) =>
    shift(today, -i).slice(0, 7),
  );
  const active = months.includes(selected) ? selected : month;
  const first = active + "-01";
  const firstColumn = week(first).indexOf(first) + 1;
  const dates = Array.from({ length: 31 }, (_, i) => shift(first, i)).filter(
    (day) => day.startsWith(active),
  );
  const trained = new Set(sets?.map((r) => String(r.日期)));
  return (
    <section className="panel trainingStats">
      <div className="bar">
        <h2>訓練統計</h2>
        <select
          aria-label="統計期間"
          value={range}
          onChange={(e) => choose(e.target.value)}
        >
          {[
            "本週",
            "本月",
            "近 90 天",
            ...(since && since < shift(today, -89) ? ["已載入期間"] : []),
          ].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </div>
      <div className="statLine" aria-live="polite">
        <div>
          訓練天數<strong>{sets ? days.size : "—"}</strong>
        </div>
        <div>
          正式組數<strong>{rows?.length ?? "—"}</strong>
        </div>
        <div>
          總容量 (kg)<strong>{display(kg)}</strong>
        </div>
      </div>
      {!sets ? (
        <p>
          {since
            ? "暫時無法讀取訓練紀錄。"
            : "連線後可查看出勤日曆與各動作的肌力進步。"}
        </p>
      ) : (
        <>
          {menu && covered && plans.length > 0 && (
            <p>
              截至今天，排課 {plans.length} 天中有 {hits} 天完成正式組（
              {Math.round((hits / plans.length) * 100)}%）。
            </p>
          )}
          {!!rows?.length && kg == null && (
            <p>部分組數缺少有效重量或單位，無法合計容量。</p>
          )}
          <details>
            <summary>
              出勤日曆 <ChevronDown aria-hidden="true" />
            </summary>
            <div className="attendance">
              <label className="musclePicker">
                月份
                <select value={active} onChange={(e) => pick(e.target.value)}>
                  {[...new Set(months)].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <ol className="fitWeek">
                {Array.from("一二三四五六日", (d) => (
                  <li key={d}>{d}</li>
                ))}
                {dates.map((day, i) => {
                  const valid =
                    day >= shift(today, -89) && day <= week(today)[6];
                  const done = valid && trained.has(day),
                    plan = valid && scheduled.has(day);
                  return (
                    <li
                      key={day}
                      style={!i ? { gridColumnStart: firstColumn } : undefined}
                      aria-current={day === today ? "date" : undefined}
                    >
                      <b
                        className={done ? "done" : plan ? "planned" : ""}
                        aria-label={
                          day + (done ? " 已訓練" : plan ? " 已排課" : "")
                        }
                      >
                        {valid ? Number(day.slice(8)) : "·"}
                      </b>
                    </li>
                  );
                })}
              </ol>
              <p>
                實心圓表示有正式組
                {menu ? "，空心圓表示排課但未記錄正式組" : "，課表暫時無法讀取"}
                。今天有外框。日曆顯示近 90 天及本週剩餘排課。
              </p>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
