import type { Dashboard } from "./client";
import { monthAt } from "./metrics";

// Private to this document. Never persist or broadcast financial data.
const recent = new Map<string, Dashboard>();

export function clearMonths() {
  recent.clear();
}

export function cachedMonth(month: string) {
  return recent.get(month);
}

// The editor sends 23 monthly budgets and 24 transaction periods once.
// Keep the original 12-month dashboard and its 13th comparison month intact.
export function cacheWindow(batch: Dashboard): Dashboard {
  if (!batch.journal || batch.months.length !== 23) return batch;
  const { journal } = batch;
  for (let i = 11; i >= 0; i--) {
    const month = batch.months[i].month;
    const first = monthAt(month, -12);
    const inMonth = (r: { day: string }) => r.day.startsWith(month);
    const view: Dashboard = {
      ...batch,
      month,
      months: batch.months.slice(i, i + 12),
      issues: batch.issues.filter((issue) => {
        const label = /^出勤 (\d{4}-\d\d)/.exec(issue)?.[1];
        return !label || (label > first && label <= month);
      }),
      transactions:
        batch.transactions?.filter(({ day }) => {
          const label = day.slice(0, 7);
          return label >= first && label <= month;
        }) ?? null,
      assets:
        batch.assets?.filter((x) => x.month > first && x.month <= month) ??
        null,
      journal: {
        days: journal.days.filter(inMonth),
        deleted: journal.deleted.filter(inMonth),
      },
    };
    recent.delete(month);
    recent.set(month, view);
  }
  // At most two years of selectable months when crossing batch boundaries.
  while (recent.size > 24) recent.delete(recent.keys().next().value!);
  return recent.get(batch.month)!;
}
