import { editable } from "./client";
import { useState } from "react";
import {
  Wallet,
  Landmark,
  Smartphone,
  CreditCard,
  SlidersHorizontal,
  Pencil,
  ChevronRight,
  Plus,
  AlertTriangle,
  ChartPie,
  HandCoins,
  House,
  Car,
  TrendingUp,
  History,
  ArrowDownToLine,
} from "lucide-react";
import { Sheet } from "../ui";
import { Card, Meter, Transactions, type Props } from "./Views";
import { AccountEditor, type Draft } from "./AccountEditor";
import {
  kinds,
  amortization,
  dueInfo,
  cardLedger,
  localDay,
  type Portfolio,
  type Update,
} from "./portfolio";
import { colors, monthAt } from "./metrics";
import "./accounts.css";

type Inputs = Props & {
  section: number;
  select: (n: number) => void;
  submit: (v: Update) => void;
};
type Pane = Props & { p: Portfolio; open: (x: Draft) => void };
const icons = [Landmark, Wallet, Smartphone, CreditCard];
const fmt = (n: number) => Math.round(n * 1000) / 10 + "%";
const sections = ["帳戶", "信用卡", "貸款", "資產歷史"];
export function Accounts(props: Inputs) {
  const { section, select, hidden, d, submit } = props;
  const [draft, open] = useState<Draft>();
  const p = d.portfolio;
  const Section = [Balances, Cards, Loans, HistoryPane][section];
  return (
    <div className="pf">
      <div className="pfTabs" role="group" aria-label="帳戶管理">
        {sections.map((t, i) => (
          <button
            key={t}
            aria-pressed={section === i}
            onClick={() => select(i)}
          >
            {t}
          </button>
        ))}
      </div>
      {!p ? (
        <p>帳戶管理尚未連線，請確認財務服務版本。</p>
      ) : (
        <>
          <Section {...props} p={p} open={open} />
          {draft && !hidden && (
            <AccountEditor
              draft={draft}
              p={p}
              d={d}
              submit={submit}
              close={() => open(undefined)}
            />
          )}
        </>
      )}
    </div>
  );
}
function Balances({ p, d, hidden, money, open, s }: Pane) {
  const [manage, setManage] = useState(false),
    [detail, view] = useState("");
  const rows = (d.accounts ?? []).map((a, i) => ({
    ...a,
    pref: p.saveAccount?.find((v) => v.name === a.name),
    rank: (i + 1) * 10,
  }));
  rows.sort((a, b) => (a.pref?.rank ?? a.rank) - (b.pref?.rank ?? b.rank));
  const ready =
    rows.length > 0 &&
    rows.every((a) => a.pref && (a.pref.kind === "信用卡" || a.balance >= 0));
  const list = rows.filter((a) => !a.pref?.hidden || manage);
  const groups = kinds.slice(0, 3).map((kind, i) => ({
    kind,
    color: colors[i],
    amount: rows
      .filter((a) => a.pref?.kind === kind)
      .reduce((sum, a) => sum + a.balance, 0),
  }));
  const total = groups.reduce((sum, a) => sum + a.amount, 0);
  const available = rows
    .filter((a) => a.pref?.liquid)
    .reduce((sum, a) => sum + a.balance, 0);
  let angle = 0;
  const stops = groups
    .map((g) => {
      const start = angle;
      angle += total ? (360 * g.amount) / total : 0;
      return g.color + " " + start + "deg " + angle + "deg";
    })
    .join(",");
  const tx = s.current.rows.filter((r) => r.account === detail);
  return (
    <div className="fGrid">
      <Card
        title="資產分布"
        icon={<ChartPie />}
        action={<small>目前餘額</small>}
      >
        {ready ? (
          <>
            <div className="pfNums">
              <div>
                流動資產合計<b>{money(total)}</b>
              </div>
              <div>
                可動用資金<b>{money(available)}</b>
              </div>
            </div>
            <details>
              <summary>查看資產分布</summary>{" "}
              <div className="pfDonut">
                <div
                  className="pfRing"
                  aria-hidden
                  style={{
                    background: total
                      ? "conic-gradient(" + stops + ")"
                      : "var(--line)",
                  }}
                >
                  <Wallet />
                </div>
                <div>
                  {groups.map((g) => (
                    <div className="pfLegend" key={g.kind}>
                      <i style={{ background: g.color }} />
                      {g.kind}
                      <b>{total ? fmt(g.amount / total) : "—"}</b>
                    </div>
                  ))}
                </div>
              </div>
            </details>{" "}
          </>
        ) : (
          <p>
            {!d.accounts || !p.saveAccount
              ? "帳戶或設定未連線。"
              : "請先分類所有帳戶並核對負餘額。"}
          </p>
        )}
      </Card>
      <Card
        title="我的帳戶"
        icon={<Wallet />}
        action={
          <button
            hidden={!editable}
            disabled={!editable || hidden || !p.saveAccount}
            aria-pressed={manage}
            onClick={() => setManage(!manage)}
          >
            <SlidersHorizontal />
            {manage ? "完成" : "管理"}
          </button>
        }
      >
        {list.map((a) => {
          const k = a.pref ? kinds.indexOf(a.pref.kind) : -1,
            I = icons[k] ?? Wallet;
          return (
            <button
              key={a.name}
              className="pfRow"
              onClick={() =>
                manage && !hidden
                  ? open({
                      action: "saveAccount",
                      name: a.name,
                      old: a.pref,
                      rank: a.rank,
                    })
                  : view(a.name)
              }
            >
              <i style={{ color: colors[k] }}>
                <I />
              </i>
              <span>
                {a.name}
                <small>
                  {a.pref?.kind ?? "待分類"}
                  {manage && " · 順位 " + (a.pref?.rank ?? a.rank)}
                  {a.pref?.hidden && " · 已隱藏"}
                </small>
              </span>
              <b>{money(a.balance)}</b>
              {manage ? <Pencil /> : <ChevronRight />}
            </button>
          );
        })}
        {!list.length && (
          <p>{rows.length ? "帳戶已隱藏，請點管理查看。" : "尚無可用帳戶。"}</p>
        )}
        <small>餘額取自原帳戶表，點選帳戶查看所選月份明細。</small>
      </Card>
      {detail && (
        <Sheet title={detail + " · " + d.month} close={() => view("")}>
          <div className="finance pfDetail">
            {tx.length ? (
              <Transactions rows={tx} money={money} />
            ) : (
              <p>{d.transactions ? "當月查無交易" : "明細未連線"}</p>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}
function Cards({ p, d, money, hidden, open }: Pane) {
  const cards = p.saveCard;
  return (
    <>
      <div className="bar pfTitle">
        <h2>
          <CreditCard />
          信用卡管理
        </h2>
        <button
          hidden={!editable}
          disabled={
            !editable || hidden || !cards || !p.saveAccount || !d.accounts
          }
          onClick={() => open({ action: "saveCard" })}
        >
          <Plus />
          新增卡片
        </button>
      </div>
      {p.saveAccount
        ?.filter(
          (a) =>
            a.kind === "信用卡" &&
            !a.hidden &&
            !cards?.some((c) => c.name === a.name),
        )
        .map((a) => {
          const rows = d.transactions?.filter(
            (r) =>
              r.account === a.name &&
              r.day.startsWith(d.month) &&
              r.kind !== "內部移轉",
          );
          return (
            <div key={a.id} className="panel pfInside mb-3">
              <details>
                <summary>
                  {a.name} · 當月明細 {rows?.length ?? "—"} 筆
                </summary>
                {rows && <Transactions rows={rows} money={money} />}
              </details>
              <p>新增卡片並設定結帳日後，即可預估帳單。</p>
            </div>
          );
        })}
      {!cards?.length && (
        <p>
          {cards
            ? p.saveAccount?.some((a) => a.kind === "信用卡")
              ? "請點「新增卡片」設定結帳日及額度。"
              : "請到「帳戶 → 管理」將原帳戶分類為信用卡，再新增卡片。"
            : "信用卡管理尚未連線。"}
        </p>
      )}
      <div className="fGrid">
        {cards?.map((c, i) => {
          const ledger = cardLedger(c, p.saveBill, d.transactions, d.month);
          const { bill: b, history, saved, latest, forecast } = ledger;
          const existing = p.saveBill?.find(
            (x) => x.card === c.id && x.month === d.month,
          );
          const hasStatement =
            !!saved || !!b?.billed || !!ledger.charges.length;
          const current = d.month === localDay().slice(0, 7);
          const bank = c.debit
            ? d.accounts?.find((a) => a.name === c.debit)
            : undefined;
          const due = b && dueInfo(b, bank?.balance);
          return (
            <article className="panel pfCard" key={c.id}>
              <div className={"pfPlastic tone" + (i % 3)}>
                <div className="bar">
                  <h2>
                    <CreditCard />
                    {c.name}
                  </h2>
                  <button
                    hidden={!editable}
                    disabled={!editable || hidden}
                    aria-label={"設定" + c.name}
                    onClick={() => open({ action: "saveCard", old: c })}
                  >
                    <Pencil />
                  </button>
                </div>
                <div className="bar">
                  <span>
                    {latest} 尚應繳{b && !saved ? " · 預估" : ""}
                  </span>
                  {current && hasStatement && due && (
                    <span className="pfBadge">{due.label}</span>
                  )}
                </div>
                <strong>
                  {hasStatement
                    ? money(due?.left)
                    : b
                      ? "尚未結帳"
                      : "資料不足"}
                </strong>
                <div className="bar">
                  <span>每月 {c.close} 日結帳</span>
                  <span>
                    {b ? "繳款期限 " + b.dueDate : "每月 " + c.due + " 日繳款"}
                  </span>
                </div>
              </div>
              <div className="pfInside">
                <details>
                  <summary>
                    本期帳單明細 ·{" "}
                    {saved ? "手動核對" : b ? "帳本預估" : "待核對"}
                  </summary>
                  <div className="pfNums">
                    <div>
                      本期應繳<b>{money(b?.billed)}</b>
                    </div>
                    <div>
                      已繳金額<b>{money(b?.paid)}</b>
                    </div>
                    <div>
                      未出帳<b>{money(b?.unbilled)}</b>
                    </div>
                  </div>
                </details>
                <div className="bar pfCredit">
                  <span>
                    未出帳 <b>{money(b?.unbilled)}</b>
                  </span>
                  <span>
                    剩餘額度 <b>{money(ledger.available)}</b>
                  </span>
                </div>
                {d.transactions ? (
                  <details className="pfLedger">
                    <summary>
                      刷卡明細 · {ledger.charges.length + ledger.pending.length}{" "}
                      筆
                    </summary>
                    <p>
                      {ledger.start} 結帳後至 {ledger.close}（含當日）
                    </p>
                    {forecast && (
                      <>
                        {ledger.broughtForward !== 0 && (
                          <div className="bar">
                            <span>前期結轉</span>
                            <b>{money(ledger.broughtForward)}</b>
                          </div>
                        )}
                        <div className="bar">
                          <span>本期消費扣除退款</span>
                          <b>{money(ledger.netCharges)}</b>
                        </div>
                      </>
                    )}
                    {ledger.charges.length ? (
                      <Transactions rows={ledger.charges} money={money} />
                    ) : (
                      <p>此期查無刷卡紀錄。</p>
                    )}
                    {ledger.pending.length > 0 && (
                      <>
                        <h3>未出帳 · 截至 {ledger.asOf}</h3>
                        <Transactions rows={ledger.pending} money={money} />
                      </>
                    )}
                    {ledger.payments.length > 0 && (
                      <>
                        <h3>結帳後繳款</h3>
                        <Transactions rows={ledger.payments} money={money} />
                      </>
                    )}
                    {ledger.review.length > 0 && (
                      <>
                        <h3>其他移轉或待核對 · 未列入估算</h3>
                        <Transactions rows={ledger.review} money={money} />
                      </>
                    )}
                    {saved && forecast && (
                      <p>
                        帳本預估應繳 {money(forecast.billed)}，已繳{" "}
                        {money(forecast.paid)}，未出帳{" "}
                        {money(forecast.unbilled)}。上方採用手動帳單。
                      </p>
                    )}
                    <p>
                      依記帳日估算近 12
                      期，可能缺少前期餘額或延遲入帳。請以銀行帳單為準。
                    </p>
                  </details>
                ) : (
                  <p>明細未連線</p>
                )}
                <div className="bar">
                  <small>信用額度 {money(c.limit)}</small>
                  <small>
                    {b && due ? fmt((due.left + b.unbilled) / c.limit) : "—"}
                  </small>
                </div>
                <Meter
                  rate={b && due ? (due.left + b.unbilled) / c.limit : null}
                  color={colors[(i + 1) % 3]}
                />
                <div className="bar">
                  <span>{c.debit || "未設定自動扣款"}</span>
                  <b>{saved?.status ?? (b ? "帳本預估" : "尚無帳單")}</b>
                </div>
                {current &&
                  due &&
                  due.left > 0 &&
                  (due.warning ||
                    (c.debit && !bank) ||
                    due.days <= 7 ||
                    saved?.status === "扣款失敗") && (
                    <div className="pfAlert">
                      <AlertTriangle />
                      <span>
                        {due.days <= 7 && due.label + " · "}
                        {due.warning
                          ? "扣款帳戶餘額不足"
                          : c.debit && !bank
                            ? "查無扣款帳戶餘額"
                            : "請確認繳款"}
                      </span>
                    </div>
                  )}
                <div className="bar">
                  <small>核對月份 {d.month}</small>
                  <button
                    hidden={!editable}
                    disabled={!editable || hidden || !p.saveBill}
                    onClick={() =>
                      open({
                        action: "saveBill",
                        card: c,
                        old: existing,
                        estimate: latest === d.month ? forecast : undefined,
                      })
                    }
                  >
                    {existing ? <Pencil /> : <Plus />}
                    {existing ? "編輯帳單" : "新增帳單"}
                  </button>
                </div>
                <details>
                  <summary>歷史帳單 · {history.length} 期</summary>
                  {!p.saveBill && <p>手動帳單未連線</p>}
                  {history.map((row) => (
                    <div className="pfLine" key={row.month}>
                      <b>
                        {row.month} · {row.status}
                      </b>
                      <small>
                        應繳 {money(row.billed)} · 已繳 {money(row.paid)}
                      </small>
                      <small>
                        未出帳 {money(row.unbilled)} · 到期 {row.dueDate}
                      </small>
                    </div>
                  ))}
                </details>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

type Point = { label: string; value: number | null };
function Trend({
  points,
  color = "#19ac94",
  monthly = false,
}: {
  points: Point[];
  color?: string;
  monthly?: boolean;
}) {
  const nums = points.flatMap((r) => (r.value === null ? [] : [r.value]));
  if (!nums.length) return <p>資料不足</p>;
  const min = Math.min(...nums),
    max = Math.max(...nums);
  const x = (i: number) => 6 + (308 * i) / Math.max(points.length - 1, 1);
  const y = (n: number) =>
    min === max ? 47 : 84 - (74 * (n - min)) / (max - min);
  return (
    <div className="pfTrend">
      <svg viewBox="0 0 320 92" aria-hidden>
        {[10, 47, 84].map((y) => (
          <path
            key={y}
            d={"M6 " + y + "H314"}
            stroke="currentColor"
            opacity=".15"
            strokeDasharray="3 4"
          />
        ))}
        {points.map(({ value: v, label }, i) => {
          const prev = points[i - 1];
          return (
            v !== null && (
              <g key={i}>
                {prev?.value != null &&
                  (!monthly || monthAt(prev.label, 1) === label) && (
                    <line
                      x1={x(i - 1)}
                      y1={y(prev.value)}
                      x2={x(i)}
                      y2={y(v)}
                      stroke={color}
                      strokeWidth="2.6"
                    />
                  )}
                <circle
                  cx={x(i)}
                  cy={y(v)}
                  r={i === points.length - 1 ? 4 : 2.4}
                  fill={color}
                />
              </g>
            )
          );
        })}
      </svg>
      <div className="bar">
        <small>{points[0].label}</small>
        <small>{points.at(-1)?.label}</small>
      </div>
    </div>
  );
}
function Loans({ p, hidden, money, open }: Pane) {
  return (
    <>
      <div className="bar pfTitle">
        <h2>
          <HandCoins />
          貸款管理
        </h2>
        <button
          hidden={!editable}
          disabled={!editable || hidden || !p.saveLoan || !p.savePayment}
          onClick={() => open({ action: "saveLoan" })}
        >
          <Plus />
          新增貸款
        </button>
      </div>
      {!p.saveLoan?.length && (
        <p>{p.saveLoan ? "尚無貸款紀錄" : "貸款管理未連線"}</p>
      )}
      <div className="fGrid">
        {p.saveLoan?.map((l) => {
          const I =
            l.kind === "房貸" ? House : l.kind === "車貸" ? Car : HandCoins;
          const a = p.savePayment && amortization(l, p.savePayment);
          return (
            <Card
              key={l.id}
              title={l.name}
              icon={<I />}
              action={
                <button
                  aria-label={"編輯" + l.name}
                  hidden={!editable}
                  disabled={!editable || hidden || !a}
                  onClick={() => open({ action: "saveLoan", old: l })}
                >
                  <Pencil />
                </button>
              }
            >
              <small>
                {l.kind} · {l.method} · 年利率 {l.rate}%
              </small>
              {!a ? (
                <p>還款紀錄未連線</p>
              ) : (
                <>
                  <div className="pfLoan">
                    <small>剩餘本金</small>
                    <div className="bar">
                      <strong>{money(a.remaining)}</strong>
                      <b>已還 {fmt(a.ratio)}</b>
                    </div>
                    <Meter rate={a.ratio} />
                    <div className="bar">
                      <small>原始本金 {money(l.original)}</small>
                      <small>
                        {a.terms === null
                          ? "期數待確認"
                          : "剩 " + a.terms + " 期"}
                      </small>
                    </div>
                  </div>
                  <div className="pfNums">
                    <div>
                      每月還款<b>{money(l.monthly)}</b>
                    </div>
                    <div>
                      預計清償
                      <b>{a.remaining ? (a.maturity ?? "待確認") : "已清償"}</b>
                    </div>
                  </div>
                  {a.remaining > 0 && (
                    <small>
                      下期估算 · 本金 {money(a.principal)} ／ 利息{" "}
                      {money(a.interest)}
                    </small>
                  )}
                  <div className="bar pfTitle">
                    <b>本金變化</b>
                    <button
                      hidden={!editable}
                      disabled={!editable || hidden || !a.remaining}
                      onClick={() => open({ action: "savePayment", loan: l })}
                    >
                      <ArrowDownToLine />
                      登錄還款
                    </button>
                  </div>
                  <details>
                    <summary>查看本金趨勢</summary>
                    <Trend points={a.points} />
                  </details>
                  <details>
                    <summary>還款紀錄 · {a.payments.length} 筆</summary>
                    {a.payments
                      .slice()
                      .reverse()
                      .map((r) => (
                        <div className="bar pfLine" key={r.id}>
                          <span>
                            {r.date} · {r.early ? "提前還款" : "按期還款"}
                            <small>
                              本金 {money(r.principal)} · 利息{" "}
                              {money(r.interest)}
                            </small>
                          </span>
                          <button
                            hidden={!editable}
                            disabled={!editable || hidden}
                            aria-label={"修改還款" + r.date}
                            onClick={() =>
                              open({ action: "savePayment", old: r, loan: l })
                            }
                          >
                            <Pencil />
                          </button>
                        </div>
                      ))}
                    <small>
                      從基準日 {l.asOf} 的 {money(l.opening)}{" "}
                      起算，估算未含銀行費用。
                    </small>
                  </details>
                </>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
function HistoryPane({ p, d, money }: Pane) {
  const [range, choose] = useState(12);
  const [metric, set] = useState<"assets" | "debt" | "net">("net");
  const rows = (p.history ?? [])
    .filter((r) => !range || r.month >= monthAt(d.month, 1 - range))
    .sort((a, b) => a.month.localeCompare(b.month));
  const latest = rows.find((r) => r.month === d.month);
  const prev = rows.find((r) => r.month === monthAt(d.month, -1))?.[metric];
  const delta =
    prev == null || latest?.[metric] == null ? null : latest[metric] - prev;
  return (
    <div className="fGrid">
      <Card
        title="資產歷史"
        icon={<TrendingUp />}
        action={
          <select
            aria-label="趨勢期間"
            value={range}
            onChange={(e) => choose(+e.target.value)}
          >
            <option value="6">近 6 個月</option>
            <option value="12">近 12 個月</option>
            <option value="0">全部歷史</option>
          </select>
        }
      >
        <div className="pfTabs">
          {(["assets", "debt", "net"] as const).map((k, i) => (
            <button key={k} aria-pressed={metric === k} onClick={() => set(k)}>
              {["資產", "負債", "淨資產"][i]}
            </button>
          ))}
        </div>
        <small>{d.month} 月底</small>
        <strong className="fBig">{money(latest?.[metric])}</strong>
        {delta !== null && (
          <small>
            較上月
            {delta === 0 ? (
              "持平"
            ) : (
              <>
                {delta > 0 ? "增加" : "減少"} {money(Math.abs(delta))}
              </>
            )}
          </small>
        )}
        <Trend
          points={rows.map((r) => ({ label: r.month, value: r[metric] }))}
          monthly
          color={
            metric === "debt"
              ? colors[4]
              : metric === "assets"
                ? colors[1]
                : colors[0]
          }
        />
        <p>含投資總額，排除房屋、車輛等實體資產。缺少月份以斷線表示。</p>
      </Card>
      <Card
        title="每月快照"
        icon={<History />}
        action={<small>{rows.length} 筆</small>}
      >
        {rows.length === 0 && (
          <p>{p.history ? "此期間尚無快照" : "資產歷史未連線"}</p>
        )}
        {rows
          .slice()
          .reverse()
          .map((r) => (
            <details key={r.month} className="pfLine">
              <summary>
                <span>{r.month}</span>
                <b>{money(r[metric])}</b>
              </summary>
              <div className="pfNums">
                <div>
                  資產<b>{money(r.assets)}</b>
                </div>
                <div>
                  負債<b>{money(r.debt)}</b>
                </div>
              </div>
              <small>
                淨資產 {money(r.net)} · 可動用 {money(r.available)}
              </small>
            </details>
          ))}
      </Card>
    </div>
  );
}
