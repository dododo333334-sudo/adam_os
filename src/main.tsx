import {
  accountRoutes,
  transactionRoute,
  shortcut,
  builtIns,
  type LinkTool,
} from "./shortcuts";
import {
  useState,
  useEffect,
  useRef,
  useLayoutEffect,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Bell,
  House,
  ChartPie,
  Wallet,
  Landmark,
  ScanLine,
  Sparkles,
  LayoutGrid,
  Search,
  Settings,
  Moon,
  Sun,
  ChevronRight,
  Plus,
  Pencil,
  Star,
  Download,
  Upload,
  RotateCcw,
  Monitor,
  ArrowUpRight,
  EyeOff,
  Layers,
  SlidersHorizontal,
} from "lucide-react";
import {
  read,
  initial,
  key,
  schema,
  icons,
  colors,
  type Group,
  type Tool,
  type State,
} from "./model";
import { Editor } from "./Editor";

import { Sheet, Sort, Button } from "./ui";
import "./style.css";
import { Fitness, fitnessTabs, fitnessIcons } from "./Fitness";
import { onLock } from "./finance/session";
import { Finance, financeCounts } from "./finance/Finance";
import { Nutrition } from "./Nutrition";
import { Scooter, serviceCount } from "./Scooter";
import { Household } from "./Household";
import { houseCount } from "./household";
const routes = [
  "",
  "#/tools",
  "#/search",
  "#/settings",
  "#/fitness",
  "#/fitness/training",
  "#/fitness/body",
  "#/fitness/coach",
  "#/finance",
  "#/finance/analysis",
  "#/finance/budget",
  "#/finance/accounts",
  "#/finance/reconcile",
  "#/finance/advisor",
  "#/vehicles/jet-sl",
  "#/home/devices",
  "#/home/maintenance",
  "#/nutrition",
];
const spendingRoute = "#/finance/alerts";
function currentPage(hash: string) {
  if (accountRoutes.includes(hash)) return 11;
  if (hash === spendingRoute) return 8;
  if (hash === transactionRoute) return 9;
  return Math.max(0, routes.indexOf(hash));
}
const pages = ["首頁", "全部工具", "搜尋", "設定"];
function Badge({ x }: { x: Group }) {
  const I = icons[x.icon];
  return (
    <span
      className="badge"
      style={{ "--tone": colors[x.color] } as CSSProperties}
    >
      <I />
    </span>
  );
}
function Reminders({ date }: { date: Date }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const finance = useSyncExternalStore(onLock, () => financeCounts);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(date);
  const counts = finance?.day === today ? finance : undefined;
  const rows: [string, string, number | undefined][] = counts
    ? [
      ["待核對付款", "#/finance/reconcile", counts.pending],
      ["信用卡提醒", "#/finance/accounts/cards", counts.cards],
      ["消費提醒", spendingRoute, counts.alerts],
    ]
    : [["財務中心", "#/finance", undefined]];
  rows.push(["JET SL 到期保養", "#/vehicles/jet-sl", serviceCount]);
  rows.push(["居家保養與保固", "#/home/maintenance", houseCount(today)]);
  const total = rows.reduce((sum, [, , count]) => sum + (count ?? 0), 0);
  return (
    <>
      <button
        ref={trigger}
        className="reminder-bell"
        aria-label={total ? `跨中心提醒，${total} 項待處理` : "跨中心提醒"}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Bell />
        {total > 0 && <span aria-hidden="true">{total > 99 ? "99+" : total}</span>}
      </button>
      {open && (
        <Sheet title="跨中心提醒" close={() => setOpen(false)} returnFocus={trigger}>
          <div className="reminder-list">
            <p>{total ? `已同步的項目中有 ${total} 項待處理` :
              rows.every(([, , n]) => n !== undefined) ? "目前沒有待處理事項" :
              "開啟各中心同步資料後，這裡會顯示提醒。"}</p>
            {rows.map(([label, href, count]) => (
              <a key={label} href={href} onClick={() => setOpen(false)}>
                {label}
                <span>{count === undefined ? "尚未同步" : count ? count + " 項" : "無待辦"}</span>
                <ChevronRight size={18} />
              </a>
            ))}
            <p>依本次開啟各中心時讀取的資料統計。財務只計本月，鎖定後隱藏。</p>
          </div>
        </Sheet>
      )}
    </>
  );
}

function App() {
  const [s, set] = useState(read),
    [hash, setHash] = useState(location.hash),
    [folder, openFolder] = useState(""),
    [mode, M] = useState(""),
    [edit, E] = useState<Group | Tool>(),
    [query, Q] = useState(""),
    [filter, F] = useState(""),
    [date, D] = useState(new Date());
  const page = currentPage(hash);
  const [night, N] = useState(
    matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const m = matchMedia("(prefers-color-scheme: dark)"),
      fn = () => N(m.matches);
    m.addEventListener("change", fn);
    const id = setInterval(() => D(new Date()), 15000);
    return () => {
      clearInterval(id);
      m.removeEventListener("change", fn);
    };
  }, []);
  const folderButton = useRef<HTMLButtonElement>(null);
  const categoryBar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (page === 1) {
      categoryBar.current?.querySelector(".active")?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    }
  }, [page, filter]);
  const dark = s.theme === "系統" ? night : s.theme === "深色";
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  function save(p: Partial<State>) {
    const next = { ...s, ...p };
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      alert("無法寫入本機空間，請先匯出備份。");
    }
    set(next);
  }
  const { tools, groups, favorites } = s;
  const scooter = hash === "#/vehicles/jet-sl";
  const finance = page >= 8 && page <= 13;
  const fitness = page >= 4 && page < 8;
  const entry = tools.find((t) => t.id === "t1");
  const catalog = [...builtIns(groups, tools), ...tools.map(shortcut)];
  const fav = favorites.map((id) => catalog.find((t) => t.id === id)!);
  function go(i: number, sub = 0) {
    const next =
      i === 11
        ? accountRoutes[sub]
        : i === 9 && sub === 1
          ? transactionRoute
          : routes[i];
    if (location.hash !== next)
      history.pushState(null, "", location.pathname + location.search + next);
    openFolder("");
    setHash(next);
    F("");
    Q("");
    M("");
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    const sync = () => {
      openFolder("");
      setHash(location.hash);
      F("");
      Q("");
      M("");
      E(undefined);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  function add(group = false) {
    const g = groups.find((x) => x.id === filter) || groups[0],
      base = { name: "", icon: 34, id: "", color: 3 };
    E(
      group || !g
        ? base
        : {
            ...base,
            icon: 30,
            color: g.color,
            cat: g.id,
            hidden: false,
            description: "",
            blank: true,
            url: "",
          },
    );
  }
  function launch(t: LinkTool, big = false) {
    const body = (
      <>
        <Badge x={t} />
        <span className="min-w-0 truncate">
          {t.name}
          {big && (
            <small>
              {t.path || t.url ? t.description || "開啟網站" : "尚未設定"}
            </small>
          )}
        </span>
        {!big &&
          (t.path ? (
            <ChevronRight />
          ) : t.url ? (
            <ArrowUpRight />
          ) : (
            <small>尚未設定</small>
          ))}
      </>
    );
    const props = {
      className: big ? "quick panel" : "row",
      title: t.description || t.name,
    };
    if (t.path)
      return (
        <a {...props} key={t.id} href={t.path}>
          {body}
        </a>
      );
    return t.url ? (
      <a
        {...props}
        key={t.id}
        href={t.url}
        target={t.blank ? "_blank" : "_self"}
        rel="noopener noreferrer"
      >
        {body}
      </a>
    ) : (
      <button
        {...props}
        key={t.id}
        onClick={() => E(tools.find((v) => v.id === t.id))}
      >
        {body}
      </button>
    );
  }
  const selected = groups.find((g) => g.id === folder);
  const visible = catalog.filter((t) => !t.hidden);
  const primary = visible.filter(
    (t) =>
      t.center ||
      t.path === "#/vehicles/jet-sl" ||
      !t.path ||
      t.cat !== (t.path.startsWith("#/fitness") ? "g0" : "g1"),
  );
  const children = primary.filter((t) => t.cat === folder);
  const term = query.trim().toLowerCase();
  const results =
    page === 2 && term
      ? visible.filter((t) =>
          [
            t.name,
            t.description,
            t.keywords,
            groups.find((g) => g.id === t.cat)?.name,
          ]
            .join(" ")
            .toLowerCase()
            .includes(term),
        )
      : primary;
  function star(t: Tool) {
    const active = favorites.includes(t.id);
    return (
      <button
        className="pen"
        aria-label={(active ? "取消收藏" : "收藏") + t.name}
        aria-pressed={active}
        onClick={() =>
          save({
            favorites: active
              ? favorites.filter((id) => id !== t.id)
              : [...favorites, t.id],
          })
        }
      >
        <Star
          fill={active ? "#f6b83f" : "none"}
          stroke={active ? "#f6b83f" : "currentColor"}
        />
      </button>
    );
  }
  const manage = (x: Group | LinkTool) => {
    const fixed = "builtIn" in x && x.builtIn;
    return (
      <>
        <button
          className="grow justify-start overflow-hidden"
          disabled={fixed}
          onClick={() => E(tools.find((t) => t.id === x.id) ?? x)}
        >
          <Badge x={x} />
          <span className="truncate">{x.name}</span>
          {"hidden" in x && x.hidden && <EyeOff />}
        </button>
        {"cat" in x && star(x)}
        {!fixed && (
          <button
            aria-label="編輯"
            onClick={() => E(tools.find((t) => t.id === x.id) ?? x)}
          >
            <Pencil />
          </button>
        )}
      </>
    );
  };
  const settings = (
    <div className="settings">
      <h2>外觀</h2>
      <div className="panel flex p-2">
        {(["系統", "淺色", "深色"] as const).map((theme, i) => {
          const I = [Monitor, Sun, Moon][i];
          return (
            <Button
              key={theme}
              className={"flex-1 " + (s.theme === theme ? "active" : "")}
              onClick={() => save({ theme })}
            >
              <I />
              {i ? theme : "跟隨系統"}
            </Button>
          );
        })}
      </div>
      <h2>個人化</h2>
      <div className="panel">
        {["管理工具", "管理分類", "編輯常用工具"].map((a, i) => {
          const I = [LayoutGrid, Layers, Star][i];
          return (
            <button className="row" key={a} onClick={() => M(a)}>
              <I />
              {a}
              <ChevronRight />
            </button>
          );
        })}
      </div>
      <h2>資料與備份</h2>
      <div className="panel">
        <button
          className="row"
          onClick={() => {
            const a = document.createElement("a");
            a.download = "adam-backup.json";
            a.href = URL.createObjectURL(
              new Blob([JSON.stringify(s, null, 2)], {
                type: "application/json",
              }),
            );
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 60000);
          }}
        >
          <Download />
          匯出 JSON 備份
        </button>
        <button
          className="row"
          onClick={() => document.getElementById("file")?.click()}
        >
          <Upload />
          匯入 JSON 備份
        </button>
        <input
          hidden
          id="file"
          type="file"
          accept=".json"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const data = schema.parse(JSON.parse(await file.text()));
              if (confirm("以備份覆蓋目前設定？")) save(data);
            } catch {
              alert("備份格式或網址無效，未變更設定。");
            }
          }}
        />
        <button
          className="row danger"
          onClick={() =>
            confirm("還原預設設定會清除所有自訂內容，確定繼續？") &&
            save(initial)
          }
        >
          <RotateCcw />
          還原預設設定
        </button>
      </div>
      <p>設定僅保存在此瀏覽器，請定期備份。請勿儲存密碼、金鑰或敏感資料。</p>
    </div>
  );
  return (
    <>
      <header>
        <div className="wrap bar">
          <button className="brand" onClick={() => go(0)}>
            <img width="34" src={import.meta.env.BASE_URL + "logo.svg"} />
            Adam OS
          </button>
          <nav
            aria-label={
              finance ? "財務中心" : fitness ? "健身中心" : "主要導覽"
            }
          >
            {(finance
              ? ["總覽", "分析", "預算", "帳戶", "對帳", "顧問"]
              : fitness
                ? fitnessTabs
                : pages
            ).map((a, i) => {
              const index = finance ? i + 8 : fitness ? i + 4 : i;
              const I = finance
                ? [House, ChartPie, Wallet, Landmark, ScanLine, Sparkles][i]
                : fitness
                  ? fitnessIcons[i]
                  : [House, LayoutGrid, Search, Settings][i];
              return (
                <Button
                  key={a}
                  aria-current={index === page ? "page" : undefined}
                  className={index === page ? "active" : ""}
                  onClick={() => go(index)}
                >
                  <I />
                  {a}
                </Button>
              );
            })}
          </nav>
          <div className="flex items-center gap-4">
            {page === 0 && <Reminders date={date} />}
            <button
              aria-label="切換主題"
              onClick={() => save({ theme: dark ? "淺色" : "深色" })}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              className="avatar"
              aria-label="個人設定"
              onClick={() => go(3)}
            >
              A
            </button>
          </div>
        </div>
      </header>
      <main
        className="wrap"
        key={finance ? "finance" : fitness ? "fitness" : page}
      >
        {finance ? (
          <Finance
            tab={page - 8}
            sub={
              hash === transactionRoute || hash === spendingRoute
                ? 1
                : Math.max(0, accountRoutes.indexOf(hash))
            }
            go={(i, sub) => go(i + 8, sub)}
            home={() => go(0)}
          />
        ) : fitness ? (
          <Fitness tab={page - 4} tool={entry} date={date} home={() => go(0)} />
        ) : page === 17 ? (
          <Nutrition />
        ) : scooter ? (
          <Scooter />
        ) : page === 15 || page === 16 ? (
          <Household maintenance={page === 16} date={date} />
        ) : page === 0 ? (
          <>
            <h1 className="sr-only">工具分類</h1>
            <div className="folders">
              {groups.map((g) => {
                const list = primary.filter((t) => t.cat === g.id);
                const direct =
                  list.length === 1 && list[0].center
                    ? list[0].path
                    : undefined;
                return (
                  <button
                    type="button"
                    key={g.id}
                    aria-haspopup={direct ? undefined : "dialog"}
                    className="folder panel"
                    style={{ "--tone": colors[g.color] } as CSSProperties}
                    onClick={(e) => {
                      if (direct) {
                        go(currentPage(direct));
                        return;
                      }
                      folderButton.current = e.currentTarget;
                      openFolder(g.id);
                    }}
                  >
                    <Badge x={g} />
                    <strong>{g.name}</strong>
                    <ChevronRight />
                  </button>
                );
              })}
              {!groups.length && (
                <Button className="panel" onClick={() => add(true)}>
                  <Plus />
                  新增分類
                </Button>
              )}
            </div>
            {selected && !edit && (
              <Sheet
                title={selected.name}
                close={() => openFolder("")}
                returnFocus={folderButton}
              >
                <div className="folder-tools">
                  {children.map((t) => launch(t))}
                  {!children.length && <p>這個分類目前沒有可顯示的工具。</p>}
                </div>
              </Sheet>
            )}
          </>
        ) : (
          <>
            <div className="bar">
              <h1>{pages[page]}</h1>
              {page === 1 && (
                <div className="flex gap-2">
                  <Button className="panel" onClick={() => M("管理工具")}>
                    <SlidersHorizontal />
                    管理
                  </Button>
                  <Button variant="primary" onClick={() => add()}>
                    <Plus />
                    新增
                  </Button>
                </div>
              )}
            </div>
            {page === 3 ? (
              settings
            ) : (
              <>
                {page === 1 && !filter && (
                  <>
                    <div className="bar section">
                      <h2>常用工具</h2>
                      <button onClick={() => M("編輯常用工具")}>
                        <Pencil />
                        編輯
                      </button>
                    </div>
                    <div className="favorites">
                      {fav.filter((t) => !t.hidden).map((t) => launch(t, true))}
                      {!fav.some((t) => !t.hidden) && (
                        <Button
                          className="panel"
                          onClick={() => M("編輯常用工具")}
                        >
                          <Plus />
                          加入常用工具
                        </Button>
                      )}
                    </div>
                  </>
                )}
                {page === 2 ? (
                  <input
                    autoFocus
                    type="search"
                    className="my-5"
                    placeholder="搜尋工具、分類或描述"
                    value={query}
                    onChange={(e) => Q(e.target.value)}
                  />
                ) : (
                  <div
                    className="tabs"
                    ref={categoryBar}
                    role="group"
                    aria-label="工具分類"
                  >
                    <Button
                      aria-pressed={!filter}
                      className={!filter ? "active" : ""}
                      onClick={() => F("")}
                    >
                      全部
                    </Button>
                    {groups.map((g) => (
                      <Button
                        key={g.id}
                        aria-pressed={filter === g.id}
                        className={filter === g.id ? "active" : ""}
                        onClick={() => F(g.id)}
                      >
                        {g.name}
                      </Button>
                    ))}
                  </div>
                )}
                <div className="catalog">
                  {groups
                    .filter((g) => !filter || g.id === filter)
                    .map((g) => {
                      const list = results.filter((t) => t.cat === g.id);
                      return list.length ? (
                        <section className="category panel" key={g.id}>
                          <h2 className="heading">
                            <Badge x={g} />
                            {g.name}
                          </h2>
                          {list.map((t) => (
                            <div className="flex items-center" key={t.id}>
                              {launch(t)}
                              {t.builtIn || (page === 2 && t.path) ? (
                                star(t)
                              ) : (
                                <button
                                  className="pen"
                                  aria-label={"編輯" + t.name}
                                  onClick={() =>
                                    E(tools.find((v) => v.id === t.id))
                                  }
                                >
                                  <Pencil />
                                </button>
                              )}
                            </div>
                          ))}
                        </section>
                      ) : null;
                    })}
                </div>
                {!results.some((t) => !filter || filter === t.cat) && (
                  <p>找不到工具</p>
                )}
              </>
            )}
          </>
        )}
      </main>
      {mode && !edit && (
        <Sheet title={mode} close={() => M("")}>
          <div className="flex gap-2 my-3">
            <Button variant="primary" onClick={() => add(mode === "管理分類")}>
              <Plus />
              {mode === "管理分類" || !groups.length ? "新增分類" : "新增工具"}
            </Button>
            <Button
              onClick={() => M(mode === "管理分類" ? "管理工具" : "管理分類")}
            >
              {mode === "管理分類" ? "管理工具" : "管理分類"}
            </Button>
          </div>
          <p>
            拖曳左側把手排序，點名稱編輯。
            {mode !== "管理分類" && "點星號切換收藏。"}
          </p>
          {mode === "管理分類" ? (
            <Sort
              items={groups}
              render={manage}
              save={(groups) => save({ groups })}
            />
          ) : mode === "管理工具" ? (
            groups.map((g) => (
              <section key={g.id}>
                <h3>{g.name}</h3>
                <Sort
                  items={tools.filter((t) => t.cat === g.id)}
                  render={manage}
                  save={(list) =>
                    save({
                      tools: [...tools.filter((t) => t.cat !== g.id), ...list],
                    })
                  }
                />
              </section>
            ))
          ) : (
            <>
              <Sort
                items={fav}
                render={manage}
                save={(list) => save({ favorites: list.map((t) => t.id) })}
              />
              <h3>其他工具</h3>
              {catalog
                .filter((t) => !favorites.includes(t.id))
                .map((t) => (
                  <div className="sort" key={t.id}>
                    {manage(t)}
                  </div>
                ))}
            </>
          )}
        </Sheet>
      )}
      {edit && (
        <Editor
          value={edit}
          state={s}
          close={() => {
            E(undefined);
            F("");
          }}
          save={save}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
