import { Journal, type JournalPanel } from "./Journal";
import { Reconcile, Advisor } from "./ReviewPages";
import { categorized, type Receipt } from "./review";
import { Accounts } from "./Accounts";
import { Fragment, useEffect, useRef, useState, useMemo } from "react";
import {
  ArrowLeft,
  LockKeyhole,
  Link2,
  RefreshCw,
  Eye,
  EyeOff,
  Unplug,
  Wallet,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "../ui";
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
import { financeTasks, Overview, Analysis, Planning, type Edit, Editor } from "./Views";
import { cachedMonth, cacheWindow, clearMonths } from "./months";
import {
  isUnlocked,
  startSession,
  onLock,
  lock,
  rememberResume,
  resumeEnabled,
} from "./session";
import {
  authorizeGoogle,
  renewalDelay,
  consumeRenewal,
  prepareGoogle,
  expiredMessage,
  clearGoogle,
} from "./oauth";
import "./finance.css";

// Counts only, scoped to the unlocked page session.
export let financeCounts: {
  day: string;
  pending: number;
  cards: number;
  alerts: number;
} | undefined;
// Read receipts belong to this unlocked session, never browser storage.
const readAlerts = new Set<string>();
onLock(() => {
  financeCounts = undefined;
  readAlerts.clear();
});

export function Finance({
  home,
  sub,
  tab,
  go,
}: {
  home: () => void;
  tab: number;
  sub: number;
  go: (i: number, sub?: number) => void;
}) {
  const [month, select] = useState(() =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" })
      .format(new Date())
      .slice(0, 7),
  );
  const [panel, setPanel] = useState<JournalPanel>();
  const [drafts, saveDrafts] = useState<Receipt[]>([]);
  const [edit, setEdit] = useState<Edit>(),
    [hidden, mask] = useState(false);
  const [status, set] = useState(configured ? "尚未連線" : "尚未設定連線");
  const [data, show] = useState<Dashboard | null>(null);
  const [sdk, setSdk] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, retry] = useState(0);
  const renewal = useRef<AbortController | null>(null);
  const tried = useRef(false);
  const active = useRef<AbortController | null>(null);
  const [notice, tell] = useState("");
  function cancel() {
    renewal.current?.abort();
    active.current?.abort();
    active.current = null;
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
  async function connectGoogle(checkOnly = false, automatic = false) {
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
      await authorizeGoogle(task.signal, () => lock(expiredMessage), automatic);
      if (task.signal.aborted) return;
      if (checkOnly) {
        set("檢查 Google 連線中…");
        await checkEditor(task.signal);
        if (!task.signal.aborted) lock("Google 帳號與編輯服務正常。（P0）");
        return;
      }
      startSession();
      await load(month);
    } catch (error) {
      if (!task.signal.aborted) {
        if (automatic) rememberResume(false);
        lock(automatic ? expiredMessage : message(error));
      }
    }
  }
  useEffect(() => {
    const stop = onLock((reason) => {
      cancel();
      show(null);
      saveDrafts([]);
      setPanel(undefined);
      setEdit(undefined);
      tell("");
      set(configured ? reason : "尚未設定連線");
    });
    if (configured && isUnlocked()) void load(month);
    return () => {
      stop();
      cancel();
      if (!isUnlocked()) clearGoogle();
    };
  }, []);
  useEffect(() => {
    setPanel(undefined);
    setEdit(undefined);
  }, [tab, sub]);
  useEffect(() => {
    if (!configured || sdk !== "ready" || tried.current) return;
    function resume() {
      if (document.hidden || tried.current) return;
      tried.current = true;
      if (!isUnlocked() && !active.current && resumeEnabled())
        void connectGoogle(false, true);
    }
    resume();
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [sdk]);
  useEffect(() => {
    if (!data || sdk !== "ready") return;
    let timer: number | undefined;
    function schedule() {
      window.clearTimeout(timer);
      if (document.hidden || !isUnlocked()) return;
      const delay = renewalDelay();
      if (!Number.isFinite(delay)) return;
      if (delay > 0) {
        timer = window.setTimeout(schedule, delay);
        return;
      }
      consumeRenewal();
      const task = new AbortController();
      renewal.current = task;
      // Never replay writes. Validate the new grant with a read before swapping tokens.
      void authorizeGoogle(
        task.signal,
        () => lock(expiredMessage),
        true,
        async (candidate) => {
          await fetchDashboard(month, task.signal, candidate);
        },
      ).then(
        () => {
          if (!task.signal.aborted) schedule();
        },
        (error) => {
          if (task.signal.aborted) return;
          if (
            error instanceof Error &&
            ["unauthorized", "permission", "scope"].includes(error.message)
          ) {
            lock(message(error), true);
          } else if (isUnlocked())
            tell("無法自動續連，Google 授權到期後請重新授權。");
        },
      );
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      renewal.current?.abort();
    };
  }, [data, month, sdk]);
  function display(reply: Dashboard) {
    rememberResume(true);
    show(reply);
    set(
      reply.months[0].limits.length > 0 ||
        reply.months[0].days !== null ||
        reply.transactions?.some((t) => t.day.startsWith(reply.month)) ||
        reply.assets?.some((t) => t.month === reply.month)
        ? "已連線"
        : "該月無資料",
    );
  }
  async function load(value: string, mutation?: Mutation, refresh = false) {
    if (!isUnlocked()) return;
    cancel();
    tell("");
    saveDrafts([]);
    setPanel(undefined);
    setEdit(undefined);
    if (mutation || refresh) {
      clearMonths();
      financeCounts = undefined;
    }
    const cached = cachedMonth(value);
    if (cached) {
      display(cached);
      return;
    }
    show(null);
    const request = new AbortController();
    active.current = request;
    set(mutation ? "儲存中…" : "載入中…");
    let committed = false;
    try {
      let warning = "";
      if (mutation) {
        try {
          try {
            await commit(value, mutation, request.signal);
          } catch (e) {
            if (
              e instanceof Error &&
              e.message === "duplicate" &&
              mutation.action === "saveEntry" &&
              !request.signal.aborted &&
              isUnlocked()
            ) {
              if (
                !window.confirm(
                  "帳本已有相近的日期、項目、發票或金額。確認是另一筆交易，仍要新增或修改嗎？",
                )
              ) {
                warning = "已取消儲存，請核對相近交易。";
              } else if (!request.signal.aborted && isUnlocked())
                await commit(
                  value,
                  { ...mutation, rule: { ...mutation.rule, confirmed: true } },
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
      if (active.current !== request || !isUnlocked()) return;
      set("載入中…");
      const batch = await fetchDashboard(value, request.signal);
      if (active.current !== request || !isUnlocked()) return;
      if (warning) tell(warning);
      else if (mutation && journalMode) tell("已儲存並更新帳本");
      display(cacheWindow(batch));
    } catch (error) {
      if (active.current !== request || !isUnlocked()) return;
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
    if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(v) || month === v || busy) return;
    select(v);
    if (isUnlocked()) void load(v);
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
  const alertKeys = useMemo(() => stats ? [
    ...stats.alerts.map((msg) => JSON.stringify([stats.config.month, "alert", msg])),
    ...stats.suggestions.map((x) => JSON.stringify([stats.config.month, "fixed", x.category, x.item])),
  ] : [], [stats]);
  const [, updateAlerts] = useState(0);
  const unread = alertKeys.filter((key) => !readAlerts.has(key));
  function markAlertsRead() {
    if (!unread.length || !isUnlocked()) return;
    for (const key of unread) readAlerts.add(key);
    if (book && book.month === stats?.now && financeCounts)
      financeCounts = { ...financeCounts, alerts: 0 };
    updateAlerts((n) => n + 1);
  }
  useEffect(() => {
    if (!book || !stats || book.month !== stats.now || !isUnlocked()) return;
    const { pending, cards } = financeTasks(book, stats, payments);
    const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(new Date());
    financeCounts = { day, pending, cards: cards.length, alerts: unread.length };
  }, [book, stats, payments, unread.length]);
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
            disabled={!month || busy}
            onClick={() => load(month, undefined, true)}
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
            disabled={busy || !month || month === "1000-01"}
            onClick={() => change(monthAt(month, -1))}
          >
            <ChevronLeft />
          </button>
          <label>
            {month ? month.replace("-", " 年 ") + " 月" : "選擇月份"}
            <input
              aria-label="月份"
              type="month"
              disabled={busy}
              min="1000-01"
              max="9999-12"
              value={month}
              onChange={(e) => change(e.target.value)}
            />
          </label>
          <button
            aria-label="下個月"
            disabled={busy || !month || month === "9999-12"}
            onClick={() => change(monthAt(month, 1))}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      {notice && <p role="alert">{notice}</p>}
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
        <Fragment key={props.d.month}>
          {data?.issues.length ? (
            <details className="finWarning">
              <summary>部分資料不完整 · {data.issues.length} 個來源</summary>
              {data.issues.join("、")}
            </details>
          ) : null}
          {tab === 0 ? (
            <Overview
              key={sub}
              showAlerts={sub === 1 && book?.month === stats?.now}
              unread={unread.length}
              onRead={markAlertsRead}
              {...props}
              payments={payments}
              transactions={() => go(1, 1)}
              go={(i) => go(i, i === 3 ? 1 : 0)}
            />
          ) : tab === 1 ? (
            <Analysis
              showSearch={sub === 1}
              setSearch={(v) => go(1, v ? 1 : 0)}
              {...props}
              s={detailed!}
            />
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
              section={sub}
              select={(value) => go(3, value)}
              submit={(m) => load(month, m)}
            />
          )}
          {journalMode && !hidden && props.d.journal && (
            <Journal
              d={props.d}
              panel={panel}
              setPanel={setPanel}
              submit={(m) => load(month, m)}
            />
          )}
          {edit && !hidden && (
            <Editor
              edit={edit}
              d={props.d}
              close={() => setEdit(undefined)}
              submit={(m) => load(month, m)}
            />
          )}
        </Fragment>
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
                    ? status === "Google 授權中…"
                      ? "請在 Google 視窗選擇本人帳號。"
                      : status === "儲存中…"
                        ? "正在更新帳本，請勿重複送出。"
                        : status === "檢查 Google 連線中…"
                          ? "這項檢查不會讀寫帳本。"
                          : "正在讀取試算表並整理月份資料。"
                    : journalMode
                      ? "使用本人 Google 帳號登入。Google 會要求電子郵件及所有試算表的讀寫權限。財務中心只操作指定帳本與財務設定表。"
                      : liveLedger
                        ? "使用本人 Google 帳號登入。Google 會要求電子郵件及所有試算表的唯讀權限。"
                        : "請使用 Google 測試帳號登入。授權範圍包含電子郵件及所有試算表的唯讀權限。"}
          </p>
          {configured && !busy && (
            <Button
              variant="primary"
              disabled={!month || sdk === "loading"}
              onClick={() => connectGoogle()}
            >
              <Link2 />
              {expired ? "重新授權" : sdk === "failed" ? "重試載入" : "連線"}
            </Button>
          )}
          {configured && journalMode && !busy && sdk === "ready" && (
            <button className="finCheck" onClick={() => connectGoogle(true)}>
              檢查 Google 連線
            </button>
          )}
        </section>
      )}
      <p className="finSafety">
        {sandbox ? "模擬資料" : journalMode ? "與秘書長共用帳本" : "唯讀"} ·
        使用後可手動鎖定
      </p>
      {connected && (
        <button className="mx-auto" onClick={() => lock("尚未連線", true)}>
          <Unplug />
          中斷連線並清除畫面資料
        </button>
      )}
    </div>
  );
}
