import { useState } from "react";
import { Button, Sheet } from "../ui";
import {
  commands,
  kinds,
  loanKinds,
  methods,
  statuses,
  closingDate,
  dueDate,
  localDay,
  type Action,
  type Row,
  type Update,
  type Portfolio,
  amortization,
} from "./portfolio";
import type { Dashboard } from "./client";

export type Draft =
  | {
      action: "saveAccount";
      name: string;
      old?: Row<"saveAccount">;
      rank: number;
    }
  | { action: "saveCard"; old?: Row<"saveCard"> }
  | {
      action: "saveBill";
      old?: Row<"saveBill">;
      estimate?: Pick<Row<"saveBill">, "billed" | "paid" | "unbilled">;
      card: Row<"saveCard">;
    }
  | { action: "saveLoan"; old?: Row<"saveLoan"> }
  | { action: "savePayment"; old?: Row<"savePayment">; loan: Row<"saveLoan"> };
const title: Record<Action, string> = {
  saveAccount: "帳戶設定",
  saveCard: "信用卡設定",
  saveBill: "當期帳單",
  saveLoan: "貸款設定",
  savePayment: "還款紀錄",
};
type Values = Record<string, string | number | boolean>;
function uid() {
  return "p" + crypto.randomUUID();
}
export function AccountEditor({
  draft: x,
  d,
  p,
  submit,
  close,
}: {
  draft: Draft;
  d: Dashboard;
  p: Portfolio;
  submit: (v: Update) => void;
  close: () => void;
}) {
  const { action, old } = x;
  const [error, setError] = useState("");
  const [kind, setKind] = useState(
    x.action === "saveAccount" ? x.old?.kind : "",
  );
  const today = localDay();
  const defaults: Values =
    old ?? (x.action === "saveBill" ? x.estimate : undefined) ?? {};
  const accounts = (k: string) =>
    p.saveAccount
      ?.filter(
        (a) => a.kind === k && d.accounts?.some((r) => r.name === a.name),
      )
      .map((a) => a.name) ?? [];
  const cardNames = accounts("信用卡").filter(
    (n) => !p.saveCard?.some((c) => c.name === n),
  );
  const field = (
    key: string,
    label: string,
    type = "number",
    fallback: string | number = "",
    min = 0,
    max = 1e12,
  ) => (
    <label>
      {label}
      <input
        name={key}
        required
        type={type}
        inputMode={
          type === "number"
            ? key === "rate"
              ? "decimal"
              : "numeric"
            : undefined
        }
        defaultValue={String(defaults[key] ?? fallback)}
        {...(type === "number"
          ? { min, max, step: key === "rate" ? "0.0001" : "1" }
          : type === "date"
            ? { max: key === "dueDate" ? undefined : today }
            : { maxLength: 100 })}
      />
    </label>
  );
  const pick = (
    key: string,
    label: string,
    options: readonly string[],
    fallback = "",
  ) => (
    <label>
      {label}
      <select
        name={key}
        required={!options.includes("")}
        defaultValue={String(defaults[key] ?? fallback)}
        onChange={key === "kind" ? (e) => setKind(e.target.value) : undefined}
      >
        {!options.includes("") && (
          <option value="" disabled>
            請選擇
          </option>
        )}
        {options.map((v) => (
          <option key={v} value={v}>
            {v || "不使用自動扣款"}
          </option>
        ))}
      </select>
    </label>
  );
  const check = (k: string, label: string, initial = false) => (
    <label className="pfCheck">
      <input
        type="checkbox"
        name={k}
        defaultChecked={Boolean(defaults[k] ?? initial)}
      />
      {label}
    </label>
  );
  function save(form: HTMLFormElement) {
    const input = new FormData(form),
      body: Values = {};
    for (const [k, v] of input) body[k] = String(v).trim();
    for (const el of form.querySelectorAll("input")) {
      if (el.type === "checkbox") body[el.name] = el.checked;
      if (el.type === "number") body[el.name] = el.valueAsNumber;
    }
    const invalid = (msg: string) => setError(msg);
    switch (x.action) {
      case "saveAccount":
        body.name = x.name;
        if (kind === "信用卡") body.liquid = false;
        break;
      case "saveCard":
        if (x.old) body.name = x.old.name;
        break;
      case "saveBill":
        body.card = x.card.id;
        body.month = d.month;
        if (
          body.paid > body.billed ||
          (body.status === "已扣款" && body.paid !== body.billed)
        )
          return invalid("請核對已繳金額及扣款狀態。");
        if (String(body.dueDate) <= closingDate(x.card, d.month))
          return invalid(
            "繳款期限必須晚於結帳日 " + closingDate(x.card, d.month) + "。",
          );
        break;
      case "saveLoan":
        if (body.opening > body.original)
          return invalid("基準日本金不可大於原始本金。");
        if (x.old && p.savePayment) {
          const rows = p.savePayment.filter((r) => r.loan === x.old?.id);
          if (
            rows.some((r) => r.date < String(body.asOf)) ||
            rows.reduce((s, r) => s + r.principal, 0) > Number(body.opening)
          )
            return invalid("請核對已有還款的日期與本金。");
        }
        break;
      case "savePayment": {
        body.loan = x.loan.id;
        const remaining = amortization(
          x.loan,
          (p.savePayment ?? []).filter((r) => r.id !== old?.id),
        ).remaining;
        if (
          Number(body.principal) > remaining ||
          (!body.principal && (!body.interest || body.early))
        )
          return invalid("請核對本金與利息，償還本金不得超過餘額。");
        if (String(body.date) < x.loan.asOf)
          return invalid("還款日不可早於基準日。");
        if (
          !window.confirm(
            "確認這筆還款已完成？此操作只更新貸款紀錄，請勿重複登錄。",
          )
        )
          return;
        break;
      }
    }
    const data = commands[action].safeParse(body);
    if (!data.success) return invalid("請核對必填欄位和數值範圍。");
    submit({
      action,
      rule: {
        id: old?.id ?? uid(),
        request: uid(),
        expected: old?.revision ?? 0,
        data: data.data,
      },
    });
  }
  return (
    <Sheet title={title[action]} close={close}>
      <form
        className="pfForm"
        onSubmit={(e) => {
          e.preventDefault();
          save(e.currentTarget);
        }}
      >
        {x.action === "saveAccount" && (
          <>
            <b>{x.name}</b>
            {pick("kind", "帳戶類型", kinds)}
            {field("rank", "排序順位（小的在前）", "number", x.rank, 0, 9999)}
            {kind !== "信用卡" && check("liquid", "計入可動用資金", true)}
            {check("hidden", "隱藏此帳戶")}
            <p>隱藏只影響清單，仍會計入統計。</p>
          </>
        )}
        {x.action === "saveCard" && (
          <>
            {x.old ? (
              <b>{x.old.name}</b>
            ) : (
              pick("name", "信用卡帳戶", cardNames)
            )}
            {!old && !cardNames.length && (
              <p>請先在帳戶設定將這張卡分類為信用卡。</p>
            )}
            <div className="pfFields">
              {field("close", "結帳日", "number", "", 1, 31)}
              {field("due", "繳款日", "number", "", 1, 31)}
            </div>
            {field("limit", "信用額度", "number", "", 1)}
            {pick("debit", "自動扣款帳戶", ["", ...accounts("銀行存款")])}
            <p>請使用帳戶別名，不要輸入卡號。只記錄設定，不會發動扣款。</p>
          </>
        )}
        {x.action === "saveBill" && (
          <>
            <b>
              {x.card.name} · {d.month}
            </b>
            {!old && x.estimate && (
              <p>已帶入帳本預估，請依銀行帳單核對。儲存後優先採用手動金額。</p>
            )}
            {field("billed", "本期應繳（含前期未繳）")}
            <div className="pfFields">
              {field("unbilled", "未出帳")}
              {field("paid", "已繳金額")}
            </div>
            {field("dueDate", "繳款期限", "date", dueDate(x.card, d.month))}
            {pick(
              "status",
              "扣款狀態",
              x.card.debit ? statuses : ["未設定"],
              x.card.debit ? "待扣款" : "未設定",
            )}
            <p>請依銀行帳單填入當期累計值。已繳金額不會寫回原帳本。</p>
          </>
        )}
        {x.action === "saveLoan" && (
          <>
            {field("name", "貸款名稱", "text")}
            <div className="pfFields">
              {pick("kind", "貸款類型", loanKinds)}
              {pick("method", "還款方式", methods)}
            </div>
            {field("original", "原始本金", "number", "", 1)}
            {field("asOf", "基準日", "date", today)}
            <div className="pfFields">
              {field("opening", "基準日剩餘本金")}
              {field("terms", "當時剩餘期數", "number", "", 1, 1200)}
            </div>
            <div className="pfFields">
              {field("rate", "年利率（%）", "number", "", 0, 100)}
              {field("monthly", "每月還款金額", "number", "", 1)}
            </div>
            <p>新貸款可填撥款日與全額本金。只登錄基準餘額尚未扣除的還款。</p>
          </>
        )}
        {x.action === "savePayment" && (
          <>
            <b>{x.loan.name}</b>
            {field("date", "還款日期", "date", today)}
            <div className="pfFields">
              {field("principal", "償還本金")}
              {field("interest", "支付利息")}
            </div>
            {check("early", "提前還款")}
            <p>請依實際明細拆分。僅本金會降低負債，利息由原帳本列支。</p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <Button className="w-full" variant="primary">
          確認儲存
        </Button>
      </form>
    </Sheet>
  );
}
