import { useEffect, useState, useRef } from "react";
import { ArrowLeft, RefreshCw, Wrench, Fuel } from "lucide-react";
import { prepareGoogle, requestSheetReader } from "./finance/oauth";
import "./scooter.css";

const storageKey = "adam-os.jet-sheet";
const prefix = "https://docs.google.com/spreadsheets/d/";
const pausedKey = storageKey + ".paused";
// A live grant belongs only to this tab and this sheet. Never persist tokens.
let reader: { id: string; token: string; expires: number } | undefined;
export let serviceCount: number | undefined;
let forgetTimer = 0;
function forgetReader() {
  clearTimeout(forgetTimer);
  reader = undefined;
  serviceCount = undefined;
}
function canResume() {
  try {
    return !localStorage.getItem(pausedKey);
  } catch {
    return false;
  }
}
function savedLink() {
  try {
    const id = localStorage.getItem(storageKey);
    return id ? prefix + id : "";
  } catch {
    return "";
  }
}
type Row = (number | string)[];
const km = (n: number) => n.toLocaleString("zh-TW") + " km";
function day(value: string | number) {
  return typeof value === "number"
    ? new Date((value - 25569) * 86400000).toISOString().slice(0, 10)
    : value;
}
function dashboard(fuel: Row[], service: Row[]) {
  let totalKm = 0,
    litres = 0,
    paid = 0,
    previous = 0,
    lastDay = "";
  const log = fuel
    .filter((r) => r.some((x) => x !== ""))
    .map(([date, odo, money, rate], i) => {
      const n = Number(odo),
        amount = Number(money),
        price = Number(rate);
      const d = day(date);
      if (!d || !Number.isFinite(n) || n <= previous || d < lastDay)
        throw Error("rows");
      const distance = i ? n - previous : 0;
      const volume = amount > 0 && price > 0 ? amount / price : 0;
      if (distance && volume) {
        totalKm += distance;
        litres += volume;
        paid += amount;
      }
      previous = n;
      lastDay = d;
      return { d, n, amount, price, distance, volume };
    })
    .reverse();
  const jobs = service
    .filter((r) => r.some((x) => x !== ""))
    .map(([name, target, done, date]) => {
      if (
        !name ||
        !(+target > 0) ||
        !!done !== !!date ||
        (done && !(+done > 0))
      )
        throw Error("jobs");
      return { name, goal: +target, done: +done || 0, date: day(date) };
    });
  const current = Math.max(previous, ...jobs.map((x) => x.done));
  const pending = jobs.filter((x) => !x.done).sort((a, b) => a.goal - b.goal);
  return {
    log,
    current,
    pending,
    completed: jobs.filter((x) => x.done).reverse(),
    average: litres ? totalKm / litres : 0,
    cost: totalKm ? paid / totalKm : 0,
  };
}
async function read(id: string, token: string, signal: AbortSignal) {
  const query = new URLSearchParams({ valueRenderOption: "UNFORMATTED_VALUE" });
  for (const tab of ["加油紀錄", "保養計畫"])
    query.append("ranges", "'" + tab + "'!A2:D");
  const res = await fetch(
    "https://sheets.googleapis.com/v4/spreadsheets/" +
      id +
      "/values:batchGet?" +
      query,
    {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal,
    },
  );
  if (!res.ok) throw Error("access");
  const {
    valueRanges: [fuel, service],
  } = await res.json();
  return dashboard(fuel.values ?? [], service.values ?? []);
}
export function Scooter() {
  const [link, setLink] = useState(savedLink);
  const id = link
    .trim()
    .match(
      /^(?:https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/)?([a-zA-Z0-9_-]{20,120})(?:[/?#].*)?$/,
    )?.[1];
  const [data, setData] = useState<ReturnType<typeof dashboard>>();
  const [status, setStatus] = useState("載入 Google 登入服務…");
  const [ready, setReady] = useState(false);
  const session = useRef(new AbortController());
  const expiry = useRef(0);
  function reset(message: string) {
    session.current.abort();
    clearTimeout(expiry.current);
    forgetReader();
    setData(undefined);
    setStatus(message);
  }
  function disconnect() {
    reset("");
    try {
      localStorage.setItem(pausedKey, "1");
    } catch {
      /* Storage disabled. */
    }
  }
  function init() {
    const { signal } = session.current;
    setStatus("載入 Google 登入服務…");
    prepareGoogle()
      .then(() => {
        if (signal.aborted) return;
        setReady(true);
        if (id && canResume()) void sync(true);
        else setStatus("");
      })
      .catch(() => {
        if (!signal.aborted)
          setStatus("無法載入 Google 登入服務，請檢查網路。");
      });
  }
  useEffect(() => {
    session.current = new AbortController();
    init();
    return () => {
      session.current.abort();
      clearTimeout(expiry.current);
    };
  }, []);
  async function sync(automatic = false) {
    if (!id) return setStatus("請貼上有效的 Google 試算表連結。");
    session.current.abort();
    session.current = new AbortController();
    const { signal } = session.current;
    setStatus("連線中…");
    const timeout = window.setTimeout(
      () => reset(automatic ? "請按下方按鈕重新連線。" : "連線逾時，請重試。"),
      automatic ? 12000 : data ? 15000 : 90000,
    );
    signal.addEventListener("abort", () => clearTimeout(timeout), {
      once: true,
    });
    try {
      if (reader?.id !== id || reader.expires <= Date.now()) {
        forgetReader();
        const grant = await requestSheetReader(automatic);
        if (signal.aborted) return;
        const lifetime = Number(grant.expires_in) * 1000;
        if (!Number.isFinite(lifetime) || lifetime <= 0) throw Error("expired");
        reader = {
          id,
          token: grant.access_token!,
          expires: Date.now() + lifetime,
        };
        forgetTimer = window.setTimeout(forgetReader, lifetime);
      }
      clearTimeout(expiry.current);
      expiry.current = window.setTimeout(
        () => reset("授權已到期，請重新連線。"),
        reader.expires - Date.now(),
      );
      const next = await read(id, reader.token, signal);
      if (!signal.aborted) {
        try {
          localStorage.setItem(storageKey, id);
          localStorage.removeItem(pausedKey);
        } catch {
          /* Private browsing can disable storage. */
        }
        serviceCount = next.current
          ? next.pending.filter((job) => job.goal <= next.current).length
          : undefined;
        setData(next);
        setStatus("");
      }
    } catch (e) {
      if (!signal.aborted)
        reset(
          e instanceof Error && e.message === "rows"
            ? "請確認加油日期與里程依序遞增，且里程沒有重複。"
            : e instanceof Error && e.message === "jobs"
              ? "請確認保養項目、目標里程與完成日期及里程。"
              : automatic
                ? "無法自動連線，請按下方按鈕重新授權。"
                : "連線失敗，請檢查網路、允許彈出視窗並選擇可讀取試算表的帳號。",
        );
    } finally {
      clearTimeout(timeout);
    }
  }
  const latest = data?.log[0];
  const busy = status === "連線中…" || status === "載入 Google 登入服務…";
  return (
    <section className="jet">
      <div className="jetbar">
        <a href="#">
          <ArrowLeft />
          首頁
        </a>
        {data && (
          <>
            <button disabled={busy} onClick={() => sync()}>
              <RefreshCw />
              更新
            </button>
            <button onClick={disconnect}>中斷連線</button>
          </>
        )}
      </div>
      <div>
        <h1>JET SL 125</h1>
        <p>95 無鉛・加滿法</p>
      </div>
      {status && <p role="status">{status}</p>}
      {!data ? (
        busy ? null : (
          <div className="panel">
            <h2>
              <Fuel />
              加油與保養
            </h2>
            <p>
              首次連接後，這台裝置會記住試算表連結並嘗試自動連線。唯讀授權只保留在分頁記憶體，按「中斷連線」可停止自動連線。
            </p>
            <label>
              試算表連結
              <input
                value={link}
                disabled={busy}
                placeholder="貼上 Google 試算表網址"
                autoComplete="off"
                onChange={(e) => setLink(e.target.value)}
              />
            </label>
            {link && (
              <button
                disabled={busy}
                onClick={() => {
                  setLink("");
                  setStatus("");
                  try {
                    localStorage.removeItem(storageKey);
                  } catch {
                    /* Storage disabled. */
                  }
                }}
              >
                清除連結
              </button>
            )}
            <button
              className="connect"
              disabled={busy}
              onClick={ready ? () => sync() : init}
            >
              {ready ? "連接 Google 試算表" : "重新載入"}
            </button>
          </div>
        )
      ) : (
        <>
          <div className="jetgrid">
            <div className="panel">
              <h2>
                <Wrench />
                下次保養
              </h2>
              <p>目前里程　{data.current ? km(data.current) : "尚無紀錄"}</p>
              {!data.pending.length && <p>尚未安排下次保養</p>}
              {data.pending.map(({ goal, name }, i) => {
                const remaining = goal - data.current;
                return (
                  <div key={i}>
                    {goal !== data.pending[i - 1]?.goal && (
                      <h3>
                        {!data.current
                          ? "待確認里程"
                          : remaining > 0
                            ? "剩 " + km(remaining)
                            : remaining === 0
                              ? "已到期"
                              : "已超過 " + km(-remaining)}{" "}
                        <small>目標 {km(goal)}</small>
                      </h3>
                    )}
                    <div>{name}</div>
                  </div>
                );
              })}
            </div>
            <div className="panel">
              <h2>
                <Fuel />
                估算油耗
              </h2>
              <strong>
                {latest?.distance && latest.volume
                  ? (latest.distance / latest.volume).toFixed(1) + " km/L"
                  : latest?.distance
                    ? "待補金額或油價"
                    : latest
                      ? "下次加滿後計算"
                      : "尚無加油紀錄"}
              </strong>
              <p>
                平均油耗　
                {data.average ? data.average.toFixed(1) + " km/L" : "—"}
              </p>
              <p>
                平均油費　{data.cost ? data.cost.toFixed(2) + " 元/km" : "—"}
              </p>
              <small>
                按加油日的中油牌價估算，平均值只計入資料完整的區間。
              </small>
            </div>
          </div>
          <div className="panel">
            <h2>加油紀錄</h2>
            {data.log.map((r) => (
              <div key={r.n} className="jetline">
                <div>
                  {r.d}
                  <br />
                  <b>{km(r.n)}</b>
                </div>
                <div>
                  {r.amount > 0 ? r.amount + " 元" : "金額未填"}　
                  {r.price > 0 ? r.price + " 元/L" : "油價未填"}
                  <br />
                  {r.volume ? r.volume.toFixed(2) + " L" : "—"}
                </div>
                <div>
                  {r.distance ? km(r.distance) : "起始基準"}
                  <br />
                  {r.distance && r.volume
                    ? (r.distance / r.volume).toFixed(1) + " km/L"
                    : "—"}
                </div>
              </div>
            ))}
          </div>
          {data.completed.length > 0 && (
            <details className="panel">
              <summary>已完成保養</summary>
              {data.completed.map((j, i) => (
                <p key={i}>
                  {j.date}　{j.name}　{km(j.done)}
                </p>
              ))}
            </details>
          )}
        </>
      )}
      {id && (
        <a href={prefix + id + "/edit"} target="_blank" rel="noreferrer">
          開啟原始試算表 ↗
        </a>
      )}
    </section>
  );
}
