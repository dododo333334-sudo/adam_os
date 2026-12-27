import { Accounts } from "./Accounts";
import { useEffect, useRef, useState, useMemo } from "react";
import {
  ArrowLeft,
  LockKeyhole,
  Fingerprint,
  Trash2,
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
  sandbox,
  fetchDashboard,
  commit,
  message,
  type Dashboard,
  type Mutation,
} from "./client";
import { metrics, monthAt } from "./metrics";
import { Overview, Analysis, Planning, type Edit, Editor } from "./Views";
import {
  deviceStorage,
  canEnroll,
  remembered,
  enroll,
  unlock,
  forget,
} from "./device";
import { sessionKey, startSession, onLock, lock } from "./session";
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
  const [section, setSection] = useState(0);
  const [dialog, open] = useState(false),
    [edit, setEdit] = useState<Edit>(),
    [hidden, mask] = useState(false);
  const [status, set] = useState(configured ? "尚未連線" : "尚未設定連線");
  const [data, show] = useState<Dashboard | null>(null);
  const active = useRef<AbortController | null>(null);
  const device = useRef<AbortController | null>(null);
  const [saved, remember] = useState(false);
  const [verifying, verify] = useState(false);
  const [notice, tell] = useState("");
  function cancel() {
    active.current?.abort();
    active.current = null;
    device.current?.abort();
    device.current = null;
  }
  function checkDevice() {
    if (!configured || !deviceStorage) return;
    const task = new AbortController();
    remembered(task.signal)
      .then((v) => {
        if (!task.signal.aborted) remember(v);
      })
      .catch(() => {
        if (!task.signal.aborted)
          tell("無法確認裝置授權，請檢查瀏覽器儲存權限。");
      });
    return () => task.abort();
  }
  useEffect(() => {
    const stop = onLock((reason) => {
      cancel();
      verify(false);
      show(null);
      open(false);
      setEdit(undefined);
      tell("");
      set(configured ? reason : "尚未設定連線");
      checkDevice();
    });
    const cleanup = checkDevice();
    if (configured && sessionKey()) void load(month, sessionKey());
    return () => {
      stop();
      cleanup?.();
      cancel();
    };
  }, []);
  async function authorize(create: boolean) {
    const task = new AbortController();
    device.current = task;
    verify(true);
    tell("");
    try {
      if (create) {
        const key = sessionKey();
        if (!key || !data) return;
        await enroll(key, task.signal);
        if (!task.signal.aborted) remember(true);
      } else {
        const key = await unlock(task.signal);
        if (!task.signal.aborted) await load(month, key, undefined, true);
      }
    } catch {
      if (!task.signal.aborted)
        tell("裝置驗證取消、失敗或不支援，請手動連線。");
    } finally {
      if (device.current === task) {
        device.current = null;
        verify(false);
      }
    }
  }
  async function remove() {
    if (
      !window.confirm(
        "確定中斷連線並清除此瀏覽器的財務授權？下次需重新輸入財務金鑰。",
      )
    )
      return;
    lock("已鎖定", true);
    try {
      await forget();
      lock("已清除裝置授權", true);
      remember(false);
    } catch {
      tell("清除失敗，請重試或清除此網站的瀏覽器資料。");
    }
  }
  useEffect(() => {
    setEdit(undefined);
    open(false);
  }, [tab]);
  async function load(
    value: string,
    key: string,
    mutation?: Mutation,
    fresh = false,
  ) {
    if (!fresh && (!sessionKey() || sessionKey() !== key)) return;
    cancel();
    verify(false);
    tell("");
    show(null);
    open(false);
    setEdit(undefined);
    if (!key || !/^\d{4}-\d\d$/.test(value)) {
      lock("尚未連線");
      return;
    }
    const request = new AbortController();
    active.current = request;

    set(mutation ? "儲存中…" : "載入中…");
    try {
      let warning = "";
      if (mutation) {
        try {
          await commit(value, mutation, key, request.signal);
        } catch (error) {
          if (
            !(error instanceof Error) ||
            !["invalid", "conflict", "busy"].includes(error.message)
          )
            throw error;
          warning = message(error);
        }
      }
      if (active.current !== request || (!fresh && sessionKey() !== key))
        return;
      set("載入中…");
      const reply = await fetchDashboard(value, key, request.signal);
      if (active.current !== request || (!fresh && sessionKey() !== key))
        return;
      if (fresh) startSession(key);
      if (warning) tell(warning);
      show(reply);
      set(
        reply.months[0].days !== null ||
          reply.transactions?.some((t) => t.day.startsWith(value)) ||
          reply.assets?.some((t) => t.month === value)
          ? "已連線"
          : "該月無資料",
      );
    } catch (error) {
      if (active.current !== request || (!fresh && sessionKey() !== key))
        return;
      lock(
        mutation &&
          error instanceof Error &&
          ["unavailable", "timeout"].includes(error.message)
          ? "無法確認儲存結果，請重新連線核對後再操作。"
          : message(error),
        error instanceof Error && error.message === "unauthorized",
      );
    }
  }
  function change(v: string) {
    select(v);
    if (configured) {
      if (sessionKey()) void load(v, sessionKey());
      else if (active.current || device.current) lock("尚未連線");
    }
  }
  const busy = status.endsWith("…"),
    connected = !!data || busy;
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
        {connected && (
          <button onClick={() => lock("已鎖定", true)}>
            <LockKeyhole />
            鎖定
          </button>
        )}
        {configured && (
          <button
            disabled={!month || busy || verifying}
            onClick={() => (connected ? load(month, sessionKey()) : open(true))}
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
      {notice && <p role="alert">{notice}</p>}
      {(canEnroll || saved) && (
        <div className="flex flex-wrap gap-3 justify-center">
          {!saved && data && (
            <button disabled={verifying} onClick={() => authorize(true)}>
              <Fingerprint />
              記住此裝置
            </button>
          )}
          {canEnroll && saved && !connected && (
            <button
              disabled={verifying || !month}
              onClick={() => authorize(false)}
            >
              <Fingerprint />
              使用裝置驗證解鎖
            </button>
          )}
          {saved && (
            <button onClick={remove}>
              <Trash2 />
              清除裝置授權
            </button>
          )}
          {verifying && <button onClick={() => lock()}>取消驗證</button>}
        </div>
      )}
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
          ) : tab === 2 ? (
            <Planning {...props} />
          ) : (
            <Accounts
              {...props}
              section={section}
              select={setSection}
              submit={(m) => load(month, sessionKey(), m)}
            />
          )}
          {edit && !hidden && (
            <Editor
              edit={edit}
              d={props.d}
              close={() => setEdit(undefined)}
              submit={(m) => load(month, sessionKey(), m)}
            />
          )}
        </>
      ) : (
        <section className="panel p-5">
          <h2 className="flex items-center gap-2">
            <Wallet /> {["財務總覽", "消費分析", "預算管理", "帳戶管理"][tab]}
          </h2>
          <p>
            {!configured
              ? "請先設定財務專用服務，再連線查看財務資料。"
              : busy
                ? "正在核對資料…"
                : "選擇月份，使用財務金鑰連線。"}
          </p>
        </section>
      )}
      <p>
        {sandbox ? "隔離測試 · 僅供虛構資料編輯" : "財務連線"} · 解鎖後 30
        分鐘自動鎖定。重新整理或關閉分頁需重新驗證。
      </p>
      {connected && (
        <button className="mx-auto" onClick={() => lock("尚未連線", true)}>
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
              void load(month, key, undefined, true);
            }}
          >
            <label>
              財務金鑰
              <input
                type="password"
                required
                autoComplete="off"
                pattern="[a-f0-9]{64}"
                title="請輸入 64 位小寫十六進位字元"
              />
            </label>
            <p>連線後即可依權限查詢與儲存。請勿使用健身金鑰。</p>
            {canEnroll && (
              <p>成功連線後可選「記住此裝置」，下次使用裝置驗證解鎖。</p>
            )}
            <Button variant="primary" className="w-full">
              確認連線
            </Button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
