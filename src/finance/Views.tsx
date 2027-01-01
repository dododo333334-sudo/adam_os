import { match, type Receipt } from "./review";
import { editable } from "./client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChartPie,
  Target,
  Wallet,
  ChevronRight,
  Plus,
  CalendarDays,
  ListFilter,
  TrendingUp,
  Landmark,
  Bell,
  Pencil,
  Repeat2,
  ReceiptText,
  Scale,
} from "lucide-react";
import { Button, Sheet } from "../ui";

import { cardReminders } from "./portfolio";
import type { Dashboard, Entry, Cap, Goal, Fixed, Mutation } from "./client";
import { budget, categoryKey, colors, group, sum, type Stats } from "./metrics";
export type Edit =
  | { type: "goal"; goal?: Goal }
  | { type: "cap"; cap?: Cap; category?: string }
  | { type: "fixed"; fixed: Fixed };
export type Props = {
  s: Stats;
  d: Dashboard;
  money: (amount?: number | null) => string;
  hidden: boolean;
  edit: (e: Edit) => void;
  go: (i: number) => void;
  openEntry?: (row: Entry) => void;
};
const percent = (rate: number | null) =>
  rate === null ? "—" : +(rate * 100).toFixed(1) + "%";
export function Card({
  title,
  icon,
  action,
  children,
  extra = "",
}: {
  title: string;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  extra?: string;
}) {
  return (
    <section className={"panel fc " + extra}>
      <div className="bar">
        <h2>
          {icon}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Fold({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <details className="panel finFold">
      <summary>
        {label}
        <ChevronRight size={18} />
      </summary>
      {children}
    </details>
  );
}
export function Meter({
  rate,
  color,
}: {
  rate: number | null;
  color?: string;
}) {
  return (
    <div className="fMeter">
      <i
        style={{
          width: Math.max(0, Math.min(100, (rate ?? 0) * 100)) + "%",
          background: rate !== null && rate > 1 ? "#e46767" : color,
        }}
      />
    </div>
  );
}
export function Transactions({
  openEntry,
  budgetView = false,
  rows,
  money,
}: {
  rows: Entry[];
  budgetView?: boolean;
  openEntry?: Props["openEntry"];
  money: Props["money"];
}) {
  return (
    <>
      {rows.map((r, i) => (
        <details key={i + "-" + r.time} className="fTx">
          <summary>
            <span>
              {r.item}
              <small>
                {r.day.slice(5).replace("-", "/")} ·{" "}
                {budgetView
                  ? r.impact === null
                    ? "待確認"
                    : r.impact === 0
                      ? "未計入"
                      : "計入 " + money(r.impact)
                  : r.category}
              </small>
            </span>
            <b className={r.kind === "收入" ? "fIncome" : ""}>
              {r.kind === "收入" ? "+ " : r.kind === "支出" ? "− " : "↔ "}
              {money(r.amount)}
            </b>
          </summary>
          <p>
            {r.account} · {r.kind} · 預算影響{" "}
            {r.impact === null ? "待確認" : money(r.impact)}
            {r.budgetDelta !== undefined && (
              <> · 總額調整 {money(r.budgetDelta)}</>
            )}
          </p>
          {openEntry &&
            (r.editor ? (
              <button onClick={() => openEntry(r)}>
                <Pencil />
                編輯明細
              </button>
            ) : (
              <small>請先核對重複紀錄、公式或轉帳配對</small>
            ))}
        </details>
      ))}
    </>
  );
}
function Asset({ d, s, money }: Props) {
  const [index, pick] = useState(11);
  const values = s.history
    .map((h) => d.assets?.find((x) => x.month === h.month))
    .reverse();
  const numbers = values.flatMap((x) => (x?.net == null ? [] : [x.net]));
  const min = Math.min(...numbers),
    span = Math.max(1, Math.max(...numbers) - min);
  const at = (i: number) =>
    [i * 28 + 6, 72 - (60 * ((values[i]?.net ?? min) - min)) / span].join(",");
  const item = values[index];
  return (
    <section className="fAsset">
      <div className="bar">
        <span>
          <Landmark />
          淨資產
        </span>
        <span>可動用資金</span>
      </div>
      <div className="bar">
        <strong>{money(item?.net)}</strong>
        <b>{money(item?.available)}</b>
      </div>
      {numbers.length ? (
        <>
          <details
            className="assetHistory"
            onToggle={(e) => {
              if (!e.currentTarget.open) pick(11);
            }}
          >
            <summary>
              <TrendingUp size={16} />近 12 個月趨勢
              <ChevronRight size={16} />
            </summary>
            <div className="fSpark">
              <svg viewBox="0 0 320 84" preserveAspectRatio="none" aria-hidden>
                <defs>
                  <linearGradient id="assetFade" x2="0" y2="1">
                    <stop stopColor="#64efc8" stopOpacity=".45" />
                    <stop offset="1" stopColor="#64efc8" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {values.map(
                  (x, i) =>
                    x?.net != null && (
                      <g key={i}>
                        {i > 0 && values[i - 1]?.net != null && (
                          <>
                            <polygon
                              points={
                                at(i - 1) +
                                " " +
                                at(i) +
                                " " +
                                (i * 28 + 6) +
                                ",84 " +
                                (i * 28 - 22) +
                                ",84"
                              }
                              fill="url(#assetFade)"
                            />
                            <polyline
                              points={at(i - 1) + " " + at(i)}
                              stroke="#8af3d3"
                              strokeWidth="2.6"
                              strokeLinecap="round"
                            />
                          </>
                        )}
                        <circle
                          cx={i * 28 + 6}
                          cy={at(i).split(",")[1]}
                          r={index === i ? 4 : 2}
                          fill="white"
                        />
                      </g>
                    ),
                )}
              </svg>
              {s.history
                .slice()
                .reverse()
                .map((x, i) => (
                  <button
                    key={x.month}
                    aria-label={x.month + " 資產"}
                    aria-pressed={index === i}
                    onClick={() => pick(i)}
                  >
                    {+x.month.slice(-2)}
                  </button>
                ))}
            </div>
            <div className="bar">
              <span>點月份查看</span>
              <span>
                {s.history[11 - index].month} ·{" "}
                {numbers.length === 12 && item?.available != null
                  ? "新台幣"
                  : "部分資料不足"}
              </span>
            </div>
          </details>
        </>
      ) : (
        <div className="mt-3">資產趨勢資料不足</div>
      )}
    </section>
  );
}
function Goals({ p, full = false }: { p: Props; full?: boolean }) {
  const { d, money, hidden, edit, go } = p;
  const active = d.goals?.filter((g) => !g.archived);
  return (
    <Card
      icon={<Target />}
      title="財務目標"
      action={
        full ? (
          <button
            hidden={!editable}
            disabled={!editable || hidden || !active}
            onClick={() => edit({ type: "goal" })}
          >
            <Plus />
            新增目標
          </button>
        ) : (
          <button onClick={() => go(2)}>
            查看
            <ChevronRight />
          </button>
        )
      }
    >
      <small>目前進度 · 不隨查詢月份回溯</small>
      {!active ? (
        <p>目標未連線</p>
      ) : !active.length ? (
        <p>尚未建立目標</p>
      ) : (
        active.slice(0, full ? undefined : 2).map((g) => {
          const saved = g.account
            ? d.accounts?.find((a) => a.name === g.account)?.balance
            : g.saved;
          const value = saved == null ? null : Math.max(0, saved) + g.paid;
          const rate = value === null ? null : value / g.target;
          return (
            <div className="fBlock" key={g.id}>
              <div className="bar">
                <b>{g.name}</b>
                <span>{percent(rate)}</span>
                {full && (
                  <button
                    aria-label={"編輯" + g.name}
                    hidden={!editable}
                    disabled={!editable || hidden}
                    onClick={() => edit({ type: "goal", goal: g })}
                  >
                    <Pencil />
                  </button>
                )}
              </div>
              <Meter rate={rate} color="#8a7ada" />
              <div className="bar">
                <small>
                  {money(value)} / {money(g.target)}
                </small>
                <small>{g.date || "未設期限"}</small>
              </div>
              {full && (
                <small>
                  {g.account || "手動累積"} · 已付款 {money(g.paid)}
                </small>
              )}
            </div>
          );
        })
      )}
      {full && d.goals?.some((g) => g.archived) && (
        <details>
          <summary>已封存</summary>
          {d.goals
            .filter((g) => g.archived)
            .map((g) => (
              <p key={g.id}>{g.name}</p>
            ))}
        </details>
      )}
    </Card>
  );
}
// Show the saved allowance without reporting unknown attendance as zero.
function allowance(cap: Cap | undefined, result: ReturnType<typeof budget>) {
  if (!cap || result.amount !== null || !cap.daily) return null;
  return cap.base + cap.adjustment + result.delta;
}

function Summary({ p, full = false }: { p: Props; full?: boolean }) {
  const { s, money, hidden, edit, go, d } = p;
  const { total: t, config } = s;
  const cap = config.limits.find((l) => !l.category);
  const pendingBase = allowance(cap, t);
  return (
    <Card
      icon={<Wallet />}
      title={
        full
          ? "總預算"
          : t.left === null
            ? "本月預算"
            : t.left < 0
              ? "本月超支"
              : s.now === d.month
                ? "本月還能花"
                : "剩餘預算"
      }
      extra={full ? "fTint" : ""}
      action={
        full ? (
          <button
            hidden={!editable}
            disabled={
              !editable ||
              hidden ||
              d.issues.some((i) => i.startsWith("預算設定"))
            }
            onClick={() => edit({ type: "cap", cap, category: "" })}
          >
            <Pencil />
            編輯
          </button>
        ) : (
          <button onClick={() => go(2)}>
            詳情
            <ChevronRight />
          </button>
        )
      }
    >
      <div className="bar mt-2">
        <strong className="fBig">
          {pendingBase !== null && "額度 "}
          {t.left === null
            ? money(t.amount ?? pendingBase)
            : money(Math.abs(t.left))}
        </strong>
        <b>
          {pendingBase !== null
            ? null
            : !full &&
                t.perDay !== null &&
                d.month === s.now &&
                t.left !== null &&
                t.left >= 0
              ? "每天 " + money(t.perDay)
              : (full
                  ? (t.left === null ? "額度" : t.left < 0 ? "超支" : "剩餘") +
                    " · "
                  : "") +
                (t.pending.length ? "已確認 " : "已用 ") +
                percent(t.rate)}
        </b>
      </div>
      <Meter rate={t.rate} />
      <div className="bar">
        <small>
          已用 {t.used === null && t.pending.length ? "待確認" : money(t.used)}
        </small>
        {pendingBase === null && (
          <small>
            額度 <span>{money(t.amount)}</span>
          </small>
        )}
      </div>
      {t.pending.length > 0 && (
        <small>另有 {t.pending.length} 筆待確認，尚未計入已用金額。</small>
      )}
      {full && (
        <>
          <div className="fPair">
            <div>
              每日可用<b>{s.now === d.month ? money(t.perDay) : "非當月"}</b>
            </div>
            <div>
              月底預估支出<b>{money(t.forecast)}</b>
            </div>
          </div>
          {cap && (
            <details>
              <summary>預算怎麼算</summary>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <small>基本額 {money(cap.base)}</small>
                <small>每出勤日 {money(cap.daily)}</small>
                <small>本月調整 {money(cap.adjustment)}</small>
                {t.delta !== 0 && <small>帳本調整 {money(t.delta)}</small>}
              </div>
            </details>
          )}
        </>
      )}
      {full && (
        <div className="bar fFoot">
          <small>實際出勤</small>
          <span>{config.days === null ? "缺少資料" : config.days + " 天"}</span>
        </div>
      )}{" "}
    </Card>
  );
}
export function financeTasks(d: Dashboard, s: Stats, payments: Receipt[]) {
  const pending = payments.filter(
    (x) =>
      x.day.startsWith(d.month) &&
      match(x, payments, d.transactions ?? []) !== "已核對",
  ).length;
  const cards =
    d.month === s.now
      ? cardReminders(d.portfolio, d.accounts, undefined, d.transactions)
      : [];
  const alerts = s.alerts.length + s.suggestions.length;
  return { pending, cards, alerts };
}

export function Overview(
  p: Props & {
    payments: Receipt[];
    transactions: () => void;
    showAlerts: boolean;
    unread: number;
    onRead: () => void;
  },
) {
  const { s, money, go, d } = p;
  const c = s.current;
  const panel = useRef<HTMLDetailsElement>(null);
  const [expanded, setExpanded] = useState(p.showAlerts);
  useEffect(() => {
    if (!p.showAlerts || !panel.current) return;
    panel.current.scrollIntoView({ block: "center" });
    panel.current.querySelector("summary")?.focus({ preventScroll: true });
  }, [p.showAlerts]);
  useEffect(() => {
    if (expanded && !p.hidden && p.unread) p.onRead();
  }, [expanded, p.hidden, p.unread, p.onRead]);
  const { pending, cards, alerts } = financeTasks(d, s, p.payments);
  const showPanel = expanded || p.showAlerts || p.unread > 0;
  return (
    <div className="fGrid finHome">
      <div className="fStack">
        <Asset {...p} />
        <Summary p={p} />
        <section className="panel finCash">
          <div className="fTiles">
            {(
              [
                ["收入", c.income, ArrowDownLeft],
                ["支出", c.spent, ArrowUpRight],
                ["結餘", c.net, Scale],
              ] as const
            ).map(([name, n, Icon]) => (
              <div className="panel" key={String(name)}>
                <span>
                  <Icon />
                  {name}
                </span>
                <b>
                  {money(c.rows.length ? Number(n) : null).replace("NT$ ", "$")}
                </b>
              </div>
            ))}
          </div>
          <div className="bar fSavings">
            <span>本月儲蓄率</span>
            <b>{percent(c.rate)}</b>
          </div>
        </section>
        <Fold label="財務目標與進度">
          <Goals p={p} />
        </Fold>
      </div>
      <div className="fStack">
        {(pending > 0 || cards.length > 0 || showPanel) && (
          <section className="panel finTasks">
            <h2>
              <Bell />
              待處理
            </h2>
            {cards.map((msg) => (
              <button key={msg} onClick={() => go(3)}>
                {msg}
                <ChevronRight />
              </button>
            ))}
            {pending > 0 && (
              <button onClick={() => go(4)}>
                待核對付款<b>{pending} 筆</b>
                <ChevronRight />
              </button>
            )}
            {showPanel && (
              <details
                ref={panel}
                open={expanded}
                onToggle={(event) => setExpanded(event.currentTarget.open)}
              >
                <summary>
                  消費提醒<b>{p.unread ? p.unread + " 項" : alerts ? "已讀" : "無提醒"}</b>
                  <ChevronRight size={18} />
                </summary>
                {s.alerts.map((msg) => (
                  <p key={msg}>{msg}</p>
                ))}
                {s.suggestions.map((x) => (
                  <p key={x.category + x.item}>{x.item} · 疑似固定支出</p>
                ))}
                <button onClick={() => go(1)}>
                  檢視消費分析
                  <ChevronRight />
                </button>
              </details>
            )}
          </section>
        )}
        <Card
          title="近期交易"
          icon={<ReceiptText />}
          action={
            <button onClick={p.transactions}>
              全部
              <ChevronRight />
            </button>
          }
        >
          {c.rows.length ? (
            <Transactions
              openEntry={p.openEntry}
              rows={c.rows.slice(0, 5)}
              money={money}
            />
          ) : (
            <p>{d.transactions ? "該月無交易" : "明細未連線"}</p>
          )}
        </Card>
      </div>
    </div>
  );
}
function Ring({
  p,
  category,
  pick,
}: {
  p: Props;
  category: string;
  pick: (v: string) => void;
}) {
  const [segment, focus] = useState("");
  const expenses = p.s.current.expenses.filter(
    (t) => !category || t.category === category,
  );
  const groups = group(expenses, (t) =>
    category ? t.item : t.category,
  ).filter((g) => g.amount > 0);
  const total = sum(expenses);
  const choose = (name: string) =>
    category ? focus(segment === name ? "" : name) : pick(name);
  let offset = 0;
  return (
    <Card
      title={category || "消費分布"}
      icon={<ChartPie />}
      action={
        category ? (
          <button
            onClick={() => {
              pick("");
              focus("");
            }}
          >
            所有分類
          </button>
        ) : (
          <small>點選分類看項目</small>
        )
      }
    >
      {!total ? (
        <p>支出資料不足</p>
      ) : (
        <>
          <div className="fRing">
            <svg viewBox="0 0 160 160" aria-label="消費圓環圖">
              {groups.map((g, i) => {
                const length = (g.amount / total) * 100,
                  start = offset;
                offset += length;
                return (
                  <circle
                    key={g.name}
                    cx="80"
                    cy="80"
                    r="67"
                    pathLength="100"
                    fill="none"
                    stroke={colors[i % colors.length]}
                    strokeWidth={segment === g.name ? 22 : 17}
                    strokeDasharray={
                      Math.max(length - 0.45, length * 0.88) + " 100"
                    }
                    strokeDashoffset={-start}
                    transform="rotate(-90 80 80)"
                    onClick={() => choose(g.name)}
                  />
                );
              })}
            </svg>
            <div>
              <small>{segment || "本月支出"}</small>
              <b>
                {p.money(
                  groups.find((g) => g.name === segment)?.amount ?? total,
                )}
              </b>
            </div>
          </div>
          {groups.map((g, i) => (
            <button
              key={g.name}
              className="fLegend"
              onClick={() => choose(g.name)}
            >
              <i style={{ background: colors[i % colors.length] }} />
              {g.name}
              <small>{percent(g.amount / total)}</small>
              <b>{p.money(g.amount)}</b>
              <ChevronRight />
            </button>
          ))}
          {segment && (
            <Transactions
              rows={groups.find((g) => g.name === segment)?.list || []}
              money={p.money}
            />
          )}
        </>
      )}
    </Card>
  );
}
function Trends({ p }: { p: Props }) {
  const [index, pick] = useState(0);
  const { s, money } = p;
  const values = s.history.slice(0, 6);
  const max = Math.max(
    1,
    ...values.flatMap((x) => [x.income, x.spent, Math.abs(x.net)]),
  );
  const current = values[index];
  return (
    <Card
      title="收支與儲蓄"
      icon={<TrendingUp />}
      action={<small>近六個月</small>}
    >
      <div className="fBars">
        {values
          .slice()
          .reverse()
          .map((h, i) => (
            <button
              key={h.month}
              aria-pressed={5 - i === index}
              onClick={() => pick(5 - i)}
            >
              {h.rows.length ? (
                <div>
                  {[h.income, h.spent, h.net].map((v, j) => (
                    <i
                      key={j}
                      style={{
                        height: (Math.abs(v) / max) * 75 + "px",
                        background:
                          v < 0
                            ? "#db5267"
                            : [colors[0], colors[2], colors[1]][j],
                      }}
                    />
                  ))}
                </div>
              ) : (
                "—"
              )}
              {+h.month.slice(-2)} 月
            </button>
          ))}
      </div>
      <div className="fPair">
        {["收入", "支出", "結餘"].map((k, i) => (
          <div key={k}>
            <span style={{ color: [colors[0], colors[2], colors[1]][i] }}>
              ●{" "}
            </span>
            {k}
            <b>
              {money(
                current.rows.length
                  ? [current.income, current.spent, current.net][i]
                  : null,
              )}
            </b>
          </div>
        ))}
      </div>
      <small>
        {current.month} 儲蓄率 {percent(current.rate)} · 紅柱為負結餘
      </small>
      <h3>支出比較</h3>
      {["上月同期", "去年同期", "近六個月平均", "近六個月同期平均"].map(
        (name, i) => {
          const v = s.comparisons[i],
            diff =
              v === null || !s.current.rows.length ? null : s.current.spent - v;
          return (
            <div key={name} className="bar fFoot">
              <span>
                {name}
                <small>{money(v)}</small>
              </span>
              <b>{diff === null ? "—" : (diff > 0 ? "+" : "") + money(diff)}</b>
            </div>
          );
        },
      )}
    </Card>
  );
}
function Calendar({
  p,
  day,
  setDay,
}: {
  p: Props;
  day: string;
  setDay: (v: string) => void;
}) {
  const { s, d, money } = p;
  const days = Array.from(
    { length: s.days },
    (_, i) => d.month + "-" + String(i + 1).padStart(2, "0"),
  );
  const values = days.map((date) =>
    sum(s.current.expenses.filter((t) => t.day === date)),
  );
  const peak = Math.max(1, ...values);
  return (
    <Card
      title="消費月曆"
      icon={<CalendarDays />}
      action={<small>顏色越深支出越高</small>}
    >
      {!s.current.rows.length ? (
        <p>資料不足</p>
      ) : (
        <>
          <div className="fCalendar">
            {"日一二三四五六".split("").map((x) => (
              <small key={x}>{x}</small>
            ))}
            {days.map((date, i) => (
              <button
                key={date}
                aria-label={date + " " + money(values[i])}
                aria-pressed={day === date}
                style={{
                  gridColumnStart: i
                    ? undefined
                    : new Date(date).getUTCDay() + 1,
                  background: values[i]
                    ? "color-mix(in srgb,var(--accent) " +
                      (9 + (values[i] / peak) * 35) +
                      "%,var(--card))"
                    : undefined,
                }}
                onClick={() => setDay(day === date ? "" : date)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <p>
            {day
              ? day +
                " · " +
                money(values[days.indexOf(day)]) +
                "，再點一次取消"
              : "點日期篩選下方交易"}
          </p>
        </>
      )}
    </Card>
  );
}
export function Analysis(
  p: Props & { showSearch: boolean; setSearch: (v: boolean) => void },
) {
  const { showSearch, setSearch } = p;
  const { s, d, edit, hidden, money } = p;
  const [category, pick] = useState(""),
    [day, setDay] = useState(""),
    [q, search] = useState(""),
    [account, choose] = useState(""),
    [kind, filter] = useState(""),
    [count, more] = useState(20);
  const rows = s.current.rows;
  const found = rows.filter(
    (t) =>
      (!day || t.day === day) &&
      (!category || t.category === category) &&
      (!kind || kind === t.kind) &&
      (!account || t.account === account) &&
      [t.item, t.category, t.account]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  return (
    <>
      <div className="pfTabs" role="group" aria-label="分析內容">
        <button aria-pressed={!showSearch} onClick={() => setSearch(false)}>
          消費概況
        </button>
        <button aria-pressed={showSearch} onClick={() => setSearch(true)}>
          交易查詢
        </button>
      </div>
      {!showSearch ? (
        <div className="fGrid">
          <div className="fStack">
            <Ring key={category} p={p} category={category} pick={pick} />
            {category && (
              <button onClick={() => setSearch(true)}>
                查看「{category}」交易
                <ChevronRight />
              </button>
            )}
          </div>
          <div className="fStack">
            <Card title="固定支出" icon={<Repeat2 />}>
              {!d.fixed ? (
                <p>固定支出未連線</p>
              ) : (
                <>
                  {d.fixed.map((x) => (
                    <div className="bar fFoot" key={x.id}>
                      {x.item}
                      <b>{money(x.amount)} · 已確認</b>
                    </div>
                  ))}
                  {s.suggestions.map((x) => (
                    <div className="bar" key={x.category + x.item}>
                      <span>
                        {x.item}
                        <small>{money(x.amount)} · 疑似每月扣款</small>
                      </span>
                      <button
                        hidden={!editable}
                        disabled={!editable || hidden}
                        onClick={() => edit({ type: "fixed", fixed: x })}
                      >
                        確認建立
                      </button>
                    </div>
                  ))}
                  {!d.fixed.length && !s.suggestions.length && (
                    <p>沒有可確認的固定支出</p>
                  )}
                </>
              )}
            </Card>
            <Card title="消費提醒" icon={<Bell />}>
              {s.alerts.length ? (
                s.alerts.map((x) => <p key={x}>{x}</p>)
              ) : (
                <p>{rows.length ? "未發現異常" : "資料不足"}</p>
              )}
            </Card>

            <Fold label="收支與儲蓄趨勢">
              <Trends p={p} />
            </Fold>
          </div>
        </div>
      ) : (
        <div className="fGrid">
          <Fold label={day ? "篩選日期 · " + day : "按日期查看"}>
            <Calendar p={p} day={day} setDay={setDay} />
          </Fold>
          <Card
            title={"交易 · " + found.length + " 筆"}
            icon={<ListFilter />}
            action={
              <button
                onClick={() => {
                  setDay("");
                  pick("");
                  choose("");
                  filter("");
                  search("");
                }}
              >
                清除篩選
              </button>
            }
          >
            <input
              type="search"
              placeholder="搜尋項目、分類或帳戶"
              aria-label="搜尋交易"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            <details>
              <summary>
                {category || kind || account
                  ? [category, kind, account].filter(Boolean).join(" · ")
                  : "更多篩選"}
              </summary>
              <div className="flex gap-1">
                {(["category", "kind", "account"] as const).map((k, i) => (
                  <select
                    key={k}
                    aria-label={["分類", "收支", "帳戶"][i]}
                    value={[category, kind, account][i]}
                    onChange={(e) => [pick, filter, choose][i](e.target.value)}
                  >
                    <option value="">全部{["分類", "收支", "帳戶"][i]}</option>
                    {[...new Set(rows.map((t) => t[k]))].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                ))}
              </div>
            </details>
            {day && <p>{day}</p>}
            <Transactions
              openEntry={p.openEntry}
              rows={found.slice(0, count)}
              money={money}
            />
            {!found.length && (
              <p>{d.transactions ? "查無交易" : "明細未連線"}</p>
            )}
            {found.length > count && (
              <button onClick={() => more(count + 20)}>載入更多</button>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
function BudgetRows({
  items,
  spent,
  t,
  money,
  openEntry,
}: Stats["categories"][number] & Pick<Props, "money" | "openEntry">) {
  const [expanded, expand] = useState(false);
  return (
    <details
      className="budgetRows"
      onToggle={(event) => expand(event.currentTarget.open)}
    >
      <summary>
        實際支出 {money(spent)} · {items.length} 筆明細
      </summary>
      {t.pending.length > 0 && (
        <p>待確認的交易暫不計入已用金額。展開交易可查看預算影響。</p>
      )}
      {expanded && (
        <Transactions
          rows={[...items].sort(
            (a, b) => Number(b.impact === null) - Number(a.impact === null),
          )}
          money={money}
          openEntry={openEntry}
          budgetView
        />
      )}
    </details>
  );
}
export function Planning(p: Props) {
  const { s, d, edit, hidden, money } = p;
  const locked = hidden || d.issues.some((x) => x.startsWith("預算設定"));
  return (
    <div className="fGrid">
      <div className="fStack">
        <Summary p={p} full />
        <Card
          title="分類預算"
          icon={<ChartPie />}
          action={
            <button
              hidden={!editable}
              disabled={!editable || locked}
              onClick={() => edit({ type: "cap" })}
            >
              <Plus />
              新增分類
            </button>
          }
        >
          {!s.categories.length && (
            <p>{d.transactions ? "尚未設定分類預算" : "明細未連線"}</p>
          )}
          {s.categories.map((group, i) => {
            const { name, cap, t, items } = group;
            const pendingBase = allowance(cap, t);
            return (
              <div key={name} className="fBlock">
                <div className="bar">
                  <b>{name}</b>
                  <span>
                    {cap ? (
                      <strong>額度 {money(t.amount ?? pendingBase)}</strong>
                    ) : (
                      "未設定"
                    )}
                  </span>
                  <button
                    aria-label={"編輯" + name}
                    hidden={!editable}
                    disabled={!editable || locked}
                    onClick={() => edit({ type: "cap", category: name, cap })}
                  >
                    <Pencil />
                  </button>
                </div>
                {cap && (
                  <Meter rate={t.rate} color={colors[i % colors.length]} />
                )}
                <div className="bar">
                  <small>
                    已用{" "}
                    {t.used === null && t.pending.length
                      ? "待確認"
                      : money(t.used)}
                    {t.rate !== null && <> · {percent(t.rate)}</>}
                  </small>
                  {t.pending.length > 0 ? (
                    <small>{t.pending.length} 筆待確認</small>
                  ) : (
                    t.left !== null && (
                      <small>
                        {t.left < 0 ? "超支" : "剩餘"} {money(Math.abs(t.left))}
                      </small>
                    )
                  )}
                </div>
                {items.length > 0 && (
                  <BudgetRows
                    {...group}
                    money={money}
                    openEntry={p.openEntry}
                  />
                )}
              </div>
            );
          })}
        </Card>
      </div>
      <div className="fStack">
        <Goals p={p} full />
        <Fold label="歷史預算比較">
          <Card title="歷史預算比較" icon={<CalendarDays />}>
            <small>月份 · 已用 / 額度 · 使用率</small>
            {d.months.map((m, i) => {
              const cap = m.limits.find((l) => !l.category);
              const b = budget(cap, s.history[i].rows);
              const pendingBase = allowance(cap, b);
              return (
                <div key={m.month} className="fBlock">
                  <div className="bar">
                    <span>{m.month}</span>
                    <small>
                      {b.pending.length > 0 ? "暫計 " : ""}
                      {b.pending.length && b.used === null
                        ? "待確認"
                        : money(b.used)}{" "}
                      / {money(b.amount ?? pendingBase)}
                    </small>
                    <b>{percent(b.rate)}</b>
                  </div>
                  {b.rate !== null && <Meter rate={b.rate} />}
                </div>
              );
            })}
          </Card>
        </Fold>
      </div>
    </div>
  );
}
const uid = () => "r" + crypto.randomUUID();
export function Editor({
  edit,
  d,
  close,
  submit,
}: {
  edit: Edit;
  d: Dashboard;
  close: () => void;
  submit: (m: Mutation) => void;
}) {
  const g = edit.type === "goal" ? edit.goal : undefined,
    c = edit.type === "cap" ? edit.cap : undefined;
  const [account, set] = useState(g?.account || ""),
    [error, fail] = useState("");
  function number(label: string, name: string, value = 0, min = 0) {
    return (
      <label>
        {label}
        <input
          required
          name={name}
          type="number"
          min={min}
          max={1e12}
          defaultValue={value}
        />
      </label>
    );
  }
  return (
    <Sheet
      title={
        edit.type === "goal"
          ? g
            ? "編輯目標"
            : "新增目標"
          : edit.type === "fixed"
            ? "確認固定支出"
            : "編輯預算"
      }
      close={close}
    >
      <form
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const field = (name: string) => String(form.get(name) ?? "").trim();
          const int = (name: string) => Number(field(name));
          let m: Mutation;
          if (edit.type === "cap") {
            const category = edit.category ?? field("category");
            if (
              edit.category === undefined &&
              (!category ||
                d.months[0].limits.some(
                  (x) => categoryKey(x.category) === categoryKey(category),
                ))
            )
              return fail("請輸入尚未設定的分類。");
            m = {
              action: "saveBudget",
              rule: {
                id: uid(),
                scope: category ? "分類" : "總預算",
                category,
                expected: c?.revision ?? 0,
                base: int("base"),
                daily: int("daily"),
                adjustment: int("adjustment"),
              },
            };
          } else if (edit.type === "goal") {
            if (!field("name")) return fail("請填寫目標名稱。");
            if (
              account &&
              d.goals?.some(
                (x) => !x.archived && x.account === account && g?.id !== x.id,
              )
            )
              return fail("此帳戶已連動其他目標。");
            m = {
              action: "saveGoal",
              rule: {
                id: g?.id || uid(),
                request: uid(),
                expected: g?.revision ?? 0,
                data: {
                  name: field("name"),
                  target: int("target"),
                  paid: int("paid"),
                  account,
                  saved: account ? 0 : int("saved"),
                  date: field("date"),
                  archived: form.has("archive"),
                },
              },
            };
          } else
            m = {
              action: "confirmFixed",
              rule: {
                id: uid(),
                request: uid(),
                expected: 0,
                data: edit.fixed,
              },
            };
          if (
            g &&
            form.has("archive") &&
            !window.confirm(
              "確定封存「" + g.name + "」？封存後將停止追蹤，無法再編輯。",
            )
          )
            return;
          submit(m);
        }}
      >
        {edit.type === "cap" ? (
          <>
            <p>{d.month} 起沿用基本額與出勤加額，調整只適用本月。</p>
            {edit.category === undefined ? (
              <label>
                分類
                <input name="category" required maxLength={40} />
              </label>
            ) : (
              <b>{edit.category || "總預算"}</b>
            )}
            {number("基本額", "base", c?.base)}
            {number("每出勤日加額", "daily", c?.daily)}
            {number("單月調整（可負數）", "adjustment", c?.adjustment, -1e12)}
          </>
        ) : edit.type === "goal" ? (
          <>
            <label>
              目標名稱
              <input
                required
                name="name"
                defaultValue={g?.name}
                maxLength={100}
              />
            </label>
            {number("目標金額", "target", g?.target, 1)}
            <label>
              期限
              <input name="date" type="date" defaultValue={g?.date} />
            </label>
            <label>
              累積方式
              <select value={account} onChange={(e) => set(e.target.value)}>
                <option value="">手動累積</option>
                {[
                  ...new Set([
                    ...(d.accounts || []).map((a) => a.name),
                    ...(g?.account ? [g.account] : []),
                  ]),
                ].map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            {account ? (
              <small>採用該帳戶目前餘額，另加已付款。</small>
            ) : (
              number("目前已存（不含已付款）", "saved", g?.saved)
            )}
            {number("已付款累計", "paid", g?.paid)}
            {g && (
              <label className="flex gap-2">
                <input name="archive" type="checkbox" />
                封存此目標，停止追蹤
              </label>
            )}
          </>
        ) : (
          <p>
            {edit.fixed.category} · {edit.fixed.item}，每月 NT${" "}
            {edit.fixed.amount.toLocaleString()}。僅記錄規則，不會自動扣款。
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <Button className="w-full" variant="primary">
          確認儲存
        </Button>
      </form>
    </Sheet>
  );
}
