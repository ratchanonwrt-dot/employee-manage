// The one place that decides how a date looks on screen, in exports and in
// messages: วัน/เดือน/ปี (DD/MM/YYYY), Christian-era year — the same year the
// data, the date pickers and the bank/Excel files use, so a typed "2026" never
// has to be converted. Storage and URLs stay "YYYY-MM-DD" (sortable, unambiguous);
// only the human-facing text goes through here.

const pad = (n: number) => String(n).padStart(2, "0");

/** Calendar parts of a date-only value. Date-only values are stored as UTC
 * midnight, so read them in UTC — local time would shift them a day in the
 * Americas and give the right answer here only by luck. */
function dateParts(value: Date | string): { y: number; m: number; d: number } | null {
  if (typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (match) return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
    value = new Date(value);
  }
  if (Number.isNaN(value.getTime())) return null;
  return { y: value.getUTCFullYear(), m: value.getUTCMonth() + 1, d: value.getUTCDate() };
}

/** "DD/MM/YYYY" for a date-only value (YYYY-MM-DD string or UTC-midnight Date). */
export function formatDate(value: Date | string | null | undefined, empty = ""): string {
  if (value == null || value === "") return empty;
  const p = dateParts(value);
  return p ? `${pad(p.d)}/${pad(p.m)}/${p.y}` : empty;
}

/** "DD/MM" — for tight table cells where the year is obvious from context. */
export function formatDayMonth(value: Date | string | null | undefined): string {
  if (value == null || value === "") return "";
  const p = dateParts(value);
  return p ? `${pad(p.d)}/${pad(p.m)}` : "";
}

/** "MM/YYYY" for a "YYYY-MM" month key. */
export function formatMonth(month: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(month);
  return match ? `${match[2]}/${match[1]}` : month;
}

/** "DD/MM/YYYY HH:mm" in Bangkok time, for real instants (createdAt, closedAt, punches). */
export function formatDateTime(value: Date | string | null | undefined, empty = ""): string {
  if (value == null || value === "") return empty;
  const at = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(at.getTime())) return empty;
  const bkk = new Date(at.getTime() + 7 * 60 * 60 * 1000);
  return `${pad(bkk.getUTCDate())}/${pad(bkk.getUTCMonth() + 1)}/${bkk.getUTCFullYear()} ${pad(bkk.getUTCHours())}:${pad(bkk.getUTCMinutes())}`;
}

/** Typed "D/M/YYYY" (or "DDMMYYYY") → "YYYY-MM-DD", or null if it isn't a real date. */
export function parseDisplayDate(text: string): string | null {
  const t = text.trim();
  let d: number, m: number, y: number;
  const slashed = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  const digits = /^(\d{2})(\d{2})(\d{4})$/.exec(t);
  if (slashed) [d, m, y] = [Number(slashed[1]), Number(slashed[2]), Number(slashed[3])];
  else if (digits) [d, m, y] = [Number(digits[1]), Number(digits[2]), Number(digits[3])];
  else return null;
  // A Buddhist-era year typed out of habit (2569) → Christian era (2026).
  if (y > 2400) y -= 543;
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}
