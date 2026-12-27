import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Link2, RefreshCw, Wallet, Unplug } from "lucide-react";
import { Button, Sheet } from "../ui";
import { configured, loadMonth, message, type Snapshot } from "./client";
function today() {
  const date = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
  }).format(new Date());
  return date.slice(0, 7);
}
export function Finance({ home }: { home: () => void }) {
  const [month, select] = useState(today);
  const [dialog, open] = useState(false);
  const [status, set] = useState(configured ? "尚未連線" : "尚未設定連線");
  const [data, show] = useState<Snapshot | null>(null);
  const active = useRef<AbortController | null>(null);
  const token = useRef("");
  function cancel() {
    active.current?.abort();
    active.current = null;
    token.current = "";
  }
  function clear() {
    cancel();
    show(null);
    open(false);
    set("尚未連線");
  }
  useEffect(() => {
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("pagehide", clear);
      cancel();
    };
  }, []);
  async function load(value: string, key: string) {
    cancel();
    show(null);
    open(false);
    if (!key || !/^\d{4}-\d\d$/.test(value)) {
      set("尚未連線");
      return;
    }
    const request = new AbortController();
    active.current = request;
    token.current = key;
    set("載入中…");
    try {
      const reply = await loadMonth(value, key, request.signal);
      if (active.current !== request) return;
      show(reply.data);
      set(reply.data ? "已連線" : "該月無資料");
    } catch (error) {
      if (active.current !== request) return;
      cancel();
      set(message(error));
    }
  }
  const busy = status === "載入中…";
  const connected = !!token.current;
  const total = data?.limits.find((l) => l.category === "");
  return (
    <div className="fit finance" style={{ maxWidth: 680 }}>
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
      <h1>財務中心</h1>
      <section className="panel p-5">
        <div className="bar flex-wrap">
          <h2 className="flex items-center gap-2">
            <Wallet color="var(--accent)" />
            每月預算
          </h2>
          <label className="flex items-center gap-3">
            月份
            <input
              type="month"
              min="1000-01"
              max="9999-12"
              value={month}
              onChange={(e) => {
                const v = e.target.value;
                select(v);
                if (configured) void load(v, token.current);
              }}
            />
          </label>
        </div>
        {data ? (
          <dl>
            {[
              { category: "本月出勤", value: data.days + " 天" },
              {
                category: "總預算",
                value: total ? money(total.amount) : "未設定",
              },
              ...data.limits
                .filter((x) => x.category)
                .map((x) => ({
                  category: x.category + " 額度",
                  value: money(x.amount),
                })),
            ].map(({ category, value }) => (
              <div
                key={category}
                className="bar py-4 border-t border-[var(--line)]"
              >
                <dt>{category}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>
            {!configured
              ? "請先設定財務專用服務，再連線查看出勤與預算。"
              : busy
                ? "正在核對出勤與預算…"
                : connected
                  ? "找不到出勤紀錄，請選擇其他月份。"
                  : "選擇月份，使用財務讀取金鑰連線。"}
          </p>
        )}
      </section>
      <p>僅供本次查詢。離開財務中心或重新整理後，需重新連線。</p>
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
function money(amount: number) {
  return "NT$ " + amount.toLocaleString("zh-TW");
}
