import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  BookOpen,
  CalendarClock,
  ChevronRight,
  Cloud,
  Fan,
  House,
  Layers,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Wrench,
  WashingMachine,
  Refrigerator,
  Droplets,
} from "lucide-react";
import { Sheet, Button } from "./ui";
import {
  floors,
  dayOf,
  device,
  plan,
  entry,
  blank,
  connectHouse,
  currentBook,
  sheetId,
  prepareHouse,
  saveItem,
  schedule,
  useLocal,
  disconnect,
  type Book,
  type Item,
  type Device,
  type Plan,
  type Entry,
} from "./household";
import "./household.css";

function icon(name: string) {
  if (/洗衣|乾衣/.test(name)) return WashingMachine;
  if (/冰箱/.test(name)) return Refrigerator;
  if (/冷氣|風扇|空調/.test(name)) return Fan;
  if (/水|濾芯|RO/i.test(name)) return Droplets;
  return House;
}
function external(url: string, label: string) {
  return (
    url && (
      <a target="_blank" rel="noopener noreferrer" href={url}>
        {label} ↗
      </a>
    )
  );
}
const money = (v: string) =>
  v ? "NT$ " + Number(v).toLocaleString("zh-TW") : "";
type Edit = {
  source: string;
  title: string;
  item: Partial<Device & Plan & Entry>;
};
function load() {
  try {
    return currentBook();
  } catch {
    return undefined;
  }
}
export function Household({
  maintenance,
  date,
}: {
  maintenance: boolean;
  date: Date;
}) {
  const today = dayOf(date);
  const [book, setBook] = useState(load);
  const [floor, setFloor] = useState<"全部" | Device["floor"]>("全部");
  const [query, search] = useState("");
  const [selected, select] = useState("");
  const [edit, show] = useState<Edit>();
  const [setup, settings] = useState(false);
  const [url, setUrl] = useState(sheetId);
  const [ready, enable] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [message, tell] = useState("");
  const id = sheetId();
  const data = book ?? blank;
  const chosen = data.devices.find((d) => d.id === selected);
  const tasks = schedule(data, today);
  const alerts = tasks.filter((r) => r.alert);
  const list = data.devices.filter(
    (d) =>
      (floor === "全部" || d.floor === floor) &&
      [d.name, d.brand, d.model, d.room]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  useEffect(() => {
    if (setup)
      prepareHouse()
        .then(() => enable(true))
        .catch(() => warn("Google 登入服務未載入，請檢查網路後再開啟設定。"));
  }, [setup]);
  useEffect(() => {
    function refresh() {
      if (!busy && !edit && !setup) {
        setBook(load());
        setUrl(sheetId());
      }
    }
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [busy, edit, setup]);
  useEffect(() => {
    if (sheetId() && !load()) {
      setBook(undefined);
      show(undefined);
      tell("");
    }
  }, [date]);
  function close() {
    if (!busy) {
      setUrl(sheetId());
      show(undefined);
      settings(false);
      warn("");
    }
  }
  function open(title: string, item: Edit["item"]) {
    warn("");
    tell("");
    show({
      source: sheetId(),
      title,
      item: { id: crypto.randomUUID(), ...item },
    });
  }
  function add() {
    open("新增家電", { floor: floor === "全部" ? "待分類" : floor });
  }
  async function run(action: () => Promise<Book>, success: string) {
    wait(true);
    warn("");
    tell("");
    try {
      const next = await action();
      setBook(next);
      setUrl(sheetId());
      show(undefined);
      settings(false);
      tell(success);
      return true;
    } catch (e) {
      warn(
        e instanceof Error &&
          !["TypeError", "TimeoutError", "ZodError"].includes(e.name)
          ? e.message
          : "操作未確認，請檢查資料格式或連線，更新後再試。",
      );
      return false;
    } finally {
      wait(false);
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!edit || busy) return;
    const raw = {
      ...edit.item,
      ...Object.fromEntries(new FormData(e.currentTarget)),
    };
    const result = (
      "floor" in raw ? device : "months" in raw ? plan : entry
    ).safeParse(raw);
    if (!result.success) {
      warn("請檢查必填欄位、日期、金額及 HTTPS 連結，請勿填入密碼或金鑰。");
      return;
    }
    const item: Item = result.data;
    if (
      "floor" in item &&
      item.purchase &&
      item.warranty &&
      item.purchase > item.warranty
    ) {
      warn("保固到期日不可早於購買日。");
      return;
    }
    if ("day" in item && item.day > today) {
      warn("完成日不可晚於今天。");
      return;
    }
    if (edit.source !== sheetId() || !book) {
      warn("連線或資料來源已變更，請重新開啟。");
      return;
    }
    const ok = await run(
      () => saveItem(book, item),
      id ? "已儲存至 Google 試算表" : "已儲存在此瀏覽器",
    );
    if (ok && "floor" in item) {
      select(item.id);
      setFloor(item.floor);
      search("");
    }
  }
  function field(
    key: keyof Edit["item"],
    label: string,
    type = "text",
    required = false,
    placeholder = "",
  ) {
    return (
      <label>
        {label}
        {required ? " *" : ""}
        <input
          name={key}
          defaultValue={edit?.item[key] ?? ""}
          type={type}
          required={required}
          placeholder={placeholder}
          maxLength={2048}
          {...(type === "number"
            ? {
                min: key === "months" ? 1 : 0,
                max: key === "months" ? 120 : 9999999999,
                step: key === "months" ? 1 : 0.01,
              }
            : {})}
        />
      </label>
    );
  }
  function record(owner: string, p?: Plan, repair = false) {
    open(repair ? "新增維修紀錄" : "登記保養", {
      owner,
      type: repair ? "維修" : "保養",
      problem: "",
      task: p?.task || "",
      planId: p?.id || "",
      day: today,
    });
  }
  function row(r: (typeof tasks)[number]) {
    const d = data.devices.find((v) => v.id === r.owner)!;
    return (
      <article className="hh-row" key={r.plan?.id || "w" + d.id}>
        {r.plan ? <CalendarClock /> : <ShieldCheck />}
        <button className="hh-body" onClick={() => select(d.id)}>
          <strong>{r.title}</strong>
          {!chosen && (
            <small>
              {d.floor} · {d.room} {d.name}
            </small>
          )}
          <small className={r.alert ? "hh-due" : ""}>
            {r.due}
            {r.alert
              ? r.due < today
                ? " · 已逾期"
                : r.due === today
                  ? " · 今天到期"
                  : " · 即將到期"
              : ""}
          </small>
          {r.plan && (
            <small>
              每 {r.plan.months} 個月{r.last ? " · 上次 " + r.last : ""}
            </small>
          )}
        </button>
        {r.plan && (
          <>
            <button
              aria-label={"編輯" + r.title}
              onClick={() => open("編輯週期", r.plan!)}
            >
              <Pencil />
            </button>
            <Button onClick={() => record(d.id, r.plan)}>完成</Button>
          </>
        )}
      </article>
    );
  }
  const dialog = edit?.item;
  return (
    <section className="hh">
      <div className="bar hh-top">
        <a href="#">
          <ArrowLeft />
          首頁
        </a>
        <button
          onClick={() => {
            warn("");
            settings(true);
          }}
        >
          <Cloud />
          {id ? (book ? "已連線 · 更新" : "重新連線") : "本機 · 連線設定"}
        </button>
      </div>
      <div className="hh-title">
        <div>
          <h1>{maintenance ? "居家維護" : "家電管理"}</h1>
          <p>
            {book
              ? data.devices.length + " 台設備 · " + alerts.length + " 項提醒"
              : "資料尚未載入"}
          </p>
        </div>
        {book && (
          <Button variant="primary" onClick={add}>
            <Plus />
            新增家電
          </Button>
        )}
      </div>
      <div className="hh-tabs">
        <a
          href="#/home/devices"
          aria-current={!maintenance ? "page" : undefined}
          onClick={() => select("")}
        >
          <Layers />
          家電清單
        </a>
        <a
          href="#/home/maintenance"
          aria-current={maintenance ? "page" : undefined}
          onClick={() => select("")}
        >
          <Wrench />
          居家維護
        </a>
      </div>
      {message && <p role="status">{message}</p>}
      {!book ? (
        <div className="panel hh-box">
          <p>
            {id
              ? "連線後可查看雲端家電與保養紀錄。"
              : "本機資料格式異常，未覆蓋原資料。"}
          </p>
          <Button onClick={() => settings(true)}>連線設定</Button>
        </div>
      ) : chosen ? (
        <>
          <button
            className="hh-back"
            onClick={() => {
              select("");
              tell("");
            }}
          >
            <ArrowLeft />
            返回{maintenance ? "維護清單" : "家電清單"}
          </button>
          <div className="hh-grid">
            <section className="panel hh-box">
              <div className="bar">
                <h2>{chosen.name}</h2>
                <button onClick={() => open("編輯家電", chosen)}>
                  <Pencil />
                  編輯
                </button>
              </div>
              <p>
                {chosen.floor} · {chosen.room || "未填位置"}
              </p>
              <dl>
                {[
                  ["品牌", chosen.brand],
                  ["型號", chosen.model],
                  ["購買日期", chosen.purchase],
                  ["金額", money(chosen.price)],
                  ["購買通路", chosen.store],
                  [
                    "保固到期",
                    chosen.warranty +
                      (chosen.warranty && chosen.warranty < today
                        ? " · 已過期"
                        : ""),
                  ],
                  ["客服電話", chosen.phone],
                  ["備註", chosen.notes],
                ].map(
                  ([k, v]) =>
                    v && (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ),
                )}
              </dl>
              <div className="hh-links">
                {external(chosen.proof, "保固證明")}
                {external(chosen.support, "原廠報修")}
              </div>
              <h3>
                <BookOpen />
                使用說明書
              </h3>
              <div className="hh-links">
                {external(chosen.manual, "開啟 PDF")}
                {external(chosen.official, "原廠說明書")}
              </div>
              {!chosen.manual && !chosen.official && (
                <Button onClick={() => open("編輯家電", chosen)}>
                  加入說明書連結
                </Button>
              )}
            </section>
            <div>
              <section className="panel hh-box">
                <div className="bar">
                  <h2>保養與保固</h2>
                  <button
                    onClick={() =>
                      open("新增週期", { owner: chosen.id, months: "6" })
                    }
                  >
                    <Plus />
                    新增週期
                  </button>
                </div>
                {tasks.filter((r) => r.owner === chosen.id).map(row)}
                {!data.plans.some((p) => p.owner === chosen.id) && (
                  <p>可為清洗、換濾芯等項目分別設定週期。</p>
                )}
              </section>
              <section className="panel hh-box">
                <h2>保養與維修紀錄</h2>
                <div className="hh-links">
                  <Button onClick={() => record(chosen.id)}>單次保養</Button>
                  <Button onClick={() => record(chosen.id, undefined, true)}>
                    新增維修
                  </Button>
                </div>
                {data.entries
                  .filter((e) => e.owner === chosen.id)
                  .sort((a, b) => b.day.localeCompare(a.day))
                  .map((e) => (
                    <article className="hh-row" key={e.id}>
                      <button
                        className="hh-body"
                        onClick={() => open("編輯紀錄", e)}
                      >
                        <small>
                          {e.day} · {e.type} {money(e.price)}
                        </small>
                        <strong>{e.task}</strong>
                        {e.problem && <small>原因 · {e.problem}</small>}
                        {e.detail && <small>{e.detail}</small>}
                      </button>
                      <Pencil />
                    </article>
                  ))}
              </section>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="hh-floors">
            {(["全部", ...floors] as const).map((f) => (
              <button
                key={f}
                aria-pressed={f === floor}
                onClick={() => setFloor(f)}
              >
                {f}
              </button>
            ))}
          </div>
          <label className="hh-find">
            <Search />
            <input
              aria-label="搜尋家電"
              placeholder="搜尋家電、品牌、型號或房間"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {maintenance ? (
            <section className="panel hh-box">
              <h2>保養與保固時程</h2>
              <p>保養到期當天、保固到期前 30 天開始提醒。</p>
              {tasks.filter((r) => list.some((d) => d.id === r.owner)).map(row)}
              {!tasks.some((r) => list.some((d) => d.id === r.owner)) && (
                <p>尚無符合條件的時程。</p>
              )}
              <a className="hh-back" href="#/home/devices">
                到家電清單設定週期 <ChevronRight />
              </a>
            </section>
          ) : (
            <div className="hh-grid">
              {floors.map((f) => {
                if (floor !== "全部" && floor !== f) return null;
                const items = list.filter((d) => d.floor === f);
                if (
                  !items.length &&
                  (query || (f === "待分類" && floor === "全部"))
                )
                  return null;
                return (
                  <section className="panel hh-box" key={f}>
                    <div className="bar">
                      <h2>
                        {f} <small>{items.length} 台</small>
                      </h2>
                      <button
                        aria-label={f + "新增家電"}
                        onClick={() => open("新增家電", { floor: f })}
                      >
                        <Plus />
                      </button>
                    </div>
                    {items.map((d) => {
                      const Icon = icon(d.name);
                      const count = alerts.filter(
                        (r) => r.owner === d.id,
                      ).length;
                      return (
                        <button
                          key={d.id}
                          className="hh-row"
                          onClick={() => select(d.id)}
                        >
                          <Icon />
                          <span className="hh-body">
                            <strong>{d.name}</strong>
                            <small>
                              {[d.room, d.brand, d.model]
                                .filter(Boolean)
                                .join(" · ") || "查看詳細資料"}
                            </small>
                          </span>
                          {count > 0 && (
                            <span className="hh-due">{count} 項</span>
                          )}
                          {(d.manual || d.official) && (
                            <BookOpen aria-label="有說明書" />
                          )}
                          <ChevronRight />
                        </button>
                      );
                    })}
                    {!items.length && (
                      <button
                        className="hh-empty"
                        onClick={() => open("新增家電", { floor: f })}
                      >
                        加入這層的第一台家電
                      </button>
                    )}
                  </section>
                );
              })}
              {query && !list.length && <p>找不到符合的家電。</p>}
            </div>
          )}
        </>
      )}
      {setup && (
        <Sheet title="家電資料來源" close={close}>
          <div className="hh hh-source">
            <p>
              家電表每次編輯會新增一列，相同編號以最後一列為準。請勿重排行序。
            </p>
            <p>
              本機資料只在這個瀏覽器，未包含在首頁設定備份。建立新表會複製本機資料，連接既有表會切換來源，不合併資料。
            </p>
            <p>
              Google
              會要求所有試算表的讀寫權限。此功能只操作指定家電表，授權僅保留在此分頁。
            </p>
            <label>
              家電表連結或 ID
              <input value={url} onChange={(e) => setUrl(e.target.value)} />
            </label>
            <Button
              variant="primary"
              disabled={!ready || busy || !url}
              onClick={() =>
                run(() => connectHouse(url, false), "已同步家電表")
              }
            >
              {id && id === url ? "連線並更新" : "連接既有表"}
            </Button>
            {!id && (
              <Button
                disabled={!ready || busy}
                onClick={() =>
                  run(() => connectHouse("", true), "已建立並連接家電表")
                }
              >
                建立 Google 試算表
              </Button>
            )}
            {id && (
              <>
                {external(
                  "https://docs.google.com/spreadsheets/d/" + id + "/edit",
                  "開啟家電表",
                )}
                <Button
                  disabled={busy}
                  onClick={() => {
                    disconnect();
                    setBook(undefined);
                    close();
                  }}
                >
                  鎖定雲端資料
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    run(async () => useLocal(), "已切換至本機資料")
                  }
                >
                  切回本機
                </Button>
              </>
            )}
            {busy && <p role="status">連線中…</p>}
            {error && <p role="alert">{error}</p>}
          </div>
        </Sheet>
      )}
      {edit && dialog && (
        <Sheet title={edit.title} close={close}>
          <form className="hh hh-form" onSubmit={save}>
            {"floor" in dialog ? (
              <>
                {field("name", "家電名稱", "text", true, "例如客廳冷氣")}
                <div className="hh-pair">
                  <label>
                    樓層
                    <select name="floor" defaultValue={dialog.floor}>
                      {floors.map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                  </label>
                  {field("room", "位置", "text", false, "客廳、臥室")}
                </div>
                <div className="hh-pair">
                  {field("brand", "品牌")}
                  {field("model", "型號")}
                </div>
                <h3>
                  <BookOpen />
                  使用說明書
                </h3>
                {field(
                  "manual",
                  "PDF 連結",
                  "url",
                  false,
                  "貼上 Google Drive 分享連結",
                )}
                {field("official", "原廠說明書網址", "url")}
                <details>
                  <summary>購買與保固</summary>
                  <div className="hh-pair">
                    {field("purchase", "購買日期", "date")}
                    {field("price", "購買金額", "number")}
                  </div>
                  {field("store", "購買通路")}
                  {field("warranty", "保固到期日", "date")}
                  {field("proof", "保固證明網址", "url")}
                </details>
                <details>
                  <summary>客服與備註</summary>
                  {field("phone", "客服電話", "tel")}
                  {field("support", "報修網址", "url")}
                  {field("notes", "備註")}
                </details>
              </>
            ) : "months" in dialog ? (
              <>
                {field("task", "保養項目", "text", true, "例如更換濾芯")}
                {field("first", "首次到期日", "date", true)}
                {field("months", "間隔月數", "number", true)}
                <p>有完成紀錄後，從最近一次完成日往後推算。</p>
              </>
            ) : (
              <>
                {field("day", "完成日期", "date", true)}
                {field("task", "項目", "text", true)}
                {dialog.type === "維修" && field("problem", "故障原因")}
                {field("detail", "處理方式")}
                {field("price", "費用", "number")}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <Button variant="primary" disabled={busy} type="submit">
              {busy ? "儲存中…" : "儲存"}
            </Button>
          </form>
        </Sheet>
      )}
    </section>
  );
}
