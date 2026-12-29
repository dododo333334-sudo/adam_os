import { Journal, type JournalPanel } from "./Journal";
import { Reconcile, Advisor } from "./ReviewPages";
import { categorized, type Receipt } from "./review";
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
  editable,
  journalMode,
  liveLedger,
  sandbox,
  fetchDashboard,
  checkEditor,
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
import {
  authorizeGoogle,
  prepareGoogle,
  expiredMessage,
  clearGoogle,
} from "./oauth";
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
  const [panel, setPanel] = useState<JournalPanel>();
  const [drafts, saveDrafts] = useState<Receipt[]>([]);
  const [searchFirst, wantSearch] = useState(false);
  const [section, setSection] = useState(0);
  const [dialog, open] = useState(false),
    [edit, setEdit] = useState<Edit>(),
    [hidden, mask] = useState(false);
  const [status, set] = useState(configured ? "尚未連線" : "尚未設定連線");
  const [data, show] = useState<Dashboard | null>(null);
  const [sdk, setSdk] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, retry] = useState(0);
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
    if (!configured) return;
    let alive = true;
    prepareGoogle().then(
      () => {
        if (alive) setSdk("ready");
      },
      () => {
        if (alive) setSdk("failed");
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  async function connectGoogle(checkOnly = false) {
    if (sdk === "failed") {
      setSdk("loading");
      retry((x) => x + 1);
      return;
    }
    cancel();
    const task = new AbortController();
    active.current = task;
    tell("");
    set("Google 授權中…");
    try {
      await authorizeGoogle(task.signal, () => lock(expiredMessage));
      if (task.signal.aborted) return;
      if (checkOnly) {
        set("檢查 Google 連線中…");
        await checkEditor(task.signal);
        if (!task.signal.aborted)
          lock("Google 帳號與編輯服務正常，尚未驗證金鑰。（P0）");
        return;
      }
      set("等待財務金鑰");
      open(true);
    } catch (error) {
      if (!task.signal.aborted) lock(message(error));
    }
  }
  useEffect(() => {
    if (!dialog) return;
    const timer = setTimeout(() => lock("連線逾時，請重新連線。"), 120000);
    return () => clearTimeout(timer);
  }, [dialog]);
  useEffect(() => {
    const stop = onLock((reason) => {
      cancel();
      verify(false);
      show(null);
      saveDrafts([]);
      open(false);
      setPanel(undefined);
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
      if (!sessionKey()) clearGoogle();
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
    setPanel(undefined);
    setEdit(undefined);
    wantSearch(false);
    if (dialog) lock("尚未連線");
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
    saveDrafts([]);
    open(false);
    setPanel(undefined);
    setEdit(undefined);
    if (!key || !/^\d{4}-\d\d$/.test(value)) {
      lock("尚未連線");
      return;
    }
    const request = new AbortController();
    active.current = request;

    set(mutation ? "儲存中…" : fresh ? "金鑰驗證中…" : "載入中…");
    let committed = false;
    try {
      let warning = "";
      if (mutation) {
        try {
          try {
            await commit(value, mutation, key, request.signal);
          } catch (e) {
            if (
              e instanceof Error &&
              e.message === "duplicate" &&
              mutation.action === "saveEntry" &&
              !request.signal.aborted &&
              sessionKey() === key
            ) {
              if (
                !window.confirm(
                  "帳本已有相近的日期、項目、發票或金額。確認是另一筆交易，仍要新增或修改嗎？",
                )
              ) {
                warning = "已取消儲存，請核對相近交易。";
              } else if (!request.signal.aborted && sessionKey() === key)
                await commit(
                  value,
                  { ...mutation, rule: { ...mutation.rule, confirmed: true } },
                  key,
                  request.signal,
                );
            } else throw e;
          }
          committed = !warning;
        } catch (error) {
          if (
            !(error instanceof Error) ||
            !["invalid", "conflict", "busy", "protected", "duplicate"].includes(
              error.message,
            )
          )
            throw error;
          warning = message(error);
        }
      }
      if (active.current !== request || (!fresh && sessionKey() !== key))
        return;
      if (!fresh) set("載入中…");
      const reply = await fetchDashboard(value, key, request.signal);
      if (active.current !== request || (!fresh && sessionKey() !== key))
        return;
      if (fresh) startSession(key);
      if (warning) tell(warning);
      else if (mutation && journalMode) tell("已儲存並更新帳本");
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
        committed
          ? "已儲存，但重新讀取失敗。請重新連線核對，勿重複送出。"
          : mutation &&
              error instanceof Error &&
              [
                "unavailable",
                "timeout",
                "network",
                "response",
                "execution",
                "service",
                "backend",
                "quota",
                "request",
              ].includes(error.message)
            ? "無法確認儲存結果，請重新連線核對，勿重複送出。"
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
    connected = !!data || busy,
    expired = status === expiredMessage;
  const payments = useMemo(
    () =>
      (data?.inbox?.payments ?? []).map(
        (x) => drafts.find((v) => v.id === x.id) ?? x,
      ),
    [data, drafts],
  );
  const book = useMemo(() => {
    if (!data?.transactions || !sandbox || !drafts.length) return data;
    const added = drafts.flatMap((x) =>
      x.transactionId === "local:" + x.id &&
      !data.transactions?.some((t) => t.id === x.transactionId)
        ? [
            {
              id: x.transactionId,
              day: x.day,
              kind: "支出" as const,
              amount: x.amount,
              impact: null,
              account: x.account,
              category: "待分類",
              item: x.vendor,
              time: Date.parse(x.day),
            },
          ]
        : [],
    );
    return {
      ...data,
      transactions: [...data.transactions, ...added].sort(
        (a, b) => b.time - a.time,
      ),
    };
  }, [data, drafts]);
  const stats = useMemo(() => book && metrics(book), [book]);
  const analysis = useMemo(
    () =>
      book && book.transactions && payments.length
        ? { ...book, transactions: categorized(book.transactions, payments) }
        : book,
    [book, payments],
  );
  const detailed = useMemo(
    () => (analysis === book ? stats : analysis && metrics(analysis)),
    [analysis, book, stats],
  );
  const props =
    book && stats
      ? {
          d: book,
          s: stats,
          hidden,
          money: (n: number | null | undefined) =>
            n == null
              ? "資料不足"
              : hidden
                ? "••••"
                : "NT$ " + Math.round(n).toLocaleString("zh-TW"),
          edit: setEdit,
          openEntry:
            journalMode && !hidden
              ? (row: import("./client").Entry) => setPanel({ row })
              : undefined,
          go,
        }
      : null;
  return (
    <div className={"finance" + (editable ? "" : " finRead")}>
      <div className="bar fitTop">
        <button onClick={home}>
          <ArrowLeft />
          首頁
        </button>
        <span role="status" className={data ? "finOnline" : undefined}>
          {status}
        </span>
        {connected && (
          <button onClick={() => lock("已鎖定", true)}>
            <LockKeyhole />
            鎖定
          </button>
        )}
        {configured && connected && (
          <button
            disabled={!month || busy || verifying}
            onClick={() => load(month, sessionKey())}
          >
            <RefreshCw />
            更新
          </button>
        )}
      </div>
      <div className="bar finHeading">
        <h1>
          {
            [
              "財務中心",
              "消費分析",
              "預算管理",
              "帳戶管理",
              "對帳中心",
              "財務顧問",
            ][tab]
          }
        </h1>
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
      {!dialog && notice && <p role="alert">{notice}</p>}
      {data && !sandbox && (
        <p className="financeReadonly">
          {journalMode
            ? "共用帳本 · 可編輯"
            : liveLedger
              ? "正式帳本 · 唯讀"
              : "Google 試算表 · 唯讀驗收"}
        </p>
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
            <Overview
              {...props}
              payments={payments}
              transactions={() => {
                wantSearch(true);
                go(1);
              }}
              go={(i) => {
                if (i === 3) setSection(1);
                go(i);
              }}
            />
          ) : tab === 1 ? (
            <Analysis startSearch={searchFirst} {...props} s={detailed!} />
          ) : tab === 2 ? (
            <Planning {...props} s={detailed!} />
          ) : tab === 4 ? (
            <Reconcile
              {...props}
              payments={payments}
              save={(x) =>
                saveDrafts((old) => [...old.filter((v) => v.id !== x.id), x])
              }
            />
          ) : tab === 5 ? (
            <Advisor {...props} d={analysis!} s={detailed!} />
          ) : (
            <Accounts
              {...props}
              section={section}
              select={setSection}
              submit={(m) => load(month, sessionKey(), m)}
            />
          )}
          {journalMode && !hidden && props.d.journal && (
            <Journal
              d={props.d}
              panel={panel}
              setPanel={setPanel}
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
        <section className="panel finConnect">
          <Wallet size={30} />
          <h2>
            {busy
              ? status
              : expired
                ? "請重新授權"
                : configured
                  ? "連線查看財務資料"
                  : "尚未設定財務服務"}
          </h2>
          <p>
            {!configured
              ? "請先設定財務專用服務，再連線查看財務資料。"
              : sdk === "failed"
                ? "無法載入 Google 授權服務，請檢查網路後重試。"
                : sdk === "loading"
                  ? "準備 Google 授權服務…"
                  : busy
                    ? "請稍候，完成驗證後會自動更新。"
                    : journalMode
                      ? "使用本人 Google 帳號與財務金鑰連線。Google 將授予電子郵件及所有試算表的讀寫權限。財務中心只操作指定帳本與財務設定表。"
                      : liveLedger
                        ? "使用本人 Google 帳號授權，再輸入財務金鑰。Google 會授予電子郵件地址及所有試算表的唯讀權限。財務中心只讀取指定帳本。"
                        : "使用隔離測試帳號授權，再以財務金鑰或裝置解鎖。授權範圍包含電子郵件地址及該帳號可檢視的所有試算表。"}
          </p>
          {configured && !busy && (
            <Button
              variant="primary"
              disabled={!month || verifying || sdk === "loading"}
              onClick={() => connectGoogle()}
            >
              <Link2 />
              {expired ? "重新授權" : sdk === "failed" ? "重試載入" : "連線"}
            </Button>
          )}
          {configured && journalMode && !busy && sdk === "ready" && (
            <button
              className="finCheck"
              disabled={verifying}
              onClick={() => connectGoogle(true)}
            >
              檢查 Google 連線
            </button>
          )}
        </section>
      )}
      <p className="finSafety">
        {sandbox ? "模擬資料" : journalMode ? "與秘書長共用帳本" : "唯讀"} · 30
        分鐘後自動鎖定
      </p>
      {connected && (
        <button className="mx-auto" onClick={() => lock("尚未連線", true)}>
          <Unplug />
          中斷連線並清除畫面資料
        </button>
      )}
      {(canEnroll || saved) && (
        <div className="flex flex-wrap gap-3 justify-center">
          {!saved && data && (
            <button disabled={verifying} onClick={() => authorize(true)}>
              <Fingerprint />
              記住此裝置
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
      {dialog && (
        <Sheet title="連線財務資料" close={() => lock("尚未連線")}>
          {canEnroll && saved && (
            <Button
              className="w-full"
              disabled={verifying}
              onClick={() => authorize(false)}
            >
              <Fingerprint />
              使用裝置驗證解鎖
            </Button>
          )}
          {notice && <p role="alert">{notice}</p>}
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
            <p>
              {journalMode
                ? "已取得 Google 授權。輸入財務金鑰後即可記帳及編輯設定。"
                : liveLedger
                  ? "已取得 Google 授權。請輸入財務金鑰以唯讀方式開啟帳本。"
                  : "已取得 Google 授權。請使用隔離環境的財務金鑰，切勿輸入正式金鑰。"}
            </p>
            {canEnroll && !saved && (
              <p>成功連線後可選「記住此裝置」，下次使用裝置驗證解鎖。</p>
            )}
            <Button disabled={verifying} variant="primary" className="w-full">
              確認連線
            </Button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
