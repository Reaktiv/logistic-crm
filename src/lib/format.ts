// Display-only formatting. No business rules here (those live in Postgres).

const partsCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(tz: string) {
  let f = partsCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZoneName: "short",
    });
    partsCache.set(tz, f);
  }
  return f;
}

function parts(iso: string, tz: string) {
  const out: Record<string, string> = {};
  for (const p of partsFormatter(tz).formatToParts(new Date(iso))) out[p.type] = p.value;
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "Dec 20, 05:06 CST" — a moment shown in its own timezone. */
export function formatInTz(iso: string | null, tz: string | null): string {
  if (!iso) return "";
  const p = parts(iso, tz || "America/New_York");
  return `${MONTHS[Number(p.month) - 1]} ${Number(p.day)}, ${p.hour}:${p.minute} ${p.timeZoneName}`;
}

/** "12/01/2026 08:00 CST" — compact form for the loads table. */
export function formatShortInTz(iso: string | null, tz: string | null): string {
  if (!iso) return "";
  const p = parts(iso, tz || "America/New_York");
  return `${p.month}/${p.day}/${p.year} ${p.hour}:${p.minute} ${p.timeZoneName}`;
}

const dayCache = new Map<string, Intl.DateTimeFormat>();

/** "Sat Aug 8 16:08 EDT" — weekday first, for the load search rows. */
export function formatDayInTz(iso: string | null, tz: string | null): string {
  if (!iso) return "";
  const zone = tz || "America/New_York";
  let f = dayCache.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZoneName: "short",
    });
    dayCache.set(zone, f);
  }
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(new Date(iso))) p[x.type] = x.value;
  return `${p.weekday} ${p.month} ${p.day} ${p.hour}:${p.minute} ${p.timeZoneName}`;
}

/** "11h 36m", "2d 4h" — time between two moments. */
export function duration(fromIso: string, toIso: string): string {
  const min = Math.max(0, Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  return d > 0 ? `${d}d ${h}h` : `${h}h ${String(m).padStart(2, "0")}m`;
}

/** Value for <input type="datetime-local"> showing the wall-clock time in `tz`. */
export function toLocalInput(iso: string | null, tz: string | null): string {
  if (!iso) return "";
  const p = parts(iso, tz || "America/New_York");
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** "in 3h", "45m ago", "in 2d". */
export function relativeTime(iso: string | null, now: number): string {
  if (!iso) return "";
  const diffMin = Math.round((new Date(iso).getTime() - now) / 60000);
  const abs = Math.abs(diffMin);
  let text: string;
  if (abs < 1) return "now";
  if (abs < 60) text = `${abs}m`;
  else if (abs < 48 * 60) text = `${Math.round(abs / 60)}h`;
  else text = `${Math.round(abs / 1440)}d`;
  return diffMin > 0 ? `in ${text}` : `${text} ago`;
}

/** "5m", "3h", "2d" since a moment (for the Updated column). */
export function ago(iso: string | null, now: number): string {
  if (!iso) return "";
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)}h ago`;
  return `${Math.round(min / 1440)}d ago`;
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const money = (n: number | null | undefined) => usd.format(Number(n ?? 0));

const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
export const number = (n: number | null | undefined) => num.format(Number(n ?? 0));

/** date string "2026-12-20" -> "Dec 20" (no timezone math: it is a calendar date). */
export function formatDate(date: string | null): string {
  if (!date) return "";
  const [, m, d] = date.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

/** "December 20, 2026" */
export function formatLongDate(date: string | null): string {
  if (!date) return "";
  const [y, m, d] = date.split("-").map(Number);
  return `${MONTHS_LONG[m - 1]} ${d}, ${y}`;
}

/** Week header: "Nov 29 – Dec 5, 2026" from the Sunday date ("Dec 27, 2026 – Jan 2, 2027" across New Year). */
export function formatWeek(weekStart: string): string {
  const [y, m, d] = weekStart.split("-").map(Number);
  const end = new Date(Date.UTC(y, m - 1, d + 6));
  const endYear = end.getUTCFullYear();
  return `${MONTHS[m - 1]} ${d}${endYear === y ? "" : `, ${y}`} – ${MONTHS[end.getUTCMonth()]} ${end.getUTCDate()}, ${endYear}`;
}

/** Calendar date ("YYYY-MM-DD") of a moment in a timezone. */
export function dateInTz(ms: number, tz: string): string {
  const p = parts(new Date(ms).toISOString(), tz);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Whole days from date a to date b (calendar dates). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

/** Wall-clock "YYYY-MM-DDTHH:mm" in `tz` -> epoch ms. For live form hints only; Postgres does the real conversion. */
export function zonedToMs(local: string, tz: string): number {
  const asUtc = Date.parse(local.length === 16 ? local + ":00Z" : local + "Z");
  if (Number.isNaN(asUtc)) return NaN;
  const p = parts(new Date(asUtc).toISOString(), tz);
  const wall = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return asUtc - (wall - asUtc);
}

/** Same rule as normalize_load_id() in the database: upper case, no whitespace. */
export const normalizeLoadId = (v: string) => v.replace(/\s/g, "").toUpperCase();
