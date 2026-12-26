import { useState } from "react";
import { type Snapshot, type Row, shift, week } from "../fitnessData";
import { Anatomy } from "./Anatomy";
import { muscles } from "./regions";
import { catalog, countRows } from "./catalog";
import { Trend } from "./Trend";
import "./analysis.css";

export function Analysis({
  snapshot,
  sets,
  today,
}: {
  snapshot?: Snapshot;
  sets?: Row[];
  today: string;
}) {
  const data = snapshot?.data || {},
    db = catalog(data.exercises);
  const [mode, choose] = useState(
    sets?.length ? "實績" : data.menu?.length ? "課表" : "動作",
  );
  const [muscle, select] = useState(""),
    [exercise, focus] = useState(""),
    [period, range] = useState("本週"),
    [date, pick] = useState("");
  const plan = mode === "課表",
    browse = mode === "動作";
  const scheduled = [
    ...new Set((data.menu || []).map((r) => String(r.日期))),
  ].sort();
  const day =
    date || scheduled.find((d) => d >= today) || scheduled.at(-1) || today;
  const from =
    period === "本週" ? week(today)[0] : shift(today, 1 - Number(period));
  const source = (plan ? data.menu || [] : sets || []).filter((r) =>
    plan ? r.日期 === day : String(r.日期) >= from,
  );
  const name = (r: Row) => db.canonical(String(r.動作));
  const names = browse
    ? [...new Set([...db.names, ...(sets || []).map(name)])]
    : [...new Set(source.map(name))];
  const options = names
    .filter((n) => !muscle || db.role(n, muscle))
    .sort((a, b) => db.role(b, muscle) - db.role(a, muscle));
  const active = options.includes(exercise)
    ? exercise
    : browse
      ? options[0]
      : "";
  const highlighted = active ? [active] : options;
  const tones = new Map(
    muscles.map((m) => [
      m,
      Math.max(0, ...highlighted.map((n) => db.role(n, m))),
    ]),
  );
  const total = (role: number) =>
    countRows(
      source.filter((r) => db.role(name(r), muscle) === role),
      plan,
    );
  const update = (m: string) => {
    select(m);
    focus("");
  };
  const caption = plan ? "預計" : "正式";
  return (
    <div className="analysis">
      <div className="choice">
        {["動作", "課表", "實績"].map((m) => (
          <button
            key={m}
            aria-pressed={mode === m}
            onClick={() => {
              choose(m);
              update("");
            }}
          >
            {m === "動作" ? "動作圖鑑" : m === "課表" ? "課表分布" : "實際訓練"}
          </button>
        ))}
      </div>
      {!browse && (
        <div className="rangeBar">
          {plan
            ? scheduled.length > 0 && (
                <label className="musclePicker">
                  課表日期
                  <select
                    value={day}
                    onChange={(e) => {
                      pick(e.target.value);
                      update("");
                    }}
                  >
                    {scheduled.map((d) => (
                      <option key={d} value={d}>
                        {d}　{data.menu?.find((r) => r.日期 === d)?.課表}
                      </option>
                    ))}
                  </select>
                </label>
              )
            : ["1", "本週", "7", "30", "90"].map((p) => (
                <button
                  key={p}
                  onClick={() => {
                    range(p);
                    update("");
                  }}
                  aria-pressed={period === p}
                >
                  {p === "1" ? "今天" : p === "本週" ? p : p + " 天"}
                </button>
              ))}
        </div>
      )}
      <div className="analysisGrid">
        <section className="panel figurePanel">
          {options.length ? (
            <label className="musclePicker">
              動作
              <select value={active} onChange={(e) => focus(e.target.value)}>
                {!browse && <option value="">全部動作</option>}
                {options.map((n) => (
                  <option key={n} value={n}>
                    {n}
                    {muscle
                      ? db.role(n, muscle) === 2
                        ? " · 主要"
                        : " · 次要"
                      : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <h2>{browse ? "動作圖鑑" : plan ? "課表分布" : "實際訓練"}</h2>
          )}
          <Anatomy selected={muscle} select={update} tones={tones} />
        </section>
        <section className="panel movements">
          <div className="bar">
            <h2>{muscle || (active ? "動作分析" : "全部動作")}</h2>
            {muscle && <button onClick={() => update("")}>清除篩選</button>}
          </div>
          {!browse && source.length > 0 && (
            <p>
              {muscle
                ? "主要 " + total(2) + " 組 · 次要 " + total(1) + " 組"
                : caption + " " + countRows(source, plan) + " 組"}
              {active && " · 圖中只標示選取動作"}
            </p>
          )}
          {!options.length ? (
            <p>
              {!browse && !(plan ? data.menu : sets)
                ? snapshot
                  ? "暫時讀不到這項資料。"
                  : "連線後即可查看。可先切換至動作圖鑑。"
                : muscle
                  ? "這個肌群沒有對應動作。"
                  : "這段期間沒有紀錄。"}
            </p>
          ) : (
            <>
              {active ? (
                <>
                  <div className="tags">
                    {[2, 1].map((role) => (
                      <div key={role}>
                        <b>{role === 2 ? "主要" : "次要"}</b>
                        {muscles
                          .filter(
                            (m) =>
                              db.role(active, m) === role &&
                              !(
                                m === "上胸" &&
                                db.role(active, "胸大肌") === role
                              ),
                          )
                          .join("、") || "—"}
                      </div>
                    ))}
                  </div>
                  {sets ? (
                    <Trend
                      key={active}
                      rows={sets.filter((r) => name(r) === active)}
                    />
                  ) : (
                    <p>
                      {snapshot
                        ? "暫時讀不到訓練紀錄。"
                        : "連線後可查看歷次容量及各組重量與次數。"}
                    </p>
                  )}
                </>
              ) : (
                options.map((n) => (
                  <button key={n} className="movement" onClick={() => focus(n)}>
                    <span>{n}</span>
                    <b>
                      {muscle &&
                        (db.role(n, muscle) === 2 ? "主要 · " : "次要 · ")}
                      {countRows(
                        source.filter((r) => name(r) === n),
                        plan,
                      )}{" "}
                      組 ›
                    </b>
                  </button>
                ))
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
