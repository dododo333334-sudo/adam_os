import { useEffect, useRef, useState, useMemo } from "react";
import {
  ArrowLeft,
  Link2,
  RefreshCw,
  Eye,
  EyeOff,
  Unplug,
  Wallet,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button, Sheet } from "../ui";
import {
  configured,
  fetchDashboard,
  commit,
  message,
  type Dashboard,
  type Mutation,
} from "./client";
import { metrics, monthAt } from "./metrics";
import { Overview, Analysis, Planning, type Edit, Editor } from "./Views";
import "./finance.css";

export function Finance({
  home,
  tab,
  go,
}: {
  home: () => void;
  tab: number;
  go: (i: number) => void;
}) {
  const [month, select] = useState(() =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" })
      .format(new Date())
      .slice(0, 7),
  );
  const [dialog, open] = useState(false),
    [edit, setEdit] = useState<Edit>(),
    [hidden, mask] = useState(false);
  const [status, set] = useState(configured ? "尚未連線" : "尚未設定連線");
  const [data, show] = useState<Dashboard | null>(null);
  const active = useRef<AbortController | null>(null),
    token = useRef("");
  function cancel() {
    active.current?.abort();
    active.current = null;
    token.current = "";
  }
  function clear() {
    cancel();
    show(null);
    open(false);
    setEdit(undefined);
    set("尚未連線");
  }
  useEffect(() => {
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("pagehide", clear);
      cancel();
    };
  }, []);
  useEffect(() => {
    setEdit(undefined);
    open(false);
  }, [tab]);
  async function load(
    value: string,
    key: string,
    mutation?: Mutation,
    writeKey?: string,
  ) {
    cancel();
    show(null);
    open(false);
    setEdit(undefined);
    if (!key || !/^\d{4}-\d\d$/.test(value)) {
      set("尚未連線");
      return;
    }
    const request = new AbortController();
    active.current = request;
    token.current = key;
    set(mutation ? "儲存中…" : "載入中…");
    try {
      if (mutation && writeKey)
        await commit(value, mutation, writeKey, request.signal);
      if (active.current !== request) return;
      set("載入中…");
      const reply = await fetchDashboard(value, key, request.signal);
      if (active.current !== request) return;
      show(reply);
      set(
        reply.months[0].days !== null ||
          reply.transactions?.some((t) => t.day.startsWith(value)) ||
          reply.assets?.some((t) => t.month === value)
          ? "已連線"
          : "該月無資料",
      );
    } catch (error) {
      if (active.current !== request) return;
      cancel();
      set(message(error));
    }
  }
  function change(v: string) {
    select(v);
    if (configured) void load(v, token.current);
  }
  const busy = status.endsWith("…"),
    connected = !!token.current;
  const stats = useMemo(() => data && metrics(data), [data]);
  const props =
    data && stats
      ? {
          d: data,
          s: stats,
          hidden,
          money: (n: number | null | undefined) =>
            n == null
              ? "資料不足"
              : hidden
                ? "••••"
                : "NT$ " + Math.round(n).toLocaleString("zh-TW"),
          edit: setEdit,
          go,
        }
      : null;
  return (
    <div className="finance">
      <div className="bar fitTop">
        <button onClick={home}>
          <ArrowLeft />
          首頁
        </button>
        <span role="status">{status}</span>
        {configured && (
          <button
            disabled={!month || busy}
            onClick={() =>
              connected ? load(month, token.current) : open(true)
            }
          >
            {connected ? (
              <>
                <RefreshCw />
                更新
              </>
            ) : (
              <>
                <Link2 />
                連線
              </>
            )}
          </button>
        )}
      </div>
      <div className="bar finHeading">
        <h1>財務中心</h1>
        <button
          aria-label={hidden ? "顯示金額" : "隱藏金額"}
          onClick={() => mask(!hidden)}
        >
          {hidden ? <EyeOff /> : <Eye />}
        </button>
        <div className="finMonth">
          <button
            aria-label="上個月"
            disabled={!month || month === "1000-01"}
            onClick={() => change(monthAt(month, -1))}
          >
            <ChevronLeft />
          </button>
          <label>
            {month ? month.replace("-", " 年 ") + " 月" : "選擇月份"}
            <input
              aria-label="月份"
              type="month"
              min="1000-01"
              max="9999-12"
              value={month}
              onChange={(e) => change(e.target.value)}
            />
          </label>
          <button
            aria-label="下個月"
            disabled={!month || month === "9999-12"}
            onClick={() => change(monthAt(month, 1))}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      {props ? (
        <>
          {data?.issues.length ? (
            <details className="finWarning">
              <summary>部分資料不完整 · {data.issues.length} 個來源</summary>
              {data.issues.join("、")}
            </details>
          ) : null}
          {tab === 0 ? (
            <Overview {...props} />
          ) : tab === 1 ? (
            <Analysis {...props} />
          ) : (
            <Planning {...props} />
          )}
          {edit && !hidden && (
            <Editor
              edit={edit}
              d={props.d}
              close={() => setEdit(undefined)}
              submit={(m, key) => load(month, token.current, m, key)}
            />
          )}
        </>
      ) : (
        <section className="panel p-5">
          <h2 className="flex items-center gap-2">
            <Wallet /> {["財務總覽", "消費分析", "預算管理"][tab]}
          </h2>
          <p>
            {!configured
              ? "請先設定財務專用服務，再連線查看財務資料。"
              : busy
                ? "正在核對資料…"
                : "選擇月份，使用財務讀取金鑰連線。"}
          </p>
        </section>
      )}
      <p>資料僅用於本次連線。離開或重新整理後需重新連線。</p>
      {connected && (
        <button className="mx-auto" onClick={clear}>
          <Unplug />
          中斷連線並清除畫面資料
        </button>
      )}
      {dialog && (
        <Sheet title="連線財務資料" close={() => open(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const input = e.currentTarget.querySelector("input")!;
              const key = input.value;
              input.value = "";
              void load(month, key);
            }}
          >
            <label>
              財務讀取金鑰
              <input
                type="password"
                required
                autoComplete="off"
                pattern="[a-f0-9]{64}"
                title="請輸入 64 位小寫十六進位字元"
              />
            </label>
            <p>只使用財務讀取金鑰，請勿輸入寫入或健身金鑰。</p>
            <Button variant="primary" className="w-full">
              確認連線
            </Button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
