// Filter "chip" buttons shared by list pages (staff, branches). The old pills
// were text-sm/py-1 and easy to miss on a phone — min-h-11 gives a 44px tap
// target, and the selected chip is filled so the active filter is obvious.
export const chipBase =
  "inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-base font-bold transition active:scale-[0.97]";
export const chipOn = "border-brand-600 bg-brand-600 text-white shadow-md shadow-brand-600/25";
export const chipOff =
  "border-gray-200 bg-white text-gray-700 shadow-sm hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700";
export const countBadge = "rounded-lg bg-black/10 px-2 py-0.5 text-sm tabular-nums";
