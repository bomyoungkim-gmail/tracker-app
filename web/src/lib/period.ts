export interface DateRange { from: Date; to: Date }

/** ISO date string YYYY-MM-DD (UTC) */
export function formatIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function startOfDayUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0));
}

function endOfDayUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999));
}

export function getDayRange(date: Date): DateRange {
  return { from: startOfDayUtc(date), to: endOfDayUtc(date) };
}

export function getWeekRange(date: Date): DateRange {
  const day = date.getUTCDay(); // 0=Sun…6=Sat
  const distToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + distToMonday));
  const sunday = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + 6));
  return { from: startOfDayUtc(monday), to: endOfDayUtc(sunday) };
}

export function getMonthRange(date: Date): DateRange {
  const from = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  const to = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)); // last day of month
  return { from: startOfDayUtc(from), to: endOfDayUtc(to) };
}

export function shiftDay(date: Date, delta: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + delta));
}

export function shiftWeek(date: Date, delta: number): Date {
  return shiftDay(date, delta * 7);
}

export function shiftMonth(date: Date, delta: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + delta, 1));
}
