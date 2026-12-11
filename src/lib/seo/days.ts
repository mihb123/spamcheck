const VN_OFFSET = 7 * 3600 * 1000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function vnDay(ms = Date.now()): string {
  return new Date(ms + VN_OFFSET).toISOString().slice(0, 10);
}

export function isDay(s: unknown): s is string {
  return typeof s === "string" && DAY_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

export function dayDiff(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

export function dayRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

export function monthStart(day: string, shift = 0): string {
  const d = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + shift);
  return d.toISOString().slice(0, 10);
}

export function formatDay(day: string, locale: string): string {
  const [y, m, d] = day.split("-");
  return locale === "vi" ? `${d}/${m}/${y}` : `${m}/${d}/${y}`;
}
