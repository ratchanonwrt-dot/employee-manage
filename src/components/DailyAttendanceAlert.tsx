"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/dateFormat";

function yesterdayBangkok() {
  const nowBangkok = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = new Date(nowBangkok.getTime() - 24 * 60 * 60 * 1000);
  return y.toISOString().slice(0, 10);
}

/** Surfaces right after a shift day is over: "N คนยังไม่ได้ตรวจสอบเมื่อวาน" —
 * a missing check-in has innocent explanations (phone died, someone covered
 * the shift) that only a Manager/Supervisor reviewing it can resolve, so this
 * exists purely to make sure that review actually happens instead of the
 * gap quietly sitting unnoticed until the period is about to close. Dismissed
 * per-day, per-browser (localStorage) — it comes back the next day. */
export default function DailyAttendanceAlert({ canReview }: { canReview: boolean }) {
  const [count, setCount] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const date = yesterdayBangkok();

  useEffect(() => {
    if (!canReview) return;
    // This runs on every page in the app, so keep it off the network as much
    // as possible: already dismissed today → nothing to fetch at all; counted
    // within the last 10 minutes → reuse that number. The review query behind
    // it scans every employee's schedule and check-ins, so firing it on each
    // navigation was a real tax on every page load.
    let dismissedDate: string | null = null;
    let cached: { count: number; at: number } | null = null;
    try {
      dismissedDate = localStorage.getItem("dailyAttendanceAlertDismissed");
      cached = JSON.parse(sessionStorage.getItem(`dailyAttendanceAlertCount:${date}`) ?? "null");
    } catch {
      // storage unavailable — fall through and fetch, harmless.
    }
    if (dismissedDate === date) return;
    setDismissed(false);
    if (cached && Date.now() - cached.at < 10 * 60 * 1000) {
      setCount(cached.count);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await fetch(`/api/attendance/review?start=${date}&end=${date}`, { cache: "no-store" });
      if (!res.ok || cancelled) return;
      const data = await res.json();
      const pending = (data.findings ?? []).filter((f: { alreadyAdjusted: boolean }) => !f.alreadyAdjusted);
      if (cancelled) return;
      setCount(pending.length);
      try {
        sessionStorage.setItem(`dailyAttendanceAlertCount:${date}`, JSON.stringify({ count: pending.length, at: Date.now() }));
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canReview, date]);

  if (!canReview || dismissed || !count) return null;

  function dismiss() {
    try {
      localStorage.setItem("dailyAttendanceAlertDismissed", date);
    } catch {
      // ignore — worst case it shows again this session
    }
    setDismissed(true);
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-orange-300 bg-orange-50 px-4 py-3">
      <span className="text-xl">⚠️</span>
      <p className="flex-1 text-sm font-bold text-orange-800">
        เมื่อวาน ({formatDate(date)}) มีพนักงาน {count} คนที่ยังไม่ได้ตรวจสอบการเข้างาน (ไม่พบเช็คอิน/มาสาย) — ตรวจดูว่าใครมาจริง ใครมีคนเข้าแทน ก่อนที่ข้อมูลจะเลือนหาย
      </p>
      <a href={`/attendance?tab=review&start=${date}&end=${date}`} className="rounded-full bg-orange-600 px-4 py-2 text-sm font-extrabold text-white shadow-sm hover:bg-orange-700">
        ตรวจสอบเลย
      </a>
      <button onClick={dismiss} className="rounded-full bg-white px-3 py-2 text-xs font-bold text-orange-700 ring-1 ring-inset ring-orange-300">
        ปิด (แสดงอีกครั้งพรุ่งนี้)
      </button>
    </div>
  );
}
