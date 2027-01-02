// Add as a NEW file in the private HomeStock project. Leave Code.gs intact.
// Setup checks the destination and all four books without sending a message.
function setupAdamNotifications() {
  return adamNotice_("setup");
}
function previewAdamNotifications() {
  return adamNotice_("preview");
}
function checkAdamNotifications() {
  return adamNotice_("send");
}
function stopAdamNotifications() {
  return adamNotice_("stop");
}

function adamNotice_(mode) {
  "use strict";
function day(value) {
    return typeof value === "number"
        ? new Date((value - 25569) * 86400000).toISOString().slice(0, 10)
        : value;
}
function dashboard(fuel, service) {
    let totalKm = 0, litres = 0, paid = 0, previous = 0, lastDay = "";
    const log = fuel
        .filter((r) => r.some((x) => x !== ""))
        .map(([date, odo, money, rate], i) => {
        const n = Number(odo), amount = Number(money), price = Number(rate);
        const d = day(date);
        if (!d || !Number.isFinite(n) || n <= previous || d < lastDay)
            throw Error("rows");
        const distance = i ? n - previous : 0;
        const volume = amount > 0 && price > 0 ? amount / price : 0;
        if (distance && volume) {
            totalKm += distance;
            litres += volume;
            paid += amount;
        }
        previous = n;
        lastDay = d;
        return { d, n, amount, price, distance, volume };
    })
        .reverse();
    const jobs = service
        .filter((r) => r.some((x) => x !== ""))
        .map(([name, target, done, date]) => {
        if (!name ||
            !(+target > 0) ||
            !!done !== !!date ||
            (done && !(+done > 0)))
            throw Error("jobs");
        return { name, goal: +target, done: +done || 0, date: day(date) };
    });
    const current = Math.max(previous, ...jobs.map((x) => x.done));
    const pending = jobs.filter((x) => !x.done).sort((a, b) => a.goal - b.goal);
    return {
        log,
        current,
        pending,
        completed: jobs.filter((x) => x.done).reverse(),
        average: litres ? totalKm / litres : 0,
        cost: totalKm ? paid / totalKm : 0,
    };
}
function later(day, months) {
    const d = new Date(day + "T00:00:00Z");
    const n = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() + months, 1);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    d.setUTCDate(Math.min(n, last.getUTCDate()));
    return d.toISOString().slice(0, 10);
}
function schedule(b, today) {
    const rows = [];
    for (const p of b.plans) {
        const last = b.entries
            .filter((e) => e.planId === p.id && e.type === "保養")
            .map((e) => e.day)
            .sort()
            .slice(-1)[0] || "";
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
const budgetColumns = [
    "設定 ID",
    "生效月份",
    "適用範圍",
    "分類",
    "基本額",
    "每出勤日加額",
    "當月調整",
    "修訂版",
    "更新時間",
];
const zone = "Asia/Taipei";
const monthPattern = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
function require_(ok, code = "invalid") {
    if (!ok)
        throw new Error(code);
}
function fields_(object, names) {
    return (object &&
        typeof object === "object" &&
        !Array.isArray(object) &&
        Object.keys(object).sort().join("|") === names.slice().sort().join("|") &&
        names.every((k) => Object.prototype.hasOwnProperty.call(object, k)));
}
function diff_(actual, expected) {
    return Array.from({ length: Math.max(actual.length, expected.length) }, (_, i) => actual[i] === expected[i]
        ? null
        : {
            column: i + 1,
            expected: expected[i] || "不應有欄位",
            actual: actual[i] || "缺少",
        }).filter(Boolean);
}
function read_(sheet, headers) {
    require_(sheet, "missing");
    const [head, ...rows] = sheet.getDataRange().getValues();
    require_(!diff_(head, headers).length, "schema");
    return rows.filter((row) => row.some((v) => v !== ""));
}
function valid_(r) {
    const money = (n) => Number.isSafeInteger(n) && Math.abs(n) <= 1e12;
    return (typeof r.id === "string" &&
        /^[a-zA-Z][\w-]{15,79}$/.test(r.id) &&
        typeof r.month === "string" &&
        monthPattern.test(r.month) &&
        ((r.scope === "總預算" && r.category === "") ||
            (r.scope === "分類" &&
                typeof r.category === "string" &&
                /^[\p{L}][\p{L}\p{N} _-]{0,39}$/u.test(r.category))) &&
        money(r.base) &&
        r.base >= 0 &&
        money(r.daily) &&
        r.daily >= 0 &&
        money(r.adjustment) &&
        Number.isSafeInteger(r.revision) &&
        r.revision > 0);
}
function parseRule_([id, month, scope, category, base, daily, adjustment, revision, updated,]) {
    const r = { id, month, scope, category, base, daily, adjustment, revision };
    require_(valid_(r) && updated instanceof Date && Number.isFinite(updated.getTime()), "schema");
    return r;
}
function calculate_(attendance, rules, month) {
    const days = new Set();
    let observed = false;
    for (const [date, mark] of attendance) {
        require_(date instanceof Date && Number.isFinite(date.getTime()), "schema");
        const day = Utilities.formatDate(date, zone, "yyyy-MM-dd");
        if (day.slice(0, 7) !== month)
            continue;
        require_(typeof mark === "boolean", "marker");
        observed = true;
        if (mark)
            days.add(day);
    }
    if (!observed)
        return null;
    const latest = new Map();
    for (const r of rules) {
        const old = latest.get(r.category);
        if (r.month <= month &&
            (!old ||
                r.month > old.month ||
                (r.month === old.month && r.revision > old.revision)))
            latest.set(r.category, r);
    }
    const limits = Array.from(latest.values(), (r) => ({
        category: r.category,
        amount: r.base + days.size * r.daily + (r.month === month ? r.adjustment : 0),
        revision: r.month === month ? r.revision : 0,
    }));
    return { days: days.size, limits };
}
function rules_(sheet) {
    const rows = read_(sheet, budgetColumns);
    const rules = rows.map(parseRule_);
    const ids = new Set(), versions = new Map();
    for (const r of rules) {
        const k = JSON.stringify([r.month, r.category]);
        require_(!ids.has(r.id) && r.revision === (versions.get(k) || 0) + 1, "schema");
        ids.add(r.id);
        versions.set(k, r.revision);
    }
    return rules;
}
const recordColumns = ["請求 ID", "資料 ID", "修訂版", "內容 JSON", "更新時間"];
function id_(v) {
    return typeof v === "string" && /^[a-zA-Z][\w-]{15,79}$/.test(v);
}
function text_(v) {
    return (typeof v === "string" && v.trim() === v && v.length > 0 && v.length <= 100);
}
function cash_(v) {
    return Number.isSafeInteger(v) && v >= 0 && v <= 1e12;
}
function validateRecord_(goal, d) {
    if (typeof goal === "string")
        return validatePortfolio_(goal, d);
    if (goal) {
        require_(fields_(d, [
            "name",
            "target",
            "date",
            "account",
            "saved",
            "paid",
            "archived",
        ]) &&
            text_(d.name) &&
            cash_(d.target) &&
            d.target > 0 &&
            cash_(d.saved) &&
            cash_(d.paid) &&
            typeof d.archived === "boolean" &&
            (d.account === "" || (text_(d.account) && d.saved === 0)));
        require_(typeof d.date === "string" &&
            (d.date === "" ||
                (/^\d{4}-\d\d-\d\d$/.test(d.date) &&
                    Number.isFinite(Date.parse(d.date)) &&
                    new Date(d.date).toISOString().slice(0, 10) === d.date)));
    }
    else
        require_(fields_(d, ["category", "item", "amount"]) &&
            text_(d.category) &&
            text_(d.item) &&
            cash_(d.amount) &&
            d.amount > 0);
}
function records_(ss, goal) {
    var _a;
    const sheet = ss.getSheetByName(typeof goal === "string"
        ? portfolioTables_()[goal]
        : goal
            ? "財務目標"
            : "固定支出");
    const current = new Map(), requests = new Map();
    for (const [request, id, revision, body] of read_(sheet, recordColumns)) {
        require_(id_(request) &&
            id_(id) &&
            !requests.has(request) &&
            revision === (((_a = current.get(id)) === null || _a === void 0 ? void 0 : _a.revision) || 0) + 1, "schema");
        const data = JSON.parse(body);
        validateRecord_(goal, data);
        current.set(id, { id, revision, ...data });
        requests.set(request, { id, revision, body });
    }
    return { sheet, items: Array.from(current.values()), requests };
}
function accounts_(ss) {
    const sheet = ss.getSheetByName("帳戶");
    require_(sheet, "missing");
    const title = sheet.getRange(1, 1, 1, 7).getValues()[0][4];
    require_(typeof title === "string" && title.startsWith("起始餘額"), "schema");
    const seen = new Set();
    return read_(sheet, [
        "帳戶",
        "收入",
        "支出",
        "淨額",
        title,
        "目前餘額",
        "備註",
    ]).map((row) => {
        const name = row[0], balance = row[5];
        require_(text_(name) && !seen.has(name) && Number.isSafeInteger(balance), "schema");
        seen.add(name);
        return { name, balance };
    });
}
function noteImpact_(raw, kind, amount) {
    if (kind === "內部移轉")
        return { impact: 0 };
    const expense = kind === "支出" ? amount : 0;
    const text = raw.normalize("NFKC").replace(/\s+/g, "");
    if (!text.includes("預算"))
        return { impact: expense };
    const pending = { impact: null };
    const excluded = /不(?:計|列)?入預算/.test(text);
    const rest = text.replace(/不(?:計|列)?入預算/g, "");
    const included = rest.includes("計入預算");
    if ((excluded && included) ||
        /(?:不要|未|非|取消|勿|暫緩|別|免|不再)(?:不?計入預算|總預算)|不總預算|[?]/.test(text))
        return pending;
    const override = text.match(/^預算影響:([+-]?\d+)$/);
    if (override && cash_(Math.abs(Number(override[1]))))
        return { impact: Number(override[1]) };
    if (text.includes("預算影響"))
        return pending;
    const adjustments = new Set();
    const remainder = rest.replace(/總預算(加|減|\+|-):?(?:NT\$|\$)?(金額|\d{1,3}(?:,\d{3})+|\d+)(?!\d|[,.]\d|萬|千|百|%)/gi, (_, op, n) => {
        const value = n === "金額" ? amount : Number(n.replace(/,/g, ""));
        adjustments.add((op === "減" || op === "-" ? -1 : 1) * value);
        return "";
    });
    if (/總預算/.test(remainder) || adjustments.size > 1)
        return pending;
    if (adjustments.size) {
        const delta = Array.from(adjustments)[0];
        return cash_(Math.abs(delta))
            ? { impact: included ? expense : 0, budgetDelta: delta }
            : pending;
    }
    if (excluded)
        return { impact: 0 };
    return included ? { impact: expense } : pending;
}
function transactions_(ss, start, end) {
    const rows = read_(ss.getSheetByName("明細"), [
        "日期",
        "帳戶",
        "收支",
        "分類",
        "項目",
        "金額",
        "備註",
        "家庭",
        "誰付的",
    ]);
    const result = [];
    for (const row of rows) {
        const [date, account, type, category, item, amount, note] = row;
        require_(date instanceof Date && Number.isFinite(date.getTime()), "schema");
        const day = Utilities.formatDate(date, zone, "yyyy-MM-dd");
        if (day.slice(0, 7) < start || day.slice(0, 7) > end)
            continue;
        require_(text_(account) &&
            text_(category) &&
            text_(item) &&
            cash_(amount) &&
            typeof note === "string", "schema");
        const internal = [type, category, item].some((t) => /^(轉帳|轉入|轉出|信用卡繳款|繳信用卡費|信用卡還款|信用卡費繳款|繳卡費|卡費繳款|貸款本金|償還本金|還貸本金)$/.test(t));
        const kind = internal ? "內部移轉" : type;
        require_(["收入", "支出", "內部移轉"].includes(kind), "schema");
        result.push({
            day,
            account,
            kind,
            category,
            item,
            amount,
            ...(row.editor ? { editor: row.editor } : {}),
            ...noteImpact_(note, kind, amount),
            time: date.getTime(),
        });
    }
    return result.sort((a, b) => b.time - a.time);
}
function portfolioTables_() {
    return {
        saveAccount: "帳戶設定",
        saveCard: "信用卡管理",
        saveBill: "信用卡帳單",
        saveLoan: "貸款管理",
        savePayment: "還款紀錄",
    };
}
function dateOnly_(s) {
    return (typeof s === "string" &&
        /^\d{4}-\d\d-\d\d$/.test(s) &&
        Number.isFinite(Date.parse(s)) &&
        new Date(s).toISOString().slice(0, 10) === s);
}
function validatePortfolio_(action, d) {
    const day = (n) => cash_(n) && n >= 1 && n <= 31;
    switch (action) {
        case "saveAccount":
            return require_(fields_(d, ["name", "kind", "rank", "hidden", "liquid"]) &&
                text_(d.name) &&
                ["銀行存款", "現金", "電子支付", "信用卡"].includes(d.kind) &&
                cash_(d.rank) &&
                d.rank <= 9999 &&
                typeof d.hidden === "boolean" &&
                typeof d.liquid === "boolean" &&
                !(d.kind === "信用卡" && d.liquid));
        case "saveCard":
            return require_(fields_(d, ["name", "close", "due", "limit", "debit"]) &&
                text_(d.name) &&
                day(d.close) &&
                day(d.due) &&
                cash_(d.limit) &&
                d.limit > 0 &&
                (d.debit === "" || (text_(d.debit) && d.debit !== d.name)));
        case "saveBill":
            return require_(fields_(d, [
                "card",
                "month",
                "billed",
                "unbilled",
                "paid",
                "status",
                "dueDate",
            ]) &&
                id_(d.card) &&
                typeof d.month === "string" &&
                monthPattern.test(d.month) &&
                cash_(d.billed) &&
                cash_(d.unbilled) &&
                cash_(d.paid) &&
                d.paid <= d.billed &&
                dateOnly_(d.dueDate) &&
                d.dueDate.slice(0, 7) >= d.month &&
                ["未設定", "待扣款", "已扣款", "扣款失敗"].includes(d.status) &&
                (d.status !== "已扣款" || d.paid === d.billed));
        case "saveLoan":
            return require_(fields_(d, [
                "name",
                "kind",
                "original",
                "opening",
                "rate",
                "method",
                "monthly",
                "terms",
                "asOf",
            ]) &&
                text_(d.name) &&
                ["房貸", "車貸", "信貸", "自訂"].includes(d.kind) &&
                cash_(d.original) &&
                d.original > 0 &&
                cash_(d.opening) &&
                d.opening <= d.original &&
                Number.isFinite(d.rate) &&
                d.rate >= 0 &&
                d.rate <= 100 &&
                ["本息平均", "本金平均", "自訂"].includes(d.method) &&
                cash_(d.monthly) &&
                d.monthly > 0 &&
                cash_(d.terms) &&
                d.terms > 0 &&
                d.terms <= 1200 &&
                dateOnly_(d.asOf));
        case "savePayment":
            return require_(fields_(d, ["loan", "date", "principal", "interest", "early"]) &&
                id_(d.loan) &&
                dateOnly_(d.date) &&
                cash_(d.principal) &&
                cash_(d.interest) &&
                d.principal + d.interest > 0 &&
                typeof d.early === "boolean" &&
                (!d.early || d.principal > 0));
        default:
            require_(false);
    }
}
function ledgerDay_(value) {
    if (typeof value === "number") {
        require_(Number.isInteger(value) && value >= 1 && value <= 2958465, "schema");
        return new Date((value - 25569) * 86400000 - 8 * 3600000);
    }
    require_(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value), "schema");
    const date = new Date(value + "T00:00:00+08:00");
    require_(Number.isFinite(date.getTime()) &&
        Utilities.formatDate(date, zone, "yyyy-MM-dd") === value, "schema");
    return date;
}
function ledgerAttendance_(rows, summaries) {
    const daily = [rows[0]];
    for (const [label, mark] of rows.slice(1)) {
        if (label === "" && mark === "")
            continue;
        const range = typeof label === "string" &&
            label.match(/^(\d{4}-\d{2}-\d{2})~(\d{4}-\d{2}-\d{2})$/);
        if (range) {
            const start = ledgerDay_(range[1]), end = ledgerDay_(range[2]);
            const count = typeof mark === "string" &&
                mark.match(/^有（([1-9]\d?)天，日期未記）$/);
            require_(count &&
                start <= end &&
                Number(count[1]) <= 1 + (end - start) / 86400000, "marker");
            summaries.push({
                start,
                end,
                days: Number(count[1]),
                month: range[1].slice(0, 7),
                last: range[2].slice(0, 7),
            });
        }
        else {
            daily.push([ledgerDay_(label), mark === "有" ? true : mark]);
        }
    }
    for (const s of summaries) {
        s.ambiguous =
            s.month !== s.last ||
                daily.slice(1).some(([day]) => day >= s.start && day <= s.end) ||
                summaries.some((t) => s !== t && s.start <= t.end && s.end >= t.start);
    }
    return daily;
}
const sum = (a) => a.reduce((s, t) => s + t.amount, 0);
const keyOf = (x) => JSON.stringify([x.category, x.item]);
function monthAt(m, offset) {
    const [y, n] = m.split("-").map(Number);
    return new Date(Date.UTC(y, n - 1 + offset, 1)).toISOString().slice(0, 7);
}
function lengthOf(m) {
    const [y, n] = m.split("-").map(Number);
    return new Date(Date.UTC(y, n, 0)).getUTCDate();
}
function group(rows, by) {
    const map = new Map();
    for (const r of rows) {
        const k = by(r);
        if (!map.has(k))
            map.set(k, []);
        map.get(k).push(r);
    }
    return [...map]
        .map(([name, list]) => ({ name, list, amount: sum(list) }))
        .sort((a, b) => b.amount - a.amount);
}
const categoryKey = (name) => name.normalize("NFKC").trim();
function budgetRows(limits, rows) {
    const names = new Map();
    for (const cap of limits) {
        if (!cap.category)
            continue;
        const key = categoryKey(cap.category);
        names.set(key, names.has(key) ? null : cap.category);
    }
    return rows.map((r) => {
        const key = categoryKey(r.category);
        const category = names.has(key) ? names.get(key) : key;
        return category && category !== r.category ? { ...r, category } : r;
    });
}
function budget(cap, rows, category = "", elapsed = 0, days = 0) {
    const subset = rows.filter((r) => !category || r.category === category);
    const pending = subset.filter((r) => r.impact === null);
    const confirmed = subset.filter((r) => r.impact !== null);
    const used = !rows.length || (pending.length && !confirmed.length)
        ? null
        : confirmed.reduce((s, r) => s + r.impact, 0);
    const delta = category
        ? 0
        : rows.reduce((total, r) => { var _a; return total + ((_a = r.budgetDelta) !== null && _a !== void 0 ? _a : 0); }, 0);
    const amount = (cap === null || cap === void 0 ? void 0 : cap.amount) == null ? null : cap.amount + delta;
    const left = pending.length || used === null || amount === null ? null : amount - used;
    return {
        used,
        pending,
        delta,
        amount,
        left,
        rate: used !== null && amount !== null && amount > 0 ? used / amount : null,
        perDay: left !== null && elapsed > 0
            ? Math.floor(Math.max(0, left) / (days - elapsed + 1))
            : null,
        forecast: !pending.length && used !== null && elapsed
            ? Math.round((used * days) / elapsed)
            : null,
    };
}
function metrics(d, today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(new Date())) {
    var _a, _b, _c;
    const days = lengthOf(d.month), now = today.slice(0, 7), elapsed = d.month === now ? Number(today.slice(-2)) : d.month < now ? days : 0;
    function period(offset, until = 31) {
        const month = monthAt(d.month, -offset);
        const rows = (d.transactions || []).filter((t) => t.day.startsWith(month) && Number(t.day.slice(-2)) <= until);
        const expenses = rows.filter((r) => r.kind === "支出");
        const income = sum(rows.filter((r) => r.kind === "收入")), spent = sum(expenses);
        return {
            month,
            rows,
            expenses,
            income,
            spent,
            net: income - spent,
            rate: income ? (income - spent) / income : null,
        };
    }
    const current = period(0, d.month === now ? elapsed : 31), history = d.months.map((_, i) => (i === 0 ? current : period(i)));
    const compare = [1, 12, ...Array.from({ length: 6 }, (_, i) => i + 1)].map((i) => period(i, elapsed));
    const avg = compare.slice(2);
    const lastSix = history.slice(1, 7);
    const comparisons = [
        compare[0].rows.length ? compare[0].spent : null,
        compare[1].rows.length ? compare[1].spent : null,
        lastSix.every((v) => v.rows.length)
            ? Math.round(lastSix.reduce((s, x) => s + x.spent, 0) / 6)
            : null,
        avg.every((v) => v.rows.length)
            ? Math.round(avg.reduce((s, x) => s + x.spent, 0) / 6)
            : null,
    ];
    const alerts = [], suggestions = [];
    const seen = new Set();
    for (const t of current.expenses) {
        const id = JSON.stringify([t.day, t.account, keyOf(t), t.amount]);
        if (seen.has(id))
            alerts.push(t.day + " " + t.item + " 疑似重複扣款");
        seen.add(id);
    }
    if (current.rows.some((x) => x.impact === null))
        alerts.push("部分交易的預算影響待確認");
    const prior = history.slice(1, 7).flatMap((p) => p.expenses);
    const confirmed = new Map((_a = d.fixed) === null || _a === void 0 ? void 0 : _a.map((x) => [keyOf(x), x]));
    for (const { name, list } of group([...current.expenses, ...prior], keyOf)) {
        const first = list[0];
        const months = new Set(list.map((t) => t.day.slice(0, 7)));
        const prev = list.find((t) => !t.day.startsWith(d.month));
        const baseline = (_c = (_b = confirmed.get(name)) === null || _b === void 0 ? void 0 : _b.amount) !== null && _c !== void 0 ? _c : prev === null || prev === void 0 ? void 0 : prev.amount;
        if (first.day.startsWith(d.month) &&
            baseline &&
            first.amount > baseline * 1.2)
            alerts.push(first.item + " 較基準漲逾 20%");
        if (d.fixed !== null &&
            first.amount > 0 &&
            !confirmed.has(name) &&
            months.size >= 3 &&
            list.length === months.size &&
            [...months].some((m) => months.has(monthAt(m, -1)) && months.has(monthAt(m, -2))) &&
            Math.max(...list.map((t) => +t.day.slice(-2))) -
                Math.min(...list.map((t) => +t.day.slice(-2))) <=
                7)
            suggestions.push({
                category: first.category,
                item: first.item,
                amount: first.amount,
            });
    }
    for (const { name, amount } of group(current.expenses, (t) => t.category)) {
        const past = avg.map((p) => sum(p.expenses.filter((t) => t.category === name)));
        const mean = past.reduce((a, b) => a + b, 0) / 6;
        if (comparisons[3] !== null && mean > 0 && amount > mean * 1.5)
            alerts.push(name + " 支出較半年同期平均高逾 50%");
    }
    const config = d.months[0];
    const total = budget(config.limits.find((r) => !r.category), current.rows, "", elapsed, days);
    const rows = budgetRows(config.limits, current.rows);
    const names = new Set(config.limits.map((c) => c.category).filter(Boolean));
    for (const r of rows)
        if (r.kind === "支出" || r.impact === null || r.impact)
            names.add(r.category);
    const categories = [...names].map((name) => {
        var _a;
        const cap = config.limits.find((c) => c.category === name);
        const t = budget(cap, rows, name);
        const items = current.rows.filter((r, i) => rows[i].category === name &&
            (r.kind === "支出" || r.impact === null || r.impact));
        const spent = sum(items.filter((r) => r.kind === "支出"));
        if (((_a = t.left) !== null && _a !== void 0 ? _a : 0) < 0)
            alerts.push(name + " 預算超支");
        return { name, cap, t, items, spent };
    });
    if (total.left !== null && total.left < 0)
        alerts.push("本月總預算超支");
    return {
        current,
        history,
        elapsed,
        days,
        comparisons,
        alerts: [...new Set(alerts)],
        suggestions,
        total,
        categories,
        config,
        now,
    };
}
function localDay() {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(new Date());
}
function inMonth(m, n) {
    return m + "-" + String(Math.min(n, lengthOf(m))).padStart(2, "0");
}
function closingDate(card, m) {
    return inMonth(m, card.close);
}
function dueDate(card, m) {
    const candidate = inMonth(m, card.due);
    return candidate > closingDate(card, m)
        ? candidate
        : inMonth(monthAt(m, 1), card.due);
}
function dueInfo(b, balance, today = localDay()) {
    const left = b.billed - b.paid, days = (Date.parse(b.dueDate) - Date.parse(today)) / 86400000;
    return {
        left,
        days,
        warning: left > 0 && balance !== undefined && balance < left,
        label: !left
            ? "已繳清"
            : days < 0
                ? "逾期 " + -days + " 天"
                : days === 0
                    ? "今天到期"
                    : "剩 " + days + " 天",
    };
}
function paymentLabel(r) {
    return /信用卡繳款|繳信用卡費|信用卡還款|信用卡費繳款|繳卡費|卡費繳款|繳交卡費/.test(r.category + " " + r.item);
}
function movement(r, card, entries) {
    const pair = r.editor;
    if (paymentLabel(r)) {
        if (pair === null || pair === void 0 ? void 0 : pair.to)
            return pair.to === r.account ? "payment" : "ignore";
        if (r.kind === "收入" || (pair === null || pair === void 0 ? void 0 : pair.direction) === "收入")
            return "payment";
        if (!pair && card.debit && r.kind === "內部移轉") {
            const matches = entries.filter((x) => x.kind === "內部移轉" &&
                x.day === r.day &&
                x.amount === r.amount &&
                paymentLabel(x));
            if (matches.length === 2 &&
                matches.some((x) => x !== r && x.account === card.debit && !x.editor))
                return "payment";
        }
        return "review";
    }
    if (r.kind === "內部移轉" || /^(轉帳|轉入|轉出)$/.test(r.category))
        return "review";
    if (r.kind === "支出")
        return "charge";
    return /退費|退款|退刷|退貨|折讓|刷退|沖銷/.test(r.category + " " + r.item)
        ? "refund"
        : "review";
}
function cardLedger(card, bills, entries, month, today = localDay()) {
    var _a, _b;
    const manual = (bills !== null && bills !== void 0 ? bills : []).filter((x) => x.card === card.id);
    const end = month + "-" + lengthOf(month);
    const asOf = end < today ? end : today;
    const current = closingDate(card, month) > asOf ? monthAt(month, -1) : month;
    const latest = (_b = (_a = manual.find((b) => b.month === month)) === null || _a === void 0 ? void 0 : _a.month) !== null && _b !== void 0 ? _b : current;
    const rows = (entries !== null && entries !== void 0 ? entries : []).filter((r) => r.account === card.name && r.day <= asOf && month <= today.slice(0, 7));
    const classified = rows.map((r) => ({
        row: r,
        type: movement(r, card, entries !== null && entries !== void 0 ? entries : []),
    }));
    const history = [...manual];
    let carry = 0;
    let forecast;
    let broughtForward = 0;
    const amounts = (list) => list.reduce((n, r) => n + (r.kind === "收入" ? -r.amount : r.amount), 0);
    const period = (m) => {
        const start = closingDate(card, monthAt(m, -1)), close = closingDate(card, m), next = closingDate(card, monthAt(m, 1));
        const charges = [], pending = [], payments = [], review = [];
        for (const { row, type } of classified) {
            if (row.day <= start || row.day > next)
                continue;
            if (type === "charge" || type === "refund")
                (row.day <= close ? charges : pending).push(row);
            if (type === "payment" && row.day > close)
                payments.push(row);
            if (type === "review")
                review.push(row);
        }
        return { start, close, charges, pending, payments, review };
    };
    for (let i = 11; i >= 0; i--) {
        const m = monthAt(month, -i);
        if (m > current || month > today.slice(0, 7))
            break;
        const { charges, pending, payments } = period(m);
        const known = manual.find((b) => b.month === m);
        if (m === latest)
            broughtForward = carry;
        const total = carry + amounts(charges);
        const billed = Math.max(0, total);
        const received = payments.reduce((n, r) => n + r.amount, 0);
        const paid = Math.min(billed, received);
        const net = total - paid;
        const unbilled = Math.max(0, amounts(pending) + Math.min(0, net));
        const estimate = {
            month: m,
            billed,
            paid,
            unbilled,
            dueDate: dueDate(card, m),
        };
        if (entries &&
            (charges.length || pending.length || carry !== 0 || payments.length)) {
            if (m === latest)
                forecast = estimate;
            if (!known && (charges.length || carry > 0))
                history.push({ ...estimate, status: "帳本預估" });
        }
        carry = known ? known.billed - known.paid : net;
    }
    const saved = manual.find((b) => b.month === latest);
    const bill = saved !== null && saved !== void 0 ? saved : forecast;
    const selected = period(latest);
    return {
        bill,
        forecast,
        saved,
        latest,
        asOf,
        ...selected,
        broughtForward,
        netCharges: amounts(selected.charges),
        history: history.sort((a, b) => b.month.localeCompare(a.month)),
        available: bill
            ? Math.max(0, card.limit - bill.billed + bill.paid - bill.unbilled)
            : null,
    };
}
function cardReminders(p, accounts, today = localDay(), entries) {
    var _a, _b, _c, _d;
    const result = [];
    for (const card of (_a = p === null || p === void 0 ? void 0 : p.saveCard) !== null && _a !== void 0 ? _a : []) {
        const ledger = entries && p
            ? cardLedger(card, p.saveBill, entries, today.slice(0, 7), today)
            : null;
        const latest = (_b = ledger === null || ledger === void 0 ? void 0 : ledger.bill) !== null && _b !== void 0 ? _b : (_c = p === null || p === void 0 ? void 0 : p.saveBill) === null || _c === void 0 ? void 0 : _c.filter((b) => b.card === card.id && b.month <= today.slice(0, 7)).sort((a, b) => b.month.localeCompare(a.month))[0];
        if (!latest)
            continue;
        const balance = card.debit
            ? (_d = accounts === null || accounts === void 0 ? void 0 : accounts.find((x) => x.name === card.debit)) === null || _d === void 0 ? void 0 : _d.balance
            : undefined;
        const due = dueInfo(latest, balance, today);
        if (!due.left)
            continue;
        const issue = "status" in latest && latest.status === "扣款失敗"
            ? "扣款失敗"
            : due.warning
                ? "扣款帳戶餘額不足"
                : card.debit && balance === undefined
                    ? "扣款帳戶未連線"
                    : "";
        if (issue || due.days <= 7)
            result.push([
                card.name,
                latest.month + (latest === (ledger === null || ledger === void 0 ? void 0 : ledger.forecast) ? " 預估帳單" : " 帳單"),
                due.label,
                issue,
            ]
                .filter(Boolean)
                .join(" · "));
    }
    return result;
}


  const props = PropertiesService.getScriptProperties();
  const handler = "checkAdamNotifications";
  const pinned = "ADAM_NOTICE_PRIVATE_ID";
  const routes = {
    house: ["居家保養與保固", "home/maintenance"],
    jet: ["JET SL 到期保養", "vehicles/jet-sl"],
    card: ["信用卡提醒", "finance/accounts/cards"],
    spend: ["消費提醒", "finance/alerts"],
  };
  const today = Utilities.formatDate(new Date(), zone, "yyyy-MM-dd");
  const month = today.slice(0, 7);
  const chat = props.getProperty("TELEGRAM_CHAT_ID");
  const token = props.getProperty("TELEGRAM_BOT_TOKEN");

  function telegram(method, payload) {
    try {
      const res = UrlFetchApp.fetch(
        "https://api.telegram.org/bot" + token + "/" + method,
        {
          method: "post",
          contentType: "application/json",
          muteHttpExceptions: true,
          followRedirects: false,
          payload: JSON.stringify({ chat_id: chat, ...payload }),
        },
      );
      const body = JSON.parse(res.getContentText());
      if (res.getResponseCode() === 200 && body.ok && body.result)
        return body.result;
    } catch (_) {
      /* Never log URLs, responses, or the token. */
    }
    throw Error("Telegram 連線或傳送失敗，請檢查私人對話與 Bot 設定。");
  }
  function open(key) {
    const id = props.getProperty("ADAM_" + key + "_ID");
    require_(id && /^[\w-]{20,120}$/.test(id), "尚未設定來源");
    return SpreadsheetApp.openById(id);
  }
  // Preserve dates as the calendar labels displayed in the source spreadsheet.
  function table(book, name, width) {
    const sheet = book.getSheetByName(name);
    require_(sheet && sheet.getLastRow() >= 1);
    const tz = book.getSpreadsheetTimeZone();
    return sheet
      .getRange(1, 1, sheet.getLastRow(), width)
      .getValues()
      .map((row) =>
        row.map((x) =>
          x instanceof Date ? Utilities.formatDate(x, tz, "yyyy-MM-dd") : x,
        ),
      );
  }
  function rows(book, name, headers) {
    const [head, ...rest] = table(book, name, headers.length);
    require_(headers.every((h, i) => !h || head[i] === h));
    return rest.filter((r) => r.some((x) => x !== ""));
  }
  function iso(x) {
    const day = Utilities.formatDate(ledgerDay_(x), zone, "yyyy-MM-dd");
    require_(day && day.length === 10);
    return day;
  }
  function house() {
    const b = open("HOUSE");
    const devices = rows(b, "家電", [
      "編號",
      "",
      "",
      "名稱",
      "",
      "",
      "",
      "",
      "",
      "保固到期",
    ]).map((r) => ({ id: r[0], warranty: r[9] ? iso(r[9]) : "" }));
    const plans = rows(b, "週期", [
      "編號",
      "家電編號",
      "項目",
      "首次到期",
      "間隔月數",
    ]).map(([id, owner, task, first, months]) => ({
      id,
      owner,
      task,
      first: iso(first),
      months,
    }));
    const entries = rows(b, "紀錄", [
      "編號",
      "家電編號",
      "類型",
      "項目",
      "日期",
      "",
      "",
      "",
      "週期編號",
    ]).map((r) => ({ owner: r[1], planId: r[8], day: iso(r[4]), type: r[2] }));
    for (const p of plans)
      require_(
        p.id &&
          devices.some((d) => d.id === p.owner) &&
          Number.isInteger(+p.months) &&
          +p.months >= 1 &&
          +p.months <= 120,
      );
    for (const e of entries)
      require_(
        !e.planId ||
          plans.some((p) => p.id === e.planId && p.owner === e.owner),
      );
    return schedule({ devices, plans, entries }, today)
      .filter((r) => r.alert)
      .map((r) => [r.owner, r.plan ? r.plan.id : "warranty", r.due]);
  }
  function jet() {
    const book = open("JET");
    const fuel = rows(book, "加油紀錄", [
      "加油日期",
      "總里程 km",
      "金額 NT$",
      "95 元／公升",
    ]);
    const jobs = rows(book, "保養計畫", [
      "保養項目",
      "目標里程 km",
      "完成里程 km",
      "完成日期",
    ]);
    const d = dashboard(fuel, jobs);
    return d.pending
      .filter((j) => j.goal <= d.current)
      .map((j) => [j.name, j.goal]);
  }

  // Adapt the live two-book format to the existing read-only validators.
  function finance() {
    const ledger = open("LEDGER"),
      settings = open("SETTINGS");
    require_(settings.getSheetByName("adam-os-finance-settings-v1"));
    const cache = new Map(),
      summaries = [];
    const adapter = {
      getSheetByName(name) {
        if (cache.has(name)) return cache.get(name);
        const ledgerWidth = { 明細: 9, 帳戶: 7, 出勤: 2 }[name];
        const values = table(
          ledgerWidth ? ledger : settings,
          name,
          ledgerWidth || (name === "預算設定" ? 9 : 5),
        );
        if (name === "明細")
          for (const r of values.slice(1)) {
            if (!r.some((x) => x !== "")) continue;
            r[0] = ledgerDay_(r[0]);
            // Preserve direction for incoming card payments after internal transfers are normalized.
            if (["收入", "支出"].includes(r[2])) r.editor = { direction: r[2] };
          }
        if (name === "預算設定")
          for (const r of values.slice(1)) if (r[8]) r[8] = new Date(r[8]);
        const grid =
          name === "出勤" ? ledgerAttendance_(values, summaries) : values;
        const sheet = {
          getDataRange: () => ({ getValues: () => grid }),
          getRange: () => ({ getValues: () => [grid[0]] }),
        };
        cache.set(name, sheet);
        return sheet;
      },
    };
    const tx = transactions_(adapter, monthAt(month, -12), month);
    function cards() {
      const saved = records_(adapter, "saveBill").items;
      const accounts = accounts_(adapter);
      const ids = [];
      for (const c of records_(adapter, "saveCard").items) {
        const list = cardReminders(
          { saveCard: [c], saveBill: saved },
          accounts,
          today,
          tx,
        );
        if (!list.length) continue;
        const { bill } = cardLedger(c, saved, tx, month, today);
        const days = dueInfo(bill, undefined, today).days;
        const stage =
          days < 0
            ? "late"
            : days === 0
              ? "today"
              : days <= 7
                ? "week"
                : "early";
        ids.push([
          c.id,
          bill.month,
          bill.dueDate,
          stage,
          bill.status === "扣款失敗",
        ]);
      }
      return ids;
    }
    function spending() {
      const fixed = records_(adapter, false).items;
      const rules = rules_(adapter.getSheetByName("預算設定"));
      const attendance = read_(adapter.getSheetByName("出勤"), [
        "日期",
        "出勤",
      ]);
      const daily = calculate_(attendance, rules, month);
      const spans = summaries.filter(
        (s) => s.month <= month && month <= s.last,
      );
      const known = !!daily || spans.length > 0;
      const days =
        !known || spans.some((s) => s.ambiguous)
          ? null
          : spans.reduce((total, s) => total + s.days, daily ? daily.days : 0);
      const latest = new Map();
      for (const r of rules) {
        const old = latest.get(r.category);
        if (r.month <= month && (!old || old.month <= r.month))
          latest.set(r.category, r);
      }
      const limits = Array.from(latest.values(), (r) => ({
        category: r.category,
        amount:
          days === null && r.daily
            ? null
            : r.base +
              (days || 0) * r.daily +
              (r.month === month ? r.adjustment : 0),
      }));
      const months = Array.from({ length: 12 }, (_, i) => ({
        month: monthAt(month, -i),
        limits: i ? [] : limits,
      }));
      const stats = metrics({ month, months, transactions: tx, fixed }, today);
      return stats.alerts
        .map((s) => [month, "alert", s])
        .concat(
          stats.suggestions.map((s) => [month, "fixed", s.category, s.item]),
        );
    }
    return { cards, spending };
  }
  function fingerprint(key, item) {
    const bytes = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      JSON.stringify([key, item]),
      Utilities.Charset.UTF_8,
    );
    return Utilities.base64EncodeWebSafe(bytes.slice(0, 16)).slice(0, 22);
  }
  function triggers() {
    return ScriptApp.getProjectTriggers().filter(
      (t) => t.getHandlerFunction() === handler,
    );
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw Error("其他作業正在執行，稍後再試。");
  try {
    if (mode === "stop") {
      props.deleteProperty(pinned);
      triggers().forEach((t) => ScriptApp.deleteTrigger(t));
      return;
    }
    if (!token || !/^[1-9]\d{0,15}$/.test(chat || ""))
      throw Error("僅限原 Bot 私人對話，請檢查指令碼屬性。");
    if (mode === "send" && props.getProperty(pinned) !== chat)
      throw Error("未啟用或收件人變更，請重新確認。");
    const target = telegram("getChat", {});
    if (target.type !== "private" || String(target.id) !== chat)
      throw Error("收件人不是原私人對話。");
    let fin;
    const sourcesByKey = {
      house,
      jet,
      card: () => (fin || (fin = finance())).cards(),
      spend: () => (fin || (fin = finance())).spending(),
    };
    const failed = [],
      counts = {},
      next = {},
      lines = [],
      buttons = [];
    for (const [key, read] of Object.entries(sourcesByKey)) {
      const [label, path] = routes[key];
      try {
        const ids = [...new Set(read().map((item) => fingerprint(key, item)))];
        counts[label] = ids.length;
        const name = "ADAM_SEEN_" + key;
        const previous = new Set(JSON.parse(props.getProperty(name) || "[]"));
        const added = ids.filter((id) => !previous.has(id)).length;
        const value = JSON.stringify(ids);
        require_(value.length < 8900, "通知數量過多");
        if (added) {
          lines.push(label + "　新增 " + added + " 項");
          buttons.push([
            {
              text: label,
              url: "https://dododo333334-sudo.github.io/adam_os/#/" + path,
            },
          ]);
        }
        if (props.getProperty(name) !== value) next[name] = value;
      } catch (_) {
        failed.push(label);
      }
    }
    if (mode !== "send") console.log(JSON.stringify({ counts, failed }));
    if (mode === "send") {
      if (lines.length)
        telegram("sendMessage", {
          text: ["🔔 Adam OS｜" + today, ...lines].join("\n"),
          reply_markup: { inline_keyboard: buttons },
          protect_content: true,
        });
      if (Object.keys(next).length) props.setProperties(next, false);
    }
    if (failed.length)
      throw Error("請檢查試算表權限、欄名和資料格式：" + failed.join("、"));
    if (mode === "setup") {
      const old = triggers();
      ScriptApp.newTrigger(handler)
        .timeBased()
        .inTimezone(zone)
        .atHour(9)
        .nearMinute(15)
        .everyDays(1)
        .create();
      props.setProperty(pinned, chat);
      old.forEach((t) => ScriptApp.deleteTrigger(t));
      console.log("已啟用 Adam OS 私人通知，台灣時間每日約 09:15。");
    }
    return counts;
  } finally {
    lock.releaseLock();
  }
}
