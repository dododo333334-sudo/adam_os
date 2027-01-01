import { builtIns } from "./shortcuts";
import { z } from "zod";
import {
  HeartPulse,
  Dumbbell,
  Activity,
  Utensils,
  Wallet,
  BookOpen,
  ChartPie,
  TrendingUp,
  CreditCard,
  House,
  Wrench,
  ShieldCheck,
  Lightbulb,
  Boxes,
  Car,
  CarFront,
  Bike,
  Flower2,
  Heart,
  Plane,
  Map,
  ShoppingCart,
  BriefcaseBusiness,
  Settings2,
  Gauge,
  FileText,
  Sparkles,
  Bot,
  Zap,
  MessageSquare,
  Globe,
  Calendar,
  Music,
  Camera,
  Folder,
  Star,
  ListChecks,
  Repeat2,
  IdCard,
  CalendarHeart,
  BellRing,
} from "lucide-react";
export const icons = [
  HeartPulse,
  Dumbbell,
  Activity,
  Utensils,
  Wallet,
  BookOpen,
  ChartPie,
  TrendingUp,
  CreditCard,
  House,
  Wrench,
  ShieldCheck,
  Lightbulb,
  Boxes,
  Car,
  CarFront,
  Bike,
  Flower2,
  Heart,
  Plane,
  Map,
  ShoppingCart,
  BriefcaseBusiness,
  Settings2,
  Gauge,
  FileText,
  Sparkles,
  Bot,
  Zap,
  MessageSquare,
  Globe,
  Calendar,
  Music,
  Camera,
  Folder,
  Star,
  ListChecks,
  Repeat2,
  IdCard,
  CalendarHeart,
  BellRing,
];
export const colors = [
  "#ed5471",
  "#19a77c",
  "#ee942d",
  "#397fef",
  "#9463df",
  "#5284a1",
  "#5361d9",
  "#d95d36",
];
const id = z.string().regex(/^[\w-]{1,80}$/);
const group = z.object({
  id,
  name: z.string().trim().min(1).max(50),
  icon: z.number().int().min(0).lt(icons.length),
  color: z.number().int().min(0).lt(colors.length),
});
export function safe(s: string) {
  if (!s) return true;
  try {
    const u = new URL(s);
    return (
      /^https:\/\/[^/]/i.test(s) &&
      !/[\s\\]/.test(s) &&
      !u.username &&
      !u.password &&
      !Array.from(u.searchParams.keys()).some((k) =>
        /token|password|api.?key|secret/i.test(k),
      )
    );
  } catch {
    return false;
  }
}
const tool = group.extend({
  cat: id,
  url: z.string().max(2048).refine(safe),
  description: z.string().max(300),
  hidden: z.boolean(),
  blank: z.boolean(),
});
const stored = z
  .object({
    version: z.literal(1),
    travelMenu: z.literal(1).optional(),
    lifeMenu: z.literal([1, 2, 3]).optional(),
    theme: z.enum(["系統", "淺色", "深色"]),
    groups: z.array(group),
    tools: z.array(tool),
    favorites: z.array(id),
  })
  .refine(({ groups, tools, favorites }) => {
    const ids = [...groups, ...tools].map((x) => x.id);
    const catalog = [...tools, ...builtIns(groups, tools)];
    return (
      new Set(ids).size === ids.length &&
      new Set(favorites).size === favorites.length &&
      favorites.every((f) => catalog.some((t) => t.id === f)) &&
      tools.every((t) => groups.some((g) => g.id === t.cat))
    );
  });
export type State = z.infer<typeof stored>;
export type Group = z.infer<typeof group>;
export type Tool = z.infer<typeof tool>;
const legacy: State = {
  version: 1,
  theme: "系統",
  groups: [],
  tools: [],
  favorites: ["t1", "t5", "t7", "t15", "t20"],
};
let icon = 0;
[
  "健康管理|健身紀錄|身體健康|飲食管理",
  "財務管理|個人記帳|資產管理|股票分析|信用卡管理",
  "居家管理|居家維護|家電保固|智慧家庭|家庭庫存",
  "車輛管理|RAV4|JET SL",
  "生活管理|婚禮籌備|蜜月旅費|旅行規劃|購物清單",
  "工作工具|儀控工程工具箱|渦輪表管理|工作報告",
  "AI 與自動化|AI 助理管理|自動化任務|Prompt 管理",
].forEach((row, color) => {
  const [name, ...names] = row.split("|"),
    cat = "g" + color;
  legacy.groups.push({ id: cat, name, color, icon: icon++ });
  names.forEach((name) =>
    legacy.tools.push({
      id: "t" + icon,
      name,
      color: icon === 7 ? 3 : icon === 15 ? 2 : color,
      icon: icon++,
      cat,
      description: "",
      url: "",
      blank: true,
      hidden: false,
    }),
  );
});
// Keep the original tool IDs and icon indices stable for other categories.
const lifeItems = [
  ["life-today", "今日行程", Calendar],
  ["life-tasks", "待辦事項", ListChecks],
  ["life-repeat", "週期性提醒", Repeat2],
  ["life-documents", "證件管理", IdCard],
  ["life-events", "重大事件", CalendarHeart],
  ["life-alerts", "跨中心提醒", BellRing],
] as const;

function upgradeLife(state: State): State {
  const group = state.groups.find((g) => g.id === "g4");
  if (state.lifeMenu || group?.name !== "生活管理") return state;
  const tools = state.tools.filter((t) => {
    // Keep custom links, edits, and manually starred tools.
    if (
      t.cat !== group.id ||
      t.id === "t19" ||
      (t.id !== "t20" && state.favorites.includes(t.id))
    )
      return true;
    const old = legacy.tools.find((v) => v.id === t.id && v.cat === group.id);
    return (
      !old || (Object.keys(old) as (keyof Tool)[]).some((k) => old[k] !== t[k])
    );
  });
  const ids = new Set([...state.groups, ...tools].map((t) => t.id));
  const additions: Tool[] = [];
  for (const [id, name, icon] of lifeItems) {
    if (tools.some((t) => t.cat === group.id && t.name === name)) continue;
    let next: string = id;
    for (let i = 1; ids.has(next); i++) next = id + "-" + i;
    additions.push({
      id: next,
      name,
      icon: icons.indexOf(icon),
      color: group.color,
      cat: group.id,
      description: "",
      url: "",
      blank: true,
      hidden: false,
    });
  }
  const at = tools.findIndex((t) => t.cat === group.id);
  tools.splice(at < 0 ? tools.length : at, 0, ...additions);
  const today = tools.find((t) => t.cat === group.id && t.name === "今日行程")!;
  const favorites = state.favorites.map((id) =>
    id === "t20" && !ids.has(id) ? today.id : id,
  );
  return { ...state, lifeMenu: 1, tools, favorites: [...new Set(favorites)] };
}

function retireWedding(state: State): State {
  if (state.lifeMenu !== 1) return state;
  const wedding = state.tools.find(
    (t) => t.id === "t18" && t.cat === "g4" && t.name === "婚禮籌備",
  );
  if (!wedding) return { ...state, lifeMenu: 2 };
  // Preserve saved links and notes in Manage Tools, outside the launcher.
  const tools = wedding.url || wedding.description
    ? state.tools.map((t) => t === wedding ? { ...t, hidden: true } : t)
    : state.tools.filter((t) => t !== wedding);
  return {
    ...state,
    lifeMenu: 2,
    tools,
    favorites: state.favorites.filter((id) => id !== wedding.id),
  };
}

function mergeLife(state: State): State {
  if (state.lifeMenu !== 2) return state;
  const life = state.groups.find((g) => g.id === "g4");
  if (life?.name !== "生活管理") return state;
  // A custom backup may have removed the original household category.
  const home = state.groups.find((g) => g.id === "g2") ??
    state.groups.find((g) => g.name === "居家管理") ??
    { ...life, name: "居家管理", icon: icons.indexOf(House) };
  const groups = home.id === life.id
    ? state.groups.map((g) => g === life ? home : g)
    : state.groups.filter((g) => g !== life);
  const tools: Tool[] = [];
  const removed = new Set<string>();
  for (const tool of state.tools) {
    if (tool.cat !== life.id) {
      tools.push(tool);
      continue;
    }
    const obsolete = lifeItems.some(([id, name]) =>
      id !== "life-documents" && tool.name === name &&
      (tool.id === id || tool.id.startsWith(id + "-")),
    );
    if (obsolete && !tool.url && !tool.description) {
      removed.add(tool.id);
      continue;
    }
    tools.push({ ...tool, cat: home.id, hidden: obsolete || tool.hidden });
    if (obsolete) removed.add(tool.id);
  }
  return {
    ...state, lifeMenu: 3, groups, tools,
    favorites: state.favorites.filter((id) => !removed.has(id)),
  };
}

const japanGuide = "https://dododo333334-sudo.github.io/japan-travel/";

function addTravel(state: State): State {
  if (state.travelMenu) return state;
  const ids = new Set([...state.groups, ...state.tools].map((x) => x.id));
  function unused(base: string) {
    let id = base;
    for (let i = 1; ids.has(id); i++) id = base + "-" + i;
    return id;
  }
  const existing = state.groups.find((g) => g.name === "旅行管理");
  const travel = existing ?? {
    id: unused("travel"),
    name: "旅行管理",
    icon: icons.indexOf(Plane),
    color: 4,
  };
  // Keep device-specific links, favorite IDs and visibility when moving tools.
  const honeymoon = state.tools.find((t) => t.id === "t19" && t.name === "蜜月旅費")
    ?? state.tools.find((t) => t.name === "蜜月旅費");
  const guide = state.tools.find(
    (t) => t.url === japanGuide || t.url === japanGuide.slice(0, -1),
  );
  const tools = state.tools.map((t) =>
    t === honeymoon || t === guide ? { ...t, cat: travel.id } : t,
  );
  if (!guide) {
    const at = tools.findIndex((t) => t.id === honeymoon?.id);
    tools.splice(at < 0 ? tools.length : at, 0, {
      id: unused("japan-travel"),
      name: "日本旅行手冊",
      cat: travel.id,
      icon: icons.indexOf(Map),
      color: travel.color,
      url: japanGuide,
      blank: true,
      hidden: false,
      description: "名古屋、高山、上高地、京都、大阪 · 行程與旅費",
    });
  }
  return {
    ...state,
    travelMenu: 1,
    groups: existing ? state.groups : [...state.groups, travel],
    tools,
  };
}

export const schema = stored
  .transform(upgradeLife)
  .transform(retireWedding)
  .transform(mergeLife)
  .transform(addTravel);
export const initial = schema.parse(legacy);
export const key = "adam-os.v1";
export function read() {
  try {
    return schema.parse(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return initial;
  }
}
