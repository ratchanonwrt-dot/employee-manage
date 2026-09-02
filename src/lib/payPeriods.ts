// Pay-period choices for "this salary change applies from งวด …" — shared by
// the three employee edit forms. Pure date math, safe in client components.

export interface PayPeriodOption {
  value: string; // YYYY-MM-DD, the period's first day — what gets stored as effectiveFrom
  label: string;
}

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** Today's calendar date in Bangkok (UTC+7), as {y, m (1-12), d}. */
function bangkokToday(now: Date = new Date()) {
  const t = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

function ymd(y: number, m: number, d: number) {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function thaiMonthYear(y: number, m: number) {
  return `${TH_MONTHS[m - 1]} ${String(y + 543).slice(-2)}`;
}

/** Previous, current and next month's periods. `half` = the 1-15 / 16-end
 * split branch and factory pay on; `month` = office's single whole-month
 * period. Ordered oldest first so the dropdown reads like a calendar. */
export function payPeriodOptions(kind: "half" | "month", now: Date = new Date()): PayPeriodOption[] {
  const { y, m } = bangkokToday(now);
  const months: { y: number; m: number }[] = [];
  for (const offset of [-1, 0, 1]) {
    const dt = new Date(Date.UTC(y, m - 1 + offset, 1));
    months.push({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1 });
  }
  const out: PayPeriodOption[] = [];
  for (const { y: py, m: pm } of months) {
    if (kind === "month") {
      out.push({ value: ymd(py, pm, 1), label: `เดือน ${thaiMonthYear(py, pm)}` });
    } else {
      out.push({ value: ymd(py, pm, 1), label: `งวด 1 ${thaiMonthYear(py, pm)} (1-15)` });
      out.push({ value: ymd(py, pm, 16), label: `งวด 2 ${thaiMonthYear(py, pm)} (16-สิ้นเดือน)` });
    }
  }
  return out;
}

/** The period today falls in — the sensible default, and exactly what the
 * old "effective the moment you typed it" behavior amounted to. */
export function currentPayPeriodStart(kind: "half" | "month", now: Date = new Date()): string {
  const { y, m, d } = bangkokToday(now);
  if (kind === "month" || d <= 15) return ymd(y, m, 1);
  return ymd(y, m, 16);
}

/** Human label for a stored effectiveFrom date, for the edit-history list. */
export function payPeriodLabel(dateStr: string): string {
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  if (d === 1) return `งวด 1 ${thaiMonthYear(y, m)}`; // also office's whole month — "งวด 1" reads fine there
  if (d === 16) return `งวด 2 ${thaiMonthYear(y, m)}`;
  return `${d} ${thaiMonthYear(y, m)}`;
}
