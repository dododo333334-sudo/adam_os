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
export const schema = z
  .object({
    version: z.literal(1),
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
export type State = z.infer<typeof schema>;
export type Group = z.infer<typeof group>;
export type Tool = z.infer<typeof tool>;
export const initial: State = {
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
  initial.groups.push({ id: cat, name, color, icon: icon++ });
  names.forEach((name) =>
    initial.tools.push({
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
export const key = "adam-os.v1";
export function read() {
  try {
    return schema.parse(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return initial;
  }
}
