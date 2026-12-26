import { type Row, number, volume } from "../fitnessData";
const defaults = [
  ["坐姿器械胸推（掛槓片）", "胸大肌", "前三角、肱三頭"],
  ["插銷器械胸推", "胸大肌", "前三角、肱三頭"],
  ["插銷式上斜胸推", "上胸", "前三角、肱三頭"],
  ["器械坐姿上胸推（掛槓片）", "上胸", "前三角、肱三頭"],
  ["器械斜躺肩推（插銷）", "前三角、中三角", "肱三頭、上胸"],
  ["器械側平舉", "中三角", "斜方肌上部"],
  ["站立式側平舉機（插銷）", "中三角", "斜方肌上部"],
  [
    "反向飛鳥",
    "後三角",
    "菱形肌、斜方肌中部",
    "蝴蝶機反向飛鳥｜反向飛鳥（第二台）",
  ],
  [
    "器械下拉（橫握把）",
    "背闊肌",
    "大圓肌、菱形肌、肱二頭、後三角",
    "器械把手下拉（插銷）｜滑輪下拉（橫握把）",
  ],
  [
    "器械下拉（雙單握把）",
    "背闊肌",
    "大圓肌、菱形肌、肱二頭、後三角",
    "下拉（雙單握把）",
  ],
  ["寬握 Cable 下拉", "背闊肌", "大圓肌、菱形肌、肱二頭、後三角"],
  [
    "器械划船（插銷）",
    "背闊肌、菱形肌、斜方肌中下部",
    "後三角、肱二頭",
    "坐姿划船機（插銷）｜划船（公斤機）",
  ],
  [
    "Newtech M-Torture 2-way row（掛槓片）",
    "背闊肌、菱形肌、斜方肌中下部",
    "後三角、肱二頭",
  ],
  ["器械二頭彎舉", "肱二頭", "肱肌、前臂"],
  ["Cable 二頭彎舉（繩索）", "肱二頭", "肱肌、前臂"],
  ["Cable 三頭下壓", "肱三頭"],
  ["器械捲腹", "腹直肌", "腹斜肌"],
  ["腿推機", "股四頭、臀大肌", "內收肌、腿後肌群"],
  ["腿伸屈機", "股四頭"],
  ["坐姿腿彎舉", "腿後肌群", "小腿腓腸肌"],
  ["髖外展機", "臀中肌、臀小肌"],
];
function expand(s = "") {
  return s
    .replaceAll("臀中肌、臀小肌", "臀側")
    .replaceAll("斜方肌中下部", "斜方肌中部、斜方肌下部")
    .split("、")
    .filter(Boolean)
    .flatMap((x) =>
      x === "胸大肌"
        ? ["胸大肌", "上胸"]
        : x === "臀側"
          ? ["臀中肌、臀小肌"]
          : [x.trim()],
    );
}
export function catalog(extra: Row[] = []) {
  const db = new Map<string, { main: string[]; assist: string[] }>(),
    aliases = new Map<string, string>();
  function add([name, m, s, old]: string[]) {
    if (!name) return;
    db.set(name, { main: expand(m), assist: expand(s) });
    for (const alias of old?.split("｜") || [])
      if (alias.trim()) aliases.set(alias.trim(), name);
  }
  defaults.forEach(add);
  extra.forEach((r) =>
    add(
      ["統一名稱", "主要肌群", "次要肌群", "舊名稱（以｜分隔）"].map((h) =>
        String(r[h] ?? "").trim(),
      ),
    ),
  );
  const canonical = (n: string) => aliases.get(n) || n;
  function role(n: string, m: string) {
    const groups = db.get(canonical(n));
    return groups?.main.includes(m) ? 2 : groups?.assist.includes(m) ? 1 : 0;
  }
  return { canonical, role, names: [...db.keys()] };
}
export function historyByDay(rows: Row[]) {
  const grouped = new Map<string, Row[]>();
  for (const r of rows) {
    const d = String(r.日期);
    if (!grouped.has(d)) grouped.set(d, []);
    grouped.get(d)!.push(r);
  }
  return [...grouped]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, sets]) => {
      const amounts = sets.map(volume);
      return {
        day,
        sets: sets.sort((a, b) => Number(a.第幾組) - Number(b.第幾組)),
        total: amounts.includes(null)
          ? null
          : amounts.reduce<number>((a, x) => a + Number(x), 0),
      };
    });
}
export function countRows(rows: Row[], plan: boolean) {
  return rows.reduce((sum, r) => sum + (plan ? (number(r.組數) ?? 0) : 1), 0);
}
