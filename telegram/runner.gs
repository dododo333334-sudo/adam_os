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
  // GENERATED_RULES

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
    const defaults = { HOUSE: "", JET: "", LEDGER: "", SETTINGS: "" };
    const id = defaults[key] || props.getProperty("ADAM_" + key + "_ID");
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
