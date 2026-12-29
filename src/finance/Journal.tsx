import { useState } from "react";
import { CalendarCheck, History, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button, Sheet } from "../ui";
import type { Dashboard, Entry, JournalChange } from "./client";
import { localDay } from "./portfolio";
import { lengthOf } from "./metrics";
import "./journal.css";

export type JournalPanel = { row?: Entry } | "days" | "bin";
type Props = {
  d: Dashboard;
  panel?: JournalPanel;
  setPanel: (next?: JournalPanel) => void;
  submit: (change: JournalChange) => void;
};
const uid = () => "j" + crypto.randomUUID();
export function Journal({ d, panel, setPanel, submit }: Props) {
  const { days, deleted } = d.journal!;
  const start = d.month + "-01";
  const today = localDay();
  const initial = today.startsWith(d.month) ? today : start;
  const end = d.month + "-" + lengthOf(d.month);
  const [day, selectDay] = useState(initial);
  const mark = days.find((r) => r.day === day);
  const close = () => setPanel();
  return (
    <>
      <div className="journalActions" role="group" aria-label="記帳操作">
        <button onClick={() => setPanel("days")}>
          <CalendarCheck />
          出勤
        </button>
        <button onClick={() => setPanel("bin")}>
          <History />
          回收筒
        </button>
        <Button
          variant="primary"
          disabled={!d.transactions || !d.accounts?.length}
          onClick={() => setPanel({})}
        >
          <Plus />
          記一筆
        </Button>
      </div>
      {panel === "days" ? (
        <Sheet title="出勤紀錄" close={close}>
          <label>
            日期
            <input
              type="date"
              value={day}
              min={start}
              max={end}
              onChange={(e) => selectDay(e.target.value)}
            />
          </label>
          <p>
            {mark
              ? mark.worked
                ? "已記錄出勤"
                : "已記錄未出勤"
              : "尚無單日紀錄"}{" "}
            · 不會新增獎金交易
          </p>
          <div className="journalPair">
            {[true, false].map((worked) => (
              <Button
                key={String(worked)}
                variant={worked ? "primary" : "default"}
                disabled={
                  !day || day < start || day > end || mark?.worked === worked
                }
                onClick={() => {
                  if (mark && !confirm("確定修改 " + day + " 的出勤狀態？"))
                    return;
                  submit({
                    action: "saveDay",
                    rule: {
                      id: mark?.id ?? uid(),
                      expected: mark?.expected ?? "",
                      request: uid(),
                      confirmed: !!mark,
                      data: { day, worked },
                    },
                  });
                }}
              >
                {worked ? "出勤" : "未出勤"}
              </Button>
            ))}
          </div>
        </Sheet>
      ) : panel === "bin" ? (
        <Sheet title="回收筒" close={close}>
          <p>
            {d.month} ·{" "}
            {deleted.length ? "只顯示可還原的交易" : "沒有可還原的交易"}
          </p>
          {deleted.map((r) => (
            <div className="bar" key={r.id}>
              <span>
                {r.day.slice(5)}　{r.item}　NT$ {r.amount.toLocaleString()}
              </span>
              <button
                onClick={() => {
                  if (confirm("確定還原「" + r.item + "」並更新帳戶餘額？"))
                    submit({
                      action: "restoreEntry",
                      rule: {
                        id: r.id,
                        expected: r.expected,
                        request: uid(),
                        confirmed: true,
                        data: null,
                      },
                    });
                }}
              >
                <RotateCcw />
                還原
              </button>
            </div>
          ))}
        </Sheet>
      ) : panel ? (
        <EntryForm
          d={d}
          row={panel.row}
          close={close}
          submit={submit}
          start={start}
          end={end}
          initial={initial}
        />
      ) : null}
    </>
  );
}
function EntryForm({
  d,
  row,
  close,
  submit,
  start,
  end,
  initial,
}: {
  d: Dashboard;
  row?: Entry;
  close: () => void;
  submit: Props["submit"];
  start: string;
  end: string;
  initial: string;
}) {
  const old = row?.editor;
  const [kind, pick] = useState(
    old?.to
      ? row?.item === "信用卡繳款"
        ? "信用卡繳款"
        : "轉帳"
      : (old?.direction ?? "支出"),
  );
  const [failure, error] = useState("");
  const pair = kind === "轉帳" || kind === "信用卡繳款";
  const recent = d.transactions ?? [];
  const unique = (list: string[]) => [...new Set(list)];
  const accounts = unique([
    ...recent.map((t) => t.account),
    ...(d.accounts ?? []).map((a) => a.name),
  ]).filter((n) => d.accounts?.some((a) => a.name === n));
  const [account, choose] = useState(old?.from ?? accounts[0]);
  const categories = unique(
    recent.filter((t) => t.kind === kind).map((t) => t.category),
  );
  const options = accounts.map((a) => <option key={a}>{a}</option>);
  const [category, setCategory] = useState(row?.category ?? "");
  return (
    <Sheet title={old ? "編輯明細" : "記一筆"} close={close}>
      <form
        className="journalForm"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const get = (key: string) => String(form.get(key) ?? "").trim();
          const amount = Number(get("amount"));
          if (
            !accounts.includes(account) ||
            (!pair && (!category.trim() || !get("item")))
          )
            return error("請確認帳戶、分類及項目。");
          if (pair && (!get("to") || account === get("to")))
            return error("請選擇兩個不同的帳戶。");
          const note = get("note");
          const budget = get("budget");
          const suffix =
            budget === "include"
              ? "計入預算"
              : budget === "exclude"
                ? "不計入預算"
                : "";
          if (suffix && /入預算|總預算|預算影響/.test(note))
            return error("備註已有預算指示，請選「依備註」或先移除舊指示。");
          if (
            (old || pair) &&
            !confirm(
              "確定" +
                (old ? "修改" : "新增") +
                "這筆" +
                kind +
                " NT$ " +
                amount.toLocaleString() +
                "？" +
                (pair ? "會一起更新兩筆收支。" : ""),
            )
          )
            return;
          submit({
            action: "saveEntry",
            rule: {
              request: uid(),
              id: old?.id ?? uid(),
              expected: old?.expected ?? "",
              confirmed: false,
              data: {
                kind,
                day: get("day"),
                account,
                to: pair ? get("to") : "",
                category: pair ? "轉帳" : category.trim(),
                item: pair ? kind : get("item"),
                amount,
                note: [note, suffix].filter(Boolean).join(" "),
              },
            },
          });
        }}
      >
        <div className="journalTypes">
          {["支出", "收入", "轉帳", "信用卡繳款"].map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={kind === k}
              disabled={
                !!old && !!old.to !== ["轉帳", "信用卡繳款"].includes(k)
              }
              onClick={() => {
                pick(k);
                setCategory("");
                error("");
              }}
            >
              {k}
            </button>
          ))}
        </div>
        <label>
          金額（元）
          <input
            className="journalAmount"
            name="amount"
            type="number"
            inputMode="numeric"
            required
            min="1"
            max="1000000000000"
            step="1"
            placeholder="0"
            defaultValue={row?.amount}
          />
        </label>
        <div className="journalPair">
          <label>
            日期
            <input
              name="day"
              type="date"
              min={start}
              max={end}
              defaultValue={row?.day ?? initial}
              required
            />
          </label>
          <label>
            {pair ? "轉出帳戶" : "帳戶"}
            <select
              name="account"
              value={account}
              onChange={(e) => choose(e.target.value)}
              required
            >
              {options}
            </select>
          </label>
        </div>
        {pair ? (
          <>
            <label>
              {kind === "轉帳" ? "轉入帳戶" : "信用卡帳戶"}
              <select name="to" defaultValue={old?.to ?? ""} required>
                <option value="">請選擇</option>
                {accounts
                  .filter((n) => n !== account)
                  .map((a) => (
                    <option key={a}>{a}</option>
                  ))}
              </select>
            </label>
            <p>同時記錄轉出與轉入，不計入消費預算。</p>
          </>
        ) : (
          <>
            <div className="journalPair">
              <label>
                分類
                <input
                  name="category"
                  required
                  maxLength={100}
                  list="recentCategories"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </label>
              <datalist id="recentCategories">
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </datalist>
              <label>
                項目
                <input
                  name="item"
                  required
                  maxLength={100}
                  list="recentItems"
                  defaultValue={row?.item}
                />
              </label>
              <datalist id="recentItems">
                {unique(
                  recent
                    .filter(
                      (t) =>
                        t.kind === kind &&
                        (!category || t.category === category),
                    )
                    .map((t) => t.item),
                ).map((i) => (
                  <option key={i}>{i}</option>
                ))}
              </datalist>
            </div>
            {kind === "支出" && (
              <label>
                預算
                <select name="budget" defaultValue={old ? "auto" : "include"}>
                  <option value="auto">依備註</option>
                  <option value="include">計入預算</option>
                  <option value="exclude">不計入預算</option>
                </select>
              </label>
            )}
          </>
        )}
        <label>
          備註
          <input
            name="note"
            maxLength={480}
            defaultValue={old?.note}
            placeholder="選填，可記錄發票號碼"
          />
        </label>
        {failure && <p role="alert">{failure}</p>}
        <div className="bar">
          {old && (
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (
                  confirm(
                    "確定移到回收筒？帳戶餘額會更新。" +
                      (pair ? "兩筆轉帳將一起移除。" : ""),
                  )
                )
                  submit({
                    action: "deleteEntry",
                    rule: {
                      id: old.id,
                      expected: old.expected,
                      request: uid(),
                      data: null,
                      confirmed: true,
                    },
                  });
              }}
            >
              <Trash2 />
              刪除
            </Button>
          )}
          <Button className="grow" variant="primary">
            {old ? "儲存修改" : "確認記帳"}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
