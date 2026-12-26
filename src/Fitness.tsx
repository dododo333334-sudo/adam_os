import { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Activity,
  ChartNoAxesCombined,
  HeartPulse,
  MessagesSquare,
  Check,
  Dumbbell,
  Footprints,
  Scale,
  RefreshCw,
  Link2,
  Play,
} from "lucide-react";
import { readKey, rememberKey, forgetKey } from "./fitnessDevice";
import { WeeklyReport, Recovery } from "./Coach";
import { healthSeries, note, reports } from "./coachData";
import { Analysis } from "./muscles/Analysis";
import { Sheet, Button } from "./ui";
import type { Tool } from "./model";
import {
  configured,
  loadFitness,
  taipei,
  week,
  number,
  workSets,
  volume,
  type Row,
  type Snapshot,
} from "./fitnessData";
import { TrainingStats } from "./TrainingStats";
import { BodyProgress } from "./BodyProgress";
import "./fitness.css";
import "./progress.css";
export const fitnessTabs = ["總覽", "訓練分析", "身體變化", "教練分析"];
export const fitnessIcons = [
  Activity,
  ChartNoAxesCombined,
  HeartPulse,
  MessagesSquare,
];
const workout = "https://dododo333334-sudo.github.io/workout-map/";
const fmt = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("zh-TW", { maximumFractionDigits: 2 });
const md = (d: string) => Number(d.slice(5, 7)) + "/" + Number(d.slice(8));
function recent(rows: Row[] | undefined, today: string, key = "日期") {
  return (rows || [])
    .filter((r) => r[key] && String(r[key]) <= today)
    .sort((a, b) => String(b[key]).localeCompare(String(a[key])));
}
function Metrics({ rows, fields }: { rows: Row[]; fields: string[] }) {
  return (
    <dl>
      {fields.map((name) => {
        const item = rows.find((r) => number(r[name]) !== null);
        return (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {item && <small>{md(String(item.日期))}</small>}{" "}
              {fmt(number(item?.[name]))}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
export function Fitness({
  tab,
  tool,
  date,
  home,
}: {
  tab: number;
  tool?: Tool;
  date: Date;
  home: () => void;
}) {
  const today = taipei(date),
    days = week(today);
  const [snapshot, set] = useState<Snapshot>(),
    [busy, loading] = useState(configured),
    [remembered, setRemembered] = useState(false),
    [storageError, setStorageError] = useState(""),
    [error, fail] = useState(""),
    [dialog, open] = useState(false);
  const request = useRef<AbortController | null>(null),
    token = useRef(""),
    channel = useRef<BroadcastChannel | null>(null),
    title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [tab]);
  useEffect(() => {
    if (!configured) return;
    const restore = new AbortController();
    request.current = restore;
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel(
        "adam-os.fitness:" + import.meta.env.VITE_FITNESS_ENDPOINT,
      );
      channel.current.onmessage = ({ data }) => {
        if (data === "forget") {
          clear();
          setRemembered(false);
          setStorageError("");
        }
      };
    }
    readKey()
      .then((key) => {
        if (restore.signal.aborted) return;
        if (!key) return loading(false);
        setRemembered(true);
        token.current = key;
        void sync(key, undefined, "restore");
      })
      .catch(() => {
        if (restore.signal.aborted) return;
        loading(false);
        setStorageError("無法讀取此瀏覽器的金鑰。可手動連線或清除已存金鑰。");
      });
    return () => {
      request.current?.abort();
      token.current = "";
      channel.current?.close();
      channel.current = null;
    };
  }, []);
  function clear() {
    request.current?.abort();
    request.current = null;
    token.current = "";
    set(undefined);
    loading(false);
    fail("");
    open(false);
  }
  async function forget() {
    clear();
    setRemembered(false);
    setStorageError("");
    loading(true);
    try {
      await forgetKey();
      channel.current?.postMessage("forget");
    } catch {
      setStorageError(
        "無法清除已存金鑰。請重試，或在瀏覽器中清除此網站的資料。",
      );
    } finally {
      loading(false);
    }
  }
  async function sync(
    key: string,
    before?: string,
    mode: "session" | "remember" | "restore" = remembered
      ? "restore"
      : "session",
  ) {
    request.current?.abort();
    const c = new AbortController();
    request.current = c;
    const timer = setTimeout(() => c.abort(), 15000);
    loading(true);
    fail("");
    try {
      const result = await loadFitness(
        key,
        taipei(new Date()),
        c.signal,
        before,
      );
      clearTimeout(timer);
      if (mode === "remember" && !c.signal.aborted) {
        try {
          await rememberKey(key, c.signal);
          if (!c.signal.aborted) {
            setRemembered(true);
            setStorageError("");
          }
        } catch {
          if (!c.signal.aborted)
            fail("已連線，但無法記住此裝置。下次請重新輸入金鑰。");
        }
      }
      if (!c.signal.aborted) {
        if (before && snapshot) {
          set({
            ...snapshot,
            since: result.since,
            data: {
              ...snapshot.data,
              records: [
                ...(result.data.records || []),
                ...(snapshot.data.records || []),
              ],
            },
          });
        } else set(result);
        token.current = key;
        open(false);
      }
    } catch (e) {
      if (request.current !== c) return;
      if (e instanceof Error && e.message === "auth") {
        if (mode === "restore") await forget();
        else clear();
        fail("金鑰無效或尚未啟用，請重新連線。");
      } else fail("無法更新，請檢查網路後重試。");
    } finally {
      clearTimeout(timer);
      if (request.current === c) loading(false);
    }
  }
  const data = snapshot?.data || {},
    sets = workSets(data.records, today);
  const plan = data.menu?.filter((r) => r.日期 === today);
  const dates = new Set(sets?.map((r) => r.日期)),
    planned = new Set(data.menu?.map((r) => r.日期));
  const sessions = days.filter((d) => dates.has(d)).length;
  const series = healthSeries(data.health, data.steps, today);
  const dailySteps = series.find((s) => s.name === "步數")?.latest;
  const steps = dailySteps?.day === today ? dailySteps.value : null;
  const goal = number(
    data.settings?.find((r) => r.項目 === "每日步數目標")?.設定值,
  );
  const body = recent(data.body, today),
    health = series.flatMap(({ name, unit, latest }) =>
      latest && name !== "步數"
        ? [{ 日期: latest.day, [name + " (" + unit + ")"]: latest.value }]
        : [],
    ),
    reviews = reports(data.reviews, today);
  const last = [...dates].map(String).sort().at(-1);
  const latest = sets?.filter((r) => r.日期 === last);
  const status = busy
    ? "更新中…"
    : !snapshot
      ? "尚未連線"
      : (snapshot.missing.length ? "部分資料未取得 · " : "") +
        new Date(snapshot.fetchedAt).toLocaleString("zh-TW", {
          timeZone: "Asia/Taipei",
          month: "numeric",
          day: "numeric",
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
        }) +
        " 更新";
  const start = (
    <a
      className="fitStart"
      href={tool?.url || workout + "#today"}
      target={tool?.blank === false ? "_self" : "_blank"}
      rel="noopener noreferrer"
    >
      <Play fill="currentColor" />
      開始訓練
    </a>
  );
  const map = (
    <a className="fitMap" href="#/fitness/training">
      <Dumbbell />
      肌力進步與人體肌肉圖
      <ArrowUpRight />
    </a>
  );
  const empty = (rows: Row[] | undefined, label: string) =>
    !snapshot
      ? "連線後即可查看" + label + "。"
      : !rows
        ? "暫時無法讀取" + label + "。"
        : "近 90 天沒有" + label + "。";
  function latestMetric(field: string, unit: string) {
    const value = number(body.find((r) => number(r[field]) !== null)?.[field]);
    return value === null ? "—" : fmt(value) + " " + unit;
  }
  const coach = reviews[0];
  return (
    <div className="fit">
      <div className="bar fitTop">
        <button onClick={home}>
          <ArrowLeft />
          首頁
        </button>
        <span role="status">{status}</span>
        {configured && (
          <button
            disabled={busy}
            onClick={() => (token.current ? sync(token.current) : open(true))}
          >
            {snapshot || remembered ? <RefreshCw /> : <Link2 />}
            {snapshot ? "更新" : remembered ? "重試" : "連線"}
          </button>
        )}
      </div>
      <h1 ref={title} tabIndex={-1}>
        {tab === 0 ? "健身中心" : fitnessTabs[tab]}
      </h1>
      {storageError && <p role="alert">{storageError}</p>}
      {error && !dialog && <p role="alert">{error}</p>}
      {tab === 0 && (
        <>
          <section className="fitHero">
            <div>
              <p>
                {md(today)}　星期{"日一二三四五六"[new Date(today).getUTCDay()]}
              </p>
              <h2>
                {plan?.length
                  ? String(plan[0].課表 || "今日訓練")
                  : plan
                    ? "今日未排課"
                    : "今日訓練"}
              </h2>
              <p>
                {plan?.length
                  ? plan.length +
                    " 個動作 · 已完成 " +
                    (sets ? sets.filter((r) => r.日期 === today).length : "—") +
                    " 組"
                  : plan
                    ? "可自行新增訓練動作"
                    : "前往訓練誌查看課表、記錄組數"}
              </p>
              {start}
            </div>
            <div aria-hidden="true" className="fitArt">
              <Dumbbell />
            </div>
          </section>
          <div className="fitGrid">
            <section className="panel">
              <div className="bar">
                <h2>本週訓練</h2>
                {sets && <strong>{sessions} 天</strong>}
              </div>
              <ol className="fitWeek">
                {days.map((d, i) => (
                  <li key={d} aria-current={today === d ? "date" : undefined}>
                    <span>{"一二三四五六日"[i]}</span>
                    <b
                      className={
                        dates.has(d) ? "done" : planned.has(d) ? "planned" : ""
                      }
                      aria-label={
                        md(d) +
                        (dates.has(d)
                          ? " 已訓練"
                          : planned.has(d)
                            ? " 已排課"
                            : "")
                      }
                    >
                      {dates.has(d) ? <Check /> : Number(d.slice(8))}
                    </b>
                  </li>
                ))}
              </ol>
              <p>
                {data.menu
                  ? "本週排課 " +
                    days.filter((d) => planned.has(d)).length +
                    " 天，打勾表示有正式組紀錄。"
                  : "連線後可查看排課日期及訓練天數。"}
              </p>
            </section>
            <section className="panel">
              <h2>日常追蹤</h2>
              <dl>
                <div>
                  <dt>
                    <Footprints />
                    今日步數
                  </dt>
                  <dd>
                    {steps === null
                      ? "—"
                      : fmt(steps) +
                        (goal === null ? "" : " / " + fmt(goal)) +
                        " 步"}
                  </dd>
                </div>
                <div>
                  <dt>
                    <Scale />
                    最新體重
                  </dt>
                  <dd>{latestMetric("體重 (kg)", "kg")}</dd>
                </div>
                <div>
                  <dt>
                    <Activity />
                    體脂率
                  </dt>
                  <dd>{latestMetric("體脂率 (%)", "%")}</dd>
                </div>
              </dl>
            </section>
            <section className="panel">
              <h2>最近訓練</h2>
              <p>
                {last
                  ? md(last) +
                    "　" +
                    (latest?.[0].課表 || "自主訓練") +
                    " · " +
                    latest?.length +
                    " 組"
                  : empty(sets, "訓練紀錄")}
              </p>
              {map}
            </section>
            <section className="panel">
              <h2>教練建議</h2>
              {coach && <small>{coach.週起始日} 起的週報</small>}
              <p className="coachSnippet">
                {coach
                  ? note(coach.課表調整與原因) || "這期週報未填寫調整建議。"
                  : empty(data.reviews, "教練週報")}
              </p>
              <a className="fitMap" href="#/fitness/coach">
                查看週報與恢復數據
                <ArrowUpRight />
              </a>
            </section>
          </div>
        </>
      )}
      {tab === 1 && (
        <>
          {snapshot?.data.records && (
            <div className="bar historyRange">
              <span>已載入 {snapshot.since} 起的紀錄</span>
              <button
                disabled={busy}
                onClick={() => sync(token.current, snapshot.since)}
              >
                載入前一年
              </button>
            </div>
          )}
          <TrainingStats
            key={"stats-" + (snapshot?.since || "offline")}
            sets={sets}
            menu={data.menu}
            today={today}
            since={snapshot?.since}
          />
          <Analysis
            key={"analysis-" + (snapshot?.fetchedAt || "offline")}
            snapshot={snapshot}
            sets={sets}
            today={today}
          />
          <section className="panel">
            <h2>最近一次訓練{last ? " · " + md(last) : ""}</h2>
            {latest?.length ? (
              <>
                <p>正式組容量以公斤合計，每邊重量計入雙側。</p>
                <dl>
                  {latest.map((r) => (
                    <div key={String(r.ID)}>
                      <dt>
                        {String(r.動作)} · 第 {String(r.第幾組)} 組
                      </dt>
                      <dd>{fmt(volume(r))} kg</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : (
              <p>{empty(sets, "訓練紀錄")}</p>
            )}
          </section>
        </>
      )}
      {tab === 2 && (
        <div className="fitGrid">
          <BodyProgress
            rows={body}
            today={today}
            settings={data.settings}
            message={empty(data.body, "身體組成紀錄")}
          />
          <section className="panel">
            <h2>身體組成</h2>
            <Metrics
              rows={body}
              fields={[
                "體重 (kg)",
                "七日平均體重 (kg)",
                "體脂率 (%)",
                "腰圍 (cm)",
                "骨骼肌量 (kg)",
                "脂肪量 (kg)",
                "除脂體重 (kg)",
                "BMI",
              ]}
            />
          </section>
          <section className="panel">
            <h2>睡眠與恢復</h2>
            {!health.length && <p>{empty(data.health, "健康紀錄")}</p>}
            <Metrics
              rows={health}
              fields={[
                "睡眠 (分鐘)",
                "靜止心率 (bpm)",
                "HRV (ms)",
                "活動熱量 (kcal)",
                "運動 (分鐘)",
              ]}
            />
          </section>
        </div>
      )}
      {tab === 3 && (
        <div
          className="fitGrid coachGrid"
          key={snapshot?.fetchedAt || "offline"}
        >
          <WeeklyReport
            today={today}
            sets={sets}
            reviews={reviews}
            message={empty(data.reviews, "教練週報")}
          />
          <Recovery
            series={series}
            health={data.health}
            steps={data.steps}
            connected={!!snapshot}
          />
        </div>
      )}
      {remembered || storageError ? (
        <button className="fitExit" onClick={forget}>
          中斷連線並清除此裝置的金鑰
        </button>
      ) : snapshot ? (
        <button className="fitExit" onClick={clear}>
          中斷連線並清除畫面資料
        </button>
      ) : (
        !configured && (
          <p className="fitNote">資料同步尚未啟用。原訓練誌仍可正常使用。</p>
        )
      )}
      {dialog && (
        <Sheet title="連線健身資料" close={clear}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              void sync(
                String(form.get("key")),
                undefined,
                form.has("remember") ? "remember" : "session",
              );
            }}
          >
            <label>
              唯讀金鑰
              <input
                type="password"
                disabled={busy}
                name="key"
                autoComplete="off"
                required
                pattern="[0-9a-fA-F]{64}"
                placeholder="64 碼，只限 0–9、a–f 或 A–F"
                onInvalid={(event) => {
                  const input = event.currentTarget;
                  if (input.validity.patternMismatch)
                    input.setCustomValidity(
                      "請輸入剛好 64 碼，只能使用 0–9、a–f 或 A–F，不含空格。",
                    );
                }}
                onInput={(event) => event.currentTarget.setCustomValidity("")}
              />
            </label>
            <label className="fitRemember">
              <input
                type="checkbox"
                name="remember"
                aria-describedby="rememberHelp"
                disabled={busy}
              />
              記住此裝置
            </label>
            <p id="rememberHelp" className="fitRememberHelp">
              下次自動連線，共用裝置請勿勾選。
            </p>
            {error && <p role="alert">{error}</p>}
            <Button className="w-full" variant="primary" disabled={busy}>
              {busy ? "連線中…" : "確認連線"}
            </Button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
