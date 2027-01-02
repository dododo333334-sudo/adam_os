import type { Group, Tool } from "./model";

export const accountRoutes = [
  "#/finance/accounts",
  "#/finance/accounts/cards",
  "#/finance/accounts/loans",
  "#/finance/accounts/history",
];
export const transactionRoute = "#/finance/analysis/transactions";

export type LinkTool = Tool & {
  path?: string;
  builtIn?: boolean;
  center?: boolean;
  keywords?: string;
};
const destinations = new Map([
  ["t1", ["#/fitness", "健身中心", "今日訓練 訓練紀錄"]],
  ["t2", ["#/fitness/body", "健身中心", "身體變化 體重 體脂"]],
  ["t3", ["#/nutrition", "每日營養", "營養 熱量 蛋白質 餐點"]],
  ["t5", [transactionRoute, "財務中心", "交易查詢 記一筆"]],
  ["t6", [accountRoutes[0], "財務中心", "帳戶管理"]],
  ["t8", [accountRoutes[1], "財務中心", "刷卡 卡費"]],
  ["t10", ["#/home/maintenance", "居家維護", "保養 維修 保固"]],
  ["t11", ["#/home/devices", "家電管理", "家電保固 使用說明書 樓層"]],
  ["t16", ["#/vehicles/jet-sl", "加油與保養", "機車 95 油耗 里程 JET SL 125"]],
]);

export function shortcut(t: Tool): LinkTool {
  if (t.id === "t13" && t.name === "家庭庫存" && !t.url) {
    return {
      ...t,
      url: "https://dododo333334-sudo.github.io/home-stock/",
      keywords: "家用庫存 HomeStock 補貨",
    };
  }
  const target = destinations.get(t.id);
  if (!target || t.url) return t;
  const [path, center, keywords] = target;
  return {
    ...t,
    path,
    name: t.id === "t11" && t.name === "家電保固" ? "家電管理" : t.name,
    keywords: keywords + " " + center,
    description: t.description || center,
  };
}

const pages: [string, string, string, string, number][] = [
  ["fitness", "g0", "健身中心", "#/fitness", 1],
  ["training", "g0", "訓練分析", "#/fitness/training", 2],
  ["coach", "g0", "教練分析", "#/fitness/coach", 26],
  ["finance", "g1", "財務中心", "#/finance", 6],
  ["analysis", "g1", "消費分析", "#/finance/analysis", 7],
  ["budget", "g1", "預算管理", "#/finance/budget", 4],
  ["loans", "g1", "貸款管理", accountRoutes[2], 5],
  ["history", "g1", "資產歷史", accountRoutes[3], 7],
  ["reconcile", "g1", "對帳", "#/finance/reconcile", 31],
  ["advisor", "g1", "財務顧問", "#/finance/advisor", 26],
];
export function builtIns(groups: Group[], tools: Tool[]): LinkTool[] {
  return pages.flatMap(([key, cat, name, path, icon]) => {
    const g = groups.find((x) => x.id === cat);
    const id = "os-" + key;
    if (!g || tools.some((t) => t.id === id)) return [];
    const center = key === "fitness" || key === "finance";
    return [
      {
        id,
        cat,
        name,
        path,
        icon,
        color: g.color,
        center,
        builtIn: true,
        hidden: false,
        url: "",
        blank: false,
        keywords:
          key === "coach" ? "AI 教練 恢復" : key === "budget" ? "財務目標" : "",
        description: center ? "總覽" : cat === "g0" ? "健身中心" : "財務中心",
      },
    ];
  });
}
