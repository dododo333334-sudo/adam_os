import { useState } from "react";
import {
  ReceiptText,
  CheckCircle2,
  History,
  ArrowRight,
  Sparkles,
  ChartPie,
  Plus,
  Trash2,
} from "lucide-react";
import { Sheet, Button } from "../ui";
import { Card, Fold, Meter, Transactions, type Props } from "./Views";
import { match, split, report, type Receipt } from "./review";
import { sandbox } from "./client";

function Tabs({
  names,
  index,
  select,
}: {
  names: string[];
  index: number;
  select: (i: number) => void;
}) {
  return (
    <div className="pfTabs">
      {names.map((n, i) => (
        <button key={n} aria-pressed={index === i} onClick={() => select(i)}>
          {n}
        </button>
      ))}
    </div>
  );
}
function ReviewEditor({
  payment,
  close,
  save,
  money,
  blocked,
}: {
  payment: Receipt;
  close: () => void;
  save: (x: Receipt) => void;
  money: Props["money"];
  blocked: boolean;
}) {
  const [p, set] = useState(payment);
  const groups = split(p);
  const difference =
    p.amount + p.discount - p.lines.reduce((a, l) => a + l.price * l.qty, 0);
  const add = () =>
    set({
      ...p,
      lines: [
        ...p.lines,
        {
          name: "",
          category: "",
          item: "",
          qty: 1,
          price: Math.max(0, difference),
        },
      ],
    });
  return (
    <Sheet title={p.vendor} close={close}>
      <div className="reviewForm">
        <div className="bar">
          <b>{p.day}</b>
          <b>{money(p.amount)}</b>
        </div>
        <p>{p.account} · 模擬修改只保留至更新、換月或鎖定。</p>
        {blocked && <p role="alert">付款與帳本關聯有衝突，請先核對來源。</p>}
        {p.lines.map((l, i) => (
          <fieldset key={i}>
            <div className="bar">
              <b>商品 {i + 1}</b>
              <button
                aria-label={"移除商品 " + (i + 1)}
                onClick={() =>
                  set({ ...p, lines: p.lines.filter((_, j) => j !== i) })
                }
              >
                <Trash2 size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(["name", "qty", "price", "category", "item"] as const).map(
                (k, j) => {
                  const numeric = k === "qty" || k === "price";
                  return (
                    <label key={k} className={j === 0 ? "col-span-2" : ""}>
                      {["品名", "數量", "單價", "分類", "項目"][j]}
                      <input
                        maxLength={numeric ? 13 : 100}
                        inputMode={numeric ? "numeric" : "text"}
                        value={l[k]}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (numeric && !/^\d*$/.test(raw)) return;
                          set({
                            ...p,
                            lines: p.lines.map((v, n) =>
                              n === i
                                ? { ...v, [k]: numeric ? Number(raw) : raw }
                                : v,
                            ),
                          });
                        }}
                      />
                    </label>
                  );
                },
              )}
            </div>
          </fieldset>
        ))}
        <button onClick={add} disabled={p.lines.length >= 100}>
          <Plus size={16} />
          新增商品
        </button>
        <label>
          整筆折扣
          <input
            inputMode="numeric"
            value={p.discount}
            onChange={(e) => {
              if (/^\d{0,13}$/.test(e.target.value))
                set({ ...p, discount: Number(e.target.value) });
            }}
          />
        </label>
        {groups ? (
          groups.map((g) => (
            <div className="bar" key={JSON.stringify(g)}>
              <span>
                {g.category} · {g.item}
              </span>
              <b>{money(g.amount)}</b>
            </div>
          ))
        ) : (
          <p role="status">
            {difference
              ? "尚差 " + money(difference) + "，請核對數量、單價及折扣。"
              : "請填妥品名、分類、項目及有效金額。"}
          </p>
        )}
        <Button
          variant="primary"
          disabled={blocked || !groups}
          onClick={() => {
            save({
              ...p,
              transactionId: p.transactionId ?? "local:" + p.id,
              confirmed: true,
            });
            close();
          }}
        >
          {p.transactionId ? "確認拆分" : "模擬補登"}
        </Button>
      </div>
    </Sheet>
  );
}
export function Reconcile({
  d,
  hidden,
  money,
  payments,
  save,
}: Props & { payments: Receipt[]; save: (p: Receipt) => void }) {
  const [tab, select] = useState(0),
    [edit, open] = useState<Receipt>();
  const status = (p: Receipt) => match(p, payments, d.transactions ?? []);
  const rows = payments.filter((p) => p.day.startsWith(d.month));
  const done = rows.filter((p) => status(p) === "已核對").length;
  const list = rows.filter((p) => (status(p) === "已核對") === !!tab);
  const runs = d.inbox?.runs ?? [];
  const latest = new Map<string, (typeof runs)[number]>();
  for (const r of runs)
    if (
      !latest.has(r.source) ||
      Date.parse(latest.get(r.source)!.at) < Date.parse(r.at)
    )
      latest.set(r.source, r);
  const failures = [...latest.values()].filter((r) => r.state !== "成功");
  if (!d.inbox)
    return (
      <Card title="對帳中心" icon={<ReceiptText />}>
        <p>
          {d.inbox === null
            ? "對帳資料異常，請核對來源。"
            : "尚未連線秘書長。發票與帳單比對結果會顯示在這裡。"}
        </p>
      </Card>
    );
  return (
    <div className="pf">
      <div className="reviewHero">
        <span>
          <ReceiptText size={18} />
          本月對帳
        </span>
        <h2>
          {rows.length
            ? done === rows.length
              ? "本月已核對完成"
              : rows.length - done + " 筆需要確認"
            : "這個月沒有比對紀錄"}
        </h2>
        {rows.length > 0 && (
          <>
            <Meter rate={done / rows.length} />
            <small>
              已核對 {done} / {rows.length} 筆
            </small>
          </>
        )}
      </div>
      {failures.map((r) => (
        <p key={r.source} role="alert" className="pfAlert">
          {r.source} · {r.state}，請檢查執行紀錄。
        </p>
      ))}
      <Tabs names={["待處理", "已核對"]} index={tab} select={select} />
      <div className="panel reviewList">
        {!list.length && (
          <p className="py-4">
            {tab ? "尚無已核對紀錄" : "目前沒有待處理的付款"}
          </p>
        )}
        {list.map((p) => (
          <details key={p.id}>
            <summary>
              <span>
                <b>{p.vendor}</b>
                <small>
                  {p.day.slice(5)} · {status(p)}
                </small>
              </span>
              <b>{money(p.amount)}</b>
            </summary>
            <p>
              {p.account} · 折扣 {money(p.discount)}
            </p>
            {p.lines.map((l, i) => (
              <div className="bar" key={i}>
                <span>
                  {l.name} × {l.qty}
                </span>
                <small>
                  {l.category || "待分類"} · {money(l.price)}
                </small>
              </div>
            ))}
            {split(p)?.map((g) => (
              <p key={JSON.stringify(g)}>
                {g.category} · {g.item}　{money(g.amount)}
              </p>
            ))}
            {sandbox && !hidden && (
              <button onClick={() => open(p)}>
                {p.transactionId ? "核對與修改" : "手動補登"}
                <ArrowRight />
              </button>
            )}
          </details>
        ))}
      </div>
      <details className="reviewLog">
        <summary>查看執行紀錄</summary>
        {runs.map((r, i) => (
          <p key={i}>
            {r.source} · {r.state} ·{" "}
            {new Date(r.at).toLocaleString("zh-TW", {
              timeZone: "Asia/Taipei",
            })}
          </p>
        ))}
      </details>
      {edit && !hidden && (
        <ReviewEditor
          key={edit.id}
          payment={edit}
          close={() => open(undefined)}
          money={money}
          blocked={["關聯待核對", "帳目不符"].includes(status(edit))}
          save={save}
        />
      )}
    </div>
  );
}
export function Advisor({ d, s, money, go, hidden }: Props) {
  const [tab, select] = useState(0);
  const weekly = tab === 0,
    r = report(d, s, weekly);
  const over = s.total.left !== null && s.total.left < 0;
  const more = r.change !== null && r.change > 0;
  const action = over ? "查看預算" : "查看消費明細";
  const primary = over
    ? "本月已超出預算"
    : more
      ? r.rise
        ? r.rise.name + "支出增加最多"
        : "先看看增加的支出"
      : r.saving !== null && r.saving < 0
        ? "這段期間支出高於收入"
        : "維持生活節奏，留意固定支出";
  const previous = d.portfolio?.history?.find(
    (x) => x.month === s.history[1].month,
  );
  return (
    <div className="pf">
      <Tabs names={["每週簡報", "月度報告"]} index={tab} select={select} />
      {!s.elapsed ? (
        <p>尚未到這個月份。</p>
      ) : (
        <div className="fGrid">
          <div className="fStack">
            <div className="reviewHero advisorHero">
              <span>
                <Sparkles size={18} />
                {r.start.slice(5)} 至 {r.end.slice(5)} ·{" "}
                {weekly ? "近七天" : "本月累計"}
              </span>
              <h2>{r.spent === null ? "這段期間沒有交易紀錄" : primary}</h2>
              {r.spent !== null && (
                <>
                  <small>
                    支出 {money(r.spent)} ·{" "}
                    {r.change === null
                      ? "缺少比較資料"
                      : (weekly ? "較前七天" : "較上月同期") +
                        (r.change === 0
                          ? "持平"
                          : (more ? "多 " : "少 ") + money(Math.abs(r.change)))}
                  </small>
                  <button onClick={() => go(over ? 2 : 1)}>
                    {action}
                    <ArrowRight />
                  </button>
                </>
              )}
            </div>
            {r.rise && (
              <details key={r.start} className="panel px-4">
                <summary>
                  {r.rise.name}多了 {money(r.rise.delta)} · 查看{" "}
                  {r.rise.list.length} 筆
                </summary>
                <Transactions rows={r.rise.list} money={money} />
              </details>
            )}
            <Card title="收支摘要" icon={<ChartPie />}>
              {(["收入", "支出", "結餘"] as const).map((n, i) => (
                <div className="bar reviewLine" key={n}>
                  {n}
                  <b>{money([r.income, r.spent, r.saving][i])}</b>
                </div>
              ))}
              {r.groups.slice(0, weekly ? 3 : undefined).map((g) => (
                <div className="mt-3" key={g.name}>
                  <div className="bar">
                    <small>{g.name}</small>
                    <b>{money(g.amount)}</b>
                  </div>
                  <Meter rate={r.spent ? g.amount / r.spent : null} />
                </div>
              ))}
            </Card>
          </div>
          <div className="fStack">
            <Card title="本月財務健康" icon={<CheckCircle2 />}>
              <strong className="reviewScore">
                {r.score === null ? "資料不足" : r.score + " / 100"}
              </strong>
              <p>試算 · 四項各占 25 分</p>
              <details>
                <summary>查看評分依據</summary>
                {[
                  "儲蓄率達 20% 得滿分",
                  "未超支得滿分，支出達預算兩倍為零",
                  "資產扣除負債後的占比",
                  "目前各目標平均完成率",
                ].map((n, i) => (
                  <div className="bar reviewLine" key={n}>
                    <small>{n}</small>
                    <b>
                      {r.points[i] === null ? "缺資料" : r.points[i] + " 分"}
                    </b>
                  </div>
                ))}
                <p>各項按比例計算，任一項缺資料時不計總分。目標採目前進度。</p>
              </details>
            </Card>
            {!weekly && (
              <Fold label="預算、存款與負債">
                <Card title="財務追蹤" icon={<History />}>
                  {[
                    "剩餘預算",
                    "目前固定支出合計",
                    "月底可動用資金",
                    "月底負債",
                    "上月底負債",
                    "本月淨資產變化",
                  ].map((n, i) => (
                    <div className="bar reviewLine" key={n}>
                      {n}
                      <b>
                        {money(
                          [
                            s.total.left,
                            r.fixed,
                            r.assets?.available,
                            r.assets?.debt,
                            previous?.debt,
                            r.assets?.net != null && previous?.net != null
                              ? r.assets.net - previous.net
                              : null,
                          ][i],
                        )}
                      </b>
                    </div>
                  ))}
                  <p>目前銀行存款 · {money(r.deposit)}</p>
                  <p>
                    目前目標進度 ·{" "}
                    {r.goal === null
                      ? "資料不足"
                      : Math.round(r.goal * 100) + "%"}
                  </p>
                  <button onClick={() => go(2)}>
                    檢視預算與目標
                    <ArrowRight />
                  </button>
                </Card>
              </Fold>
            )}
            {!hidden && <p>依帳本紀錄即時計算，未自動調整預算。</p>}
          </div>
        </div>
      )}
    </div>
  );
}
