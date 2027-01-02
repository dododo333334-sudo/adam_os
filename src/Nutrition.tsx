import { useState, useEffect, useRef } from "react";
import {
  Flame,
  Beef,
  Wheat,
  Droplet,
  Camera,
  Plus,
  Pencil,
  Trash2,
} from "lucide-react";
import { prepareGoogle, requestMealEditor } from "./finance/oauth";
import "./nutrition.css";

type Row = string[];
const groups: [string, RegExp, string][] = [
  [
    "全穀雜糧類",
    /飯|米|粥|麵|吐司|燕麥|地瓜|馬鈴薯|玉米|南瓜|芋頭|饅頭|蕎麥|紅豆|綠豆/,
    "#ca892d",
  ],
  [
    "豆魚蛋肉類",
    /雞|豬|牛肉|羊肉|鴨|肉|蛋|魚|鮭|鮪|蝦|蟹|豆漿|豆腐|豆乾|毛豆|黑豆|黃豆|乳清|花枝|魷/,
    "#d26b55",
  ],
  ["乳品類", /牛奶|鮮乳|鮮奶|優格|優酪|起司|乳酪|奶粉|保久乳/, "#679eda"],
  [
    "蔬菜類",
    /菜|青江|花椰|菠菜|筍|菇|蘑|瓜|蘿蔔|青椒|甜椒|茄子|番茄|蕃茄|洋蔥|木耳/,
    "#509b67",
  ],
  [
    "水果類",
    /香蕉|芭樂|番石榴|橘|柳丁|柳橙|蘋果|葡萄|莓|梨|奇異果|鳳梨|西瓜|木瓜|哈密瓜|芒果|桃|荔枝|柑|柚|棗|櫻|檸檬|火龍果|蓮霧/,
    "#cf6083",
  ],
  [
    "油脂與堅果種子類",
    /堅果|核桃|腰果|杏仁|花生|酪梨|芝麻|橄欖油|奶油|葵花|南瓜子|奇亞籽|食用油/,
    "#9773be",
  ],
  ["組合餐／未分類", /$^/, "#8794a6"],
];
function groupIndex(name: string) {
  const title = name.split(/[（(]/)[0];
  if (/[、+＋]|套餐|便當/.test(title)) return 6;
  if (/南瓜子|核桃/.test(title)) return 5;
  if (/西瓜|木瓜|哈密瓜/.test(title)) return 4;
  const found = groups.findIndex(([, pattern]) => pattern.test(title));
  return found < 0 ? 6 : found;
}
const labels = ["熱量", "蛋白質", "碳水", "脂肪"];
const sources: Record<string, string> = {
  營養標示: "高",
  秤重: "高",
  個人餐盤照片: "中",
  整桌合菜: "低",
  文字估算: "低",
};
const blank = ["早餐", "", "", "", "", "", "文字估算", ""];
const favoriteHeader = [
  "餐點與份量",
  "熱量 (kcal)",
  "蛋白質 (g)",
  "碳水 (g)",
  "脂肪 (g)",
  "來源",
];
function fromFavorite(r: Row, meal = "早餐") {
  return [
    meal,
    ...Array.from({ length: 5 }, (_, i) => r[i] ?? ""),
    Object.hasOwn(sources, r[5]) ? r[5] : "文字估算",
    "",
  ];
}
const ranges = [
  "飲食明細!A:K",
  "飲食目標!A:G",
  "菜單!A:B",
  "個人設定!A:B",
  "常用餐點!A:F",
  "食物資料庫!A:F",
];
const day = (date = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(date);
function sum(rows: Row[], i: number) {
  return Math.round(rows.reduce((n, r) => n + Number(r[i + 3]), 0) * 10) / 10;
}
function saved() {
  try {
    return localStorage.getItem("adam-os.meals") || "";
  } catch {
    return "";
  }
}
// Only the sheet ID persists. Never share a grant with finance or another sheet.
type Session = { id: string; token: string; until: number };
let session: Session | undefined;
let expiry = 0;
function forget() {
  clearTimeout(expiry);
  session = undefined;
}
async function authorize(automatic: boolean) {
  await prepareGoogle();
  let timer = 0;
  try {
    return await Promise.race([
      requestMealEditor(automatic),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          () => reject(Error("timeout")),
          automatic ? 10000 : 90000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
export function Nutrition() {
  const [link, setLink] = useState(saved),
    [date, setDate] = useState(day),
    [tab, setTab] = useState(0);
  const [data, setData] = useState<Row[][]>(),
    [msg, message] = useState(""),
    [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Row>(blank),
    [edit, setEdit] = useState<Row>(),
    [open, setOpen] = useState(false);
  const grant = useRef<Session | undefined>(undefined),
    active = useRef(false),
    lock = useRef(false),
    form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    active.current = true;
    if (id && saved() === id) connect(true);
    else prepareGoogle().catch(() => message("Google 載入失敗，請重新整理。"));
    return () => {
      active.current = false;
    };
  }, []);
  const id = link
    .trim()
    .match(
      /^(?:https:\/\/docs\.google\.com\/spreadsheets\/d\/)?([\w-]{20,})(?:[/?#].*)?$/,
    )?.[1];
  async function api(path: string, method = "GET", row?: (string | number)[]) {
    const current = grant.current;
    if (!current || current.id !== id || current.until <= Date.now()) {
      grant.current = undefined;
      throw Error("請重新授權後再操作。");
    }
    const response = await fetch(
      "https://sheets.googleapis.com/v4/spreadsheets/" +
        id +
        "/values" +
        (path.startsWith(":") ? "" : "/") +
        path,
      {
        method,
        headers: {
          Authorization: "Bearer " + current.token,
          ...(row ? { "Content-Type": "application/json" } : {}),
        },
        body: row ? JSON.stringify({ values: [row] }) : undefined,
      },
    );
    if (response.status === 401) {
      if (session === current) forget();
      grant.current = undefined;
      throw Error("請重新授權後再操作。");
    }
    if (!response.ok) throw Error("試算表存取失敗，請檢查權限與分頁。");
    return response.json();
  }
  async function read(checkFavorites = false) {
    const result = await api(
      ":batchGet?" + new URLSearchParams(ranges.map((r) => ["ranges", r])),
    );
    const tables: Row[][] = result.valueRanges.map(
      (v: { values?: Row[] }) => v.values || [],
    );
    if (
      tables[0][0]?.[10] !== "紀錄 ID" ||
      tables[1][0]?.[1] !== "適用日" ||
      tables[2][0]?.[1] !== "課表"
    )
      throw Error("請使用已設定飲食明細的健身紀錄試算表。");
    if (
      checkFavorites &&
      !favoriteHeader.every((h, i) => tables[4]?.[0]?.[i] === h)
    )
      throw Error("常用餐點欄位已變動，未寫入。");
    return tables.map((t) => t.slice(1));
  }
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    message("");
    try {
      await action();
    } catch (e) {
      message(
        e instanceof Error && e.message.includes("。")
          ? e.message
          : "連線中斷或授權取消，請先更新確認紀錄。",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function connect(automatic = false) {
    run(async () => {
      if (!id) throw Error("請貼上健身紀錄 Google 試算表網址。");
      if (session?.id === id && session.until > Date.now()) {
        grant.current = session;
      } else {
        const result = await authorize(automatic).catch(() => {
          throw Error(
            automatic
              ? "無法自動連線，請按「使用 Google 連接」。"
              : "授權未完成，請再試一次。",
          );
        });
        if (!active.current) return;
        const lifetime = Number(result.expires_in) * 1000;
        if (!result.access_token || !Number.isFinite(lifetime) || lifetime <= 0)
          throw Error("授權已失效，請重新連接。");
        grant.current = {
          id,
          token: result.access_token,
          until: Date.now() + lifetime,
        };
      }
      const next = await read();
      if (!active.current || !grant.current || (automatic && saved() !== id))
        return;
      forget();
      session = grant.current;
      expiry = window.setTimeout(forget, session.until - Date.now());
      setData(next);
      try {
        localStorage.setItem("adam-os.meals", id);
      } catch {
        message("此瀏覽器無法記住試算表。");
      }
    });
  }
  const [
    rows = [],
    goals = [],
    plan = [],
    settings = [],
    favorites = [],
    foods = [],
  ] = data || [];
  const choices = [...favorites, ...foods].filter((r) => r[0]?.trim());
  const [target, setTarget] = useState<{ index: number; row: Row }>();
  const managing = tab === 3;
  function startFavorite(row?: Row, index = -1) {
    message("");
    setTab(3);
    setTarget(row && index >= 0 ? { index, row } : undefined);
    setDraft(row ? fromFavorite(row) : blank);
    setOpen(true);
    requestAnimationFrame(() => form.current?.querySelector("input")?.focus());
  }
  function writeFavorite(remove = false, selected = target) {
    if (
      remove &&
      (!selected ||
        !confirm("確定刪除「" + selected.row[0] + "」？已記錄的餐點會保留。"))
    )
      return;
    run(async () => {
      const fresh = await read(true);
      const list = fresh[4];
      if (
        selected &&
        JSON.stringify(list[selected.index]) !== JSON.stringify(selected.row)
      ) {
        setData(fresh);
        throw Error("原餐點已變動，請取消後重新選取。");
      }
      const name = draft[1].trim();
      if (
        !remove &&
        list.some((r, i) => i !== selected?.index && r[0]?.trim() === name)
      ) {
        setData(fresh);
        throw Error("已有同名餐點，請更名或編輯原餐點。");
      }
      const index = selected?.index ?? list.findIndex((r) => !r.some(Boolean));
      const n = (index < 0 ? list.length : index) + 2;
      const values = remove
        ? Array(6).fill("")
        : [name, ...draft.slice(2, 6).map(Number), draft[6]];
      await api(
        encodeURIComponent("常用餐點!A" + n + ":F" + n) +
          "?valueInputOption=RAW",
        "PUT",
        values,
      );
      setOpen(false);
      setTarget(undefined);
      try {
        const latest = await read(true);
        setData(latest);
        const result = latest[4][n - 2] || [];
        message(
          (
            remove
              ? !result.some(Boolean)
              : result[0] === name &&
                result[5] === draft[6] &&
                values.slice(1, 5).every((v, i) => Number(result[i + 1]) === v)
          )
            ? remove
              ? "已刪除常用餐點。"
              : "已儲存常用餐點。"
            : "請更新後核對常用餐點。",
        );
      } catch {
        message("已寫入，請更新核對，勿重複送出。");
      }
    });
  }
  const events = rows.filter((r) => r[0] === date),
    meals = events.filter((r) => r[1] !== "完成");
  const closed = events.at(-1)?.[1] === "完成";
  const kind = plan.some((r) => r[0] === date && r[1]) ? "訓練日" : "休息日";
  const goal = goals
    .filter((r) => r[0] && r[0] <= date && [kind, "每日"].includes(r[1]))
    .sort(
      (a, b) =>
        b[0].localeCompare(a[0]) ||
        Number(b[1] === kind) - Number(a[1] === kind),
    )[0];
  const totals = labels.map((_, i) => sum(meals, i));
  function begin(row?: Row) {
    setDraft(row ? [...row.slice(1, 8), row[9] || ""] : blank);
    setEdit(row);
    setOpen(true);
    requestAnimationFrame(() => form.current?.querySelector("select")?.focus());
  }
  function change(i: number, v: string) {
    setDraft(draft.map((a, j) => (i === j ? v : a)));
  }
  function save(finish = false) {
    run(async () => {
      const fresh = await read();
      if (
        JSON.stringify(fresh[0].filter((r) => r[0] === date)) !==
        JSON.stringify(events)
      ) {
        setData(fresh);
        throw Error("當日資料已更新，請核對後再儲存。");
      }
      const key = crypto.randomUUID();
      const row = finish
        ? [date, "完成", "", "", "", "", "", "", "", "", key]
        : [
            date,
            draft[0],
            draft[1].trim(),
            ...draft.slice(2, 6).map(Number),
            draft[6],
            sources[draft[6]],
            draft[7],
            edit?.[10] || key,
          ];
      const index = edit
        ? fresh[0].findIndex(
            (r) =>
              r[10] === edit[10] && JSON.stringify(r) === JSON.stringify(edit),
          )
        : -1;
      if (edit && (index < 0 || !edit[10]))
        throw Error("原紀錄已變更或缺少 ID，請重新選取。");
      const n = index + 2;
      await api(
        encodeURIComponent(
          edit ? "飲食明細!A" + n + ":K" + n : "飲食明細!A:K",
        ) +
          (edit
            ? "?valueInputOption=RAW"
            : ":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS"),
        edit ? "PUT" : "POST",
        row,
      );
      setOpen(false);
      setEdit(undefined);
      try {
        setData(await read());
        message(finish ? "已標記全日完成。" : "已儲存。");
      } catch {
        message("已寫入，請更新核對，勿重複送出。");
      }
    });
  }
  const editor = open && (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        if (draft[1].trim()) {
          if (managing) writeFavorite();
          else save();
        }
      }}
    >
      <fieldset disabled={busy}>
        {!managing && (
          <>
            <label>
              餐別
              <select
                value={draft[0]}
                onChange={(e) => change(0, e.target.value)}
              >
                {["早餐", "午餐", "晚餐", "點心", "宵夜"].map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            {choices.length > 0 && (
              <label>
                帶入常用餐點或食物
                <select
                  value=""
                  onChange={(e) => {
                    const r = choices[Number(e.target.value)];
                    if (r) setDraft(fromFavorite(r, draft[0]));
                  }}
                >
                  <option value="" disabled>
                    選擇一份
                  </option>
                  {choices.map((r, i) => (
                    <option key={i} value={i}>
                      {r[0]}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        <label>
          食物與份量
          <input
            required
            pattern=".*\S.*"
            value={draft[1]}
            onChange={(e) => change(1, e.target.value)}
            placeholder="白飯一碗、雞腿一支、青菜半碗"
          />
        </label>
        <div className="numbers">
          {labels.map((l, i) => (
            <label key={l}>
              {l} ({i ? "g" : "kcal"})
              <input
                required
                type="number"
                inputMode="decimal"
                min="0"
                step="0.1"
                value={draft[i + 2]}
                onChange={(e) => change(i + 2, e.target.value)}
              />
            </label>
          ))}
        </div>
        <label>
          資料來源
          <select value={draft[6]} onChange={(e) => change(6, e.target.value)}>
            {Object.entries(sources).map(([s, v]) => (
              <option key={s} value={s}>
                {s} · 可信度{v}
              </option>
            ))}
          </select>
        </label>
        {!managing && (
          <label>
            備註
            <input
              placeholder="已含續飯半碗，雞皮沒吃"
              value={draft[7]}
              onChange={(e) => change(7, e.target.value)}
            />
          </label>
        )}
        <div className="mline">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setEdit(undefined);
              setTarget(undefined);
              message("");
            }}
          >
            取消
          </button>
          <button className="solid">
            {managing ? "儲存常用餐點" : "儲存餐點"}
          </button>
        </div>
      </fieldset>
    </form>
  );
  return (
    <div className="meal">
      <div className="mline">
        <h1>飲食管理</h1>
        {data && (
          <button disabled={busy} onClick={() => connect()}>
            {grant.current ? "更新" : "重新授權"}
          </button>
        )}
      </div>
      <div role="status">{busy ? "同步中…" : msg}</div>
      {!data && busy ? null : !data ? (
        <section>
          <h2>連接健身紀錄</h2>
          <p>
            使用 Google 帳號授權讀寫試算表。此裝置只記住試算表
            ID，下次開啟會自動嘗試連線。
          </p>
          <label>
            試算表網址
            <input
              type="text"
              disabled={busy}
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="貼上 workout-log 網址"
            />
          </label>
          <button className="solid" disabled={busy} onClick={() => connect()}>
            使用 Google 連接
          </button>
        </section>
      ) : (
        <>
          <div className="mline">
            <input
              aria-label="紀錄日期"
              type="date"
              value={date}
              max={day()}
              disabled={busy || open}
              onChange={(e) => {
                if (e.target.value && e.target.value <= day()) {
                  setDate(e.target.value);
                  message("");
                }
              }}
            />
            <span>
              {kind} ·{" "}
              {closed ? "已完成" : meals.length ? "記錄中" : "尚未記錄"}
            </span>
          </div>
          <div className="choices">
            {["每日飲食", "近七天", "教練目標", "常用餐點"].map((s, i) => (
              <button
                key={s}
                aria-pressed={tab === i}
                disabled={open || busy}
                onClick={() => {
                  setTab(i);
                  message("");
                }}
              >
                {s}
              </button>
            ))}
          </div>
          {managing ? (
            <>
              <div className="mline">
                <h2>
                  {open
                    ? target
                      ? "編輯常用餐點"
                      : "新增常用餐點"
                    : "常用餐點"}
                </h2>
                {!open && (
                  <button
                    className="solid"
                    disabled={busy}
                    onClick={() => startFavorite()}
                  >
                    <Plus size={18} />
                    新增餐點
                  </button>
                )}
              </div>
              {editor}
              {!open && !favorites.some((r) => r[0]?.trim()) && (
                <section>
                  把固定早餐或常喝的飲料存成一份，下次記一餐就能直接帶入。
                </section>
              )}
              {!open &&
                groups.map(([label, , tone], g) => {
                  const items = favorites
                    .map((r, i) => ({ r, i }))
                    .filter(({ r }) => r[0]?.trim() && groupIndex(r[0]) === g);
                  if (!items.length) return null;
                  return (
                    <div className="foodGroup" key={label}>
                      <h2>
                        <i style={{ background: tone }} />
                        {label} <small>{items.length}</small>
                      </h2>
                      <div className="foodGrid">
                        {items.map(({ r, i }) => {
                          const title = r[0].split(/[（(]/)[0] || r[0];
                          return (
                            <section key={i}>
                              <details>
                                <summary>
                                  <b>{title}</b>
                                  <small>
                                    {r[1]} kcal · 蛋白質 {r[2]} g
                                  </small>
                                </summary>
                                {title !== r[0] && <p>{r[0]}</p>}
                                <p>
                                  碳水 {r[3]} g · 脂肪 {r[4]} g
                                </p>
                                <small>{r[5] || "未標示來源"}</small>
                              </details>
                              <div>
                                <button
                                  className="solid"
                                  aria-label="帶入記一餐"
                                  title="帶入記一餐"
                                  disabled={busy}
                                  onClick={() => {
                                    message("");
                                    setTab(0);
                                    begin();
                                    setDraft(fromFavorite(r));
                                  }}
                                >
                                  <Plus size={18} />
                                </button>
                                <button
                                  aria-label="編輯"
                                  title="編輯"
                                  disabled={busy}
                                  onClick={() => startFavorite(r, i)}
                                >
                                  <Pencil size={16} />
                                </button>
                                <button
                                  aria-label="刪除"
                                  title="刪除"
                                  disabled={busy}
                                  onClick={() =>
                                    writeFavorite(true, { row: r, index: i })
                                  }
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </section>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
            </>
          ) : tab === 1 ? (
            <section>
              <h2>七日紀錄</h2>
              <p>僅將標記完成的日期納入平均。</p>
              {(() => {
                const complete: Row[][] = [];
                const list = Array.from({ length: 7 }, (_, i) => {
                  const d = day(new Date(Date.parse(date) - i * 86400000)),
                    items = rows.filter((r) => r[0] === d),
                    done = items.at(-1)?.[1] === "完成",
                    food = items.filter((r) => r[1] !== "完成");
                  if (done && food.length) complete.push(food);
                  return (
                    <button
                      key={d}
                      onClick={() => {
                        setDate(d);
                        setTab(0);
                      }}
                    >
                      {d.slice(5)} ·{" "}
                      {food.length
                        ? sum(food, 0) +
                          " kcal ／ " +
                          sum(food, 1) +
                          " g 蛋白質"
                        : "無紀錄"}
                      {done ? " ✓" : ""}
                    </button>
                  );
                });
                return (
                  <>
                    {complete.length > 0 && (
                      <strong>
                        {complete.length} 天平均 ·{" "}
                        {Math.round(sum(complete.flat(), 0) / complete.length)}{" "}
                        kcal ／{" "}
                        {Math.round(sum(complete.flat(), 1) / complete.length)}{" "}
                        g 蛋白質
                      </strong>
                    )}
                    {list}
                  </>
                );
              })()}
            </section>
          ) : (
            <>
              <div className="macros">
                {labels.map((l, i) => {
                  const Icon = [Flame, Beef, Wheat, Droplet][i],
                    unit = i ? "g" : "kcal";
                  const target = Number(
                    goal?.[2 + i] ||
                      settings.find((r) => r[0] === "每日" + l + "目標")?.[1],
                  );
                  const diff = Math.round((target - totals[i]) * 10) / 10;
                  return (
                    <section key={l}>
                      <div className="mline">
                        <Icon size={18} />
                        {l}
                      </div>
                      <strong>{meals.length ? totals[i] : "—"}</strong> {unit}
                      {target > 0 ? (
                        <>
                          <progress
                            max={target}
                            value={totals[i]}
                            aria-label={l}
                          />
                          <small>
                            目標 {target} · {diff < 0 ? "超出" : "剩"}{" "}
                            {Math.abs(diff)} {unit}
                          </small>
                        </>
                      ) : (
                        <small>尚未設定目標</small>
                      )}
                    </section>
                  );
                })}
              </div>
              {tab === 2 ? (
                <section>
                  <h2>{kind}飲食目標</h2>
                  <p>
                    {goal
                      ? goal[0] + " 起適用 · " + (goal[6] || goal[1])
                      : "目前沿用個人設定。未設定的項目先觀察兩週，讓教練比對完整日、體重趨勢及訓練表現。"}
                  </p>
                  <a href="#/fitness/coach">查看健身教練週報 →</a>
                </section>
              ) : (
                <>
                  <div className="mline">
                    <h2>餐點明細</h2>
                    {!open && (
                      <button
                        className="solid"
                        disabled={busy}
                        onClick={() => begin()}
                      >
                        <Plus size={18} />
                        記一餐
                      </button>
                    )}
                  </div>
                  {editor}
                  {!meals.length && !open && (
                    <section>
                      <Camera />
                      <h2>家常菜怎麼記？</h2>
                      把自己的餐盤照片傳給秘書長，說明餐別、續飯和剩菜。請秘書長寫入飲食明細後按「更新」，或在這裡手動填入估算值。
                    </section>
                  )}
                  {meals.map((r, i) => (
                    <section key={i}>
                      <div className="mline">
                        <b>
                          {r[1]} · {r[2]}
                        </b>
                        <button
                          disabled={busy || open}
                          onClick={() => begin(r)}
                        >
                          修正
                        </button>
                      </div>
                      <p>
                        {r[3]} kcal · 蛋白質 {r[4]} g · 碳水 {r[5]} g · 脂肪{" "}
                        {r[6]} g
                      </p>
                      <button
                        disabled={busy || open}
                        onClick={() => startFavorite([...r.slice(2, 7), r[7]])}
                      >
                        存為常用餐點
                      </button>
                      <small>
                        {r[7]} ／ 可信度{r[8]}　{r[9]}
                      </small>
                    </section>
                  ))}
                  {!!meals.length && !closed && !open && (
                    <button disabled={busy} onClick={() => save(true)}>
                      這天記完了
                    </button>
                  )}
                </>
              )}
            </>
          )}
          <button
            disabled={busy}
            onClick={() => {
              forget();
              grant.current = undefined;
              setData(undefined);
              setLink("");
              setEdit(undefined);
              setDraft(blank);
              setOpen(false);
              message("");
              try {
                localStorage.removeItem("adam-os.meals");
              } catch {
                /* Storage unavailable */
              }
            }}
          >
            中斷連線並清除試算表 ID
          </button>
        </>
      )}
    </div>
  );
}
