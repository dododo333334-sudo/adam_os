import { safe } from "./model";
import { prepareGoogle, clientId } from "./finance/oauth";
import { z } from "zod";

export const floors = ["1樓", "2樓", "3樓", "4樓", "5樓", "待分類"] as const;
const text = z.string().trim().max(2048);
const name = text.min(1);
const date = z.union([z.literal(""), z.iso.date()]);
const link = text.refine(safe);
const cost = z.string().regex(/^(?:\d{1,10}(?:\.\d{1,2})?)?$/);
export const device = z.object({
  id: name,
  floor: z.enum(floors),
  room: text,
  name,
  brand: text,
  model: text,
  purchase: date,
  price: cost,
  store: text,
  warranty: date,
  proof: link,
  manual: link,
  official: link,
  phone: text,
  support: link,
  notes: text,
});
export const plan = z.object({
  id: name,
  owner: name,
  task: name,
  first: z.iso.date(),
  months: z.string().regex(/^(?:[1-9]\d?|1[01]\d|120)$/),
});
export const entry = z.object({
  id: name,
  owner: name,
  type: z.enum(["保養", "維修"]),
  task: name,
  day: z.iso.date(),
  problem: text,
  detail: text,
  price: cost,
  planId: text,
});
export type Device = z.infer<typeof device>;
export type Plan = z.infer<typeof plan>;
export type Entry = z.infer<typeof entry>;
export type Item = Device | Plan | Entry;
const book = z.object({
  devices: z.array(device),
  plans: z.array(plan),
  entries: z.array(entry),
});
export type Book = z.infer<typeof book>;
export const blank: Book = { devices: [], plans: [], entries: [] };
const tables = [
  {
    key: "devices",
    title: "家電",
    fields: Object.keys(device.shape),
    labels:
      "編號|樓層|位置|名稱|品牌|型號|購買日期|金額|通路|保固到期|保固證明|說明書 PDF|原廠說明書|客服電話|報修網址|備註",
  },
  {
    key: "plans",
    title: "週期",
    fields: Object.keys(plan.shape),
    labels: "編號|家電編號|項目|首次到期|間隔月數",
  },
  {
    key: "entries",
    title: "紀錄",
    fields: Object.keys(entry.shape),
    labels: "編號|家電編號|類型|項目|日期|故障原因|處理方式|費用|週期編號",
  },
] as const;
type Table = (typeof tables)[number];
function values(t: Table, item: Item) {
  return t.fields.map((k) => (item as Record<string, string>)[k]);
}
function validate(raw: unknown) {
  const b = book.parse(raw);
  const devices = new Set(b.devices.map((d) => d.id));
  if (
    b.plans.some((p) => !devices.has(p.owner)) ||
    b.entries.some(
      (e) =>
        !devices.has(e.owner) ||
        (e.planId &&
          !b.plans.some((p) => p.id === e.planId && p.owner === e.owner)),
    )
  )
    throw Error("資料編號無法對應，請檢查試算表。");
  return b;
}
export const dayOf = (d: Date) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(d);
function later(day: string, months: number) {
  const d = new Date(day + "T00:00:00Z");
  const n = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months, 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  d.setUTCDate(Math.min(n, last.getUTCDate()));
  return d.toISOString().slice(0, 10);
}
export function schedule(b: Book, today: string) {
  const rows: {
    owner: string;
    title: string;
    due: string;
    last: string;
    plan?: Plan;
    alert: boolean;
  }[] = [];
  for (const p of b.plans) {
    const last =
      b.entries
        .filter((e) => e.planId === p.id && e.type === "保養")
        .map((e) => e.day)
        .sort()
        .at(-1) || "";
    const due = last ? later(last, +p.months) : p.first;
    rows.push({
      owner: p.owner,
      title: p.task,
      due,
      last,
      plan: p,
      alert: due <= today,
    });
  }
  for (const d of b.devices)
    if (d.warranty) {
      const days = (Date.parse(d.warranty) - Date.parse(today)) / 86400000;
      if (days >= 0)
        rows.push({
          owner: d.id,
          title: "保固到期",
          due: d.warranty,
          last: "",
          alert: days <= 30,
        });
    }
  return rows.sort((a, b) => a.due.localeCompare(b.due));
}
const localKey = "adam-os.household.v1";
const sheetKey = "adam-os.household.sheet";
export function sheetId() {
  try {
    return localStorage.getItem(sheetKey) || "";
  } catch {
    return "";
  }
}
export function localBook() {
  const raw = localStorage.getItem(localKey);
  return raw ? validate(JSON.parse(raw)) : blank;
}
let cloud: { id: string; data: Book } | undefined;
let grant: { token: string; expires: number } | undefined;
let expiry = 0;
export function disconnect() {
  clearTimeout(expiry);
  grant = undefined;
  cloud = undefined;
}
export function currentBook() {
  if (grant && grant.expires <= Date.now()) disconnect();
  const id = sheetId();
  if (!id) return localBook();
  return cloud?.id === id && grant ? cloud.data : undefined;
}
export function houseCount(today: string) {
  try {
    const b = currentBook();
    return b ? schedule(b, today).filter((r) => r.alert).length : undefined;
  } catch {
    return undefined;
  }
}
export function prepareHouse() {
  return prepareGoogle();
}
async function authorize() {
  if (grant && grant.expires > Date.now() + 10000) return;
  const scope = "https://www.googleapis.com/auth/spreadsheets";
  const gis = (
    window as unknown as {
      google: {
        accounts: {
          oauth2: {
            initTokenClient(o: {
              client_id: string;
              scope: string;
              include_granted_scopes: boolean;
              callback: (r: {
                scope: string;
                access_token: string;
                expires_in: number;
              }) => void;
              error_callback: () => void;
            }): { requestAccessToken: () => void };
          };
        };
      };
    }
  ).google;
  await new Promise<void>((resolve, reject) => {
    let done = false;
    const fail = () => {
      done = true;
      clearTimeout(timer);
      reject(Error("未取得試算表權限，請重新連線。"));
    };
    const timer = window.setTimeout(fail, 90000);
    gis.accounts.oauth2
      .initTokenClient({
        client_id: clientId,
        scope,
        include_granted_scopes: false,
        error_callback: fail,
        callback: (r) => {
          if (done) return;
          if (
            !r.access_token ||
            !r.scope?.split(" ").includes(scope) ||
            !(+r.expires_in > 0)
          )
            return fail();
          done = true;
          clearTimeout(timer);
          disconnect();
          const ms = +r.expires_in * 1000;
          grant = { token: r.access_token, expires: Date.now() + ms };
          expiry = window.setTimeout(disconnect, ms);
          resolve();
        },
      })
      .requestAccessToken();
  });
}
const root = "https://sheets.googleapis.com/v4/spreadsheets";
async function api(path: string, body?: unknown) {
  if (!grant || grant.expires <= Date.now())
    throw Error("請重新連線 Google 試算表。");
  const session = grant;
  const res = await fetch(root + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
    headers: {
      Authorization: "Bearer " + grant.token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (session !== grant || session.expires <= Date.now())
    throw Error("授權已結束，請重新連線確認結果。");
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) disconnect();
    throw Error("無法存取家電表，請確認帳號與權限。");
  }
  return res.json();
}
async function readSheet(id: string) {
  if (!/^[\w-]{20,120}$/.test(id))
    throw Error("請貼上有效的 Google 試算表連結。");
  const query = new URLSearchParams();
  for (const t of tables)
    query.append(
      "ranges",
      t.title + "!A1:" + String.fromCharCode(64 + t.fields.length),
    );
  const res = await api("/" + id + "/values:batchGet?" + query);
  const data: Record<string, unknown> = {};
  tables.forEach((t, i) => {
    const [header, ...rows]: string[][] = res.valueRanges[i].values ?? [];
    if (header?.join("|") !== t.labels)
      throw Error("試算表欄位不符，請選擇 Adam OS 家電表。");
    // Edits append a new revision. Keep the last row per stable ID.
    const latest = new Map<string, Record<string, string>>();
    for (const row of rows) {
      if (!row.some(Boolean)) continue;
      latest.set(
        row[0],
        Object.fromEntries(t.fields.map((f, j) => [f, row[j] ?? ""])),
      );
    }
    data[t.key] = [...latest.values()];
  });
  return validate(data);
}
export async function connectHouse(url: string, create: boolean) {
  const id = url
    .trim()
    .match(
      /^(?:https:\/\/docs\.google\.com\/spreadsheets\/d\/)?([\w-]{20,120})(?:[/?#].*)?$/,
    )?.[1];
  if (!create && !id) throw Error("請貼上家電表網址。");
  const previousId = sheetId();
  const source = create ? localBook() : blank;
  await authorize();
  let target = id!;
  if (create) {
    const sheets = tables.map((t) => ({
      properties: {
        title: t.title,
        gridProperties: { frozenRowCount: 1, frozenColumnCount: 1 },
      },
      data: [
        {
          rowData: [
            t.labels.split("|"),
            ...source[t.key].map((item) => values(t, item)),
          ].map((row, index) => ({
            values: row.map((v) => ({
              userEnteredValue: { stringValue: v },
              userEnteredFormat: index
                ? {}
                : {
                    backgroundColor: { red: 0.05, green: 0.32, blue: 0.34 },
                    textFormat: {
                      bold: true,
                      foregroundColor: { red: 1, green: 1, blue: 1 },
                    },
                  },
            })),
          })),
          columnMetadata: t.fields.map((_, i) => ({
            pixelSize: i < 2 ? 155 : 140,
          })),
        },
      ],
    }));
    target = (
      await api("", {
        properties: {
          title: "Adam OS｜家電與居家維護",
          timeZone: "Asia/Taipei",
          locale: "zh_TW",
        },
        sheets,
      })
    ).spreadsheetId;
  }
  const data = await readSheet(target);
  if (previousId !== sheetId()) throw Error("家電表已切換，請重新整理。");
  localStorage.setItem(sheetKey, target);
  cloud = { id: target, data };
  return data;
}
export function useLocal() {
  disconnect();
  localStorage.removeItem(sheetKey);
  return localBook();
}
export async function saveItem(base: Book, item: Item) {
  const table =
    "floor" in item ? tables[0] : "months" in item ? tables[1] : tables[2];
  const id = sheetId();
  if (id && (!grant || cloud?.id !== id)) throw Error("請先重新連線。");
  const latest = id ? await readSheet(id) : localBook();
  const previous = (b: Book) => b[table.key].find((x) => x.id === item.id);
  if (JSON.stringify(previous(latest)) !== JSON.stringify(previous(base)))
    throw Error("此筆資料已變動，請重新整理後再編輯。");
  const next = validate({
    ...latest,
    [table.key]: [...latest[table.key].filter((x) => x.id !== item.id), item],
  });
  if (!id) {
    localStorage.setItem(localKey, JSON.stringify(next));
    return next;
  }
  if (id !== sheetId()) throw Error("資料來源已變更，請重新整理。");
  await api(
    "/" +
      id +
      "/values/" +
      encodeURIComponent(
        table.title + "!A1:" + String.fromCharCode(64 + table.fields.length),
      ) +
      ":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS",
    { values: [values(table, item)] },
  );
  cloud = { id, data: next };
  return next;
}
