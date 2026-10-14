"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import clsx from "clsx";
import AppSwitcher from "./AppSwitcher";

const roleLabel: Record<string, string> = {
  MASTER: "Master (สูงสุด)",
  MANAGER: "Manager",
  SUPERVISOR: "Supervisor",
  HR: "HR",
  OFFICER: "Officer",
};

// Links visible to everyone above OFFICER — every such role sees every branch,
// permissions only gate specific actions. Grouped by employee population
// (branch front-line staff vs. factory workers) so the two parallel systems
// (rooms/payroll/etc. exist for both) don't read as one flat, ambiguous list.
// Grouped by WHO opens it and WHAT FOR, not by which table the page happens to
// read. Payroll pages in particular used to be scattered across four groups —
// one under branches, one under the factory, one under the office, one loose —
// so "where do I go to run payroll" had four possible answers and none of them
// looked like the place. Each area below is one job someone actually has.
//
// OFFICER is different on purpose: those accounts exist for one narrow task
// (e.g. a live-seller who only ever types their own TikTok commission), not
// general HR/ops browsing, so `officerGate` says what actual permission
// justifies showing it to that role — `null` means "never for OFFICER, no
// permission makes this page theirs to browse." Every other role ignores
// `officerGate` entirely and keeps seeing all of these unconditionally.
interface NavLink {
  href: string;
  label: string;
  icon: string;
  // Omitted entirely (as on every link that's already conditionally added
  // based on a real granted permission, e.g. the employment-dates or TikTok
  // extras below) means "already gated by the caller, no further check
  // needed" — it's shown to OFFICER too. Only the base "everyone sees this"
  // lists above set it explicitly: null = never for OFFICER.
  officerGate?: string | string[] | null;
}

const dataLinks: NavLink[] = [
  { href: "/dashboard", label: "ภาพรวม", icon: "📊", officerGate: null },
  { href: "/staff", label: "พนักงานสาขา", icon: "👥", officerGate: "employee." },
  { href: "/factory/employees", label: "พนักงานโรงงาน", icon: "👷", officerGate: "factory.employee." },
  { href: "/office/employees", label: "พนักงานออฟฟิส", icon: "💼", officerGate: "office.employee." },
  { href: "/staff/log", label: "ประวัติย้ายสาขา", icon: "🧾", officerGate: null },
  { href: "/branches", label: "ตั้งค่าสาขา", icon: "🏬", officerGate: "branch." },
];

const branchLinks: NavLink[] = [
  { href: "/today", label: "วันนี้ / ปฏิทิน / สรุปเดือน", icon: "☀️", officerGate: "today.override.edit" },
  { href: "/shifts", label: "ตารางเวร", icon: "🗂️", officerGate: "shift.edit" },
  { href: "/pt-schedule", label: "จัดกะ Part-time", icon: "🧑‍💼", officerGate: "today.override.edit" },
  { href: "/adjustments/branch", label: "OT/ขาด/ลา/เบิก", icon: "📝", officerGate: "today.override.edit" },
  { href: "/housing", label: "ที่พักพนักงาน (หอ)", icon: "🛏️", officerGate: ["housing.", "employee.edit.room"] },
];

// Its own area rather than a line item under branches — check-in has grown
// from "one attendance page" into daily review, device pairing, and now
// per-branch allowed-employee management, enough to deserve its own heading.
const checkinLinks: NavLink[] = [{ href: "/attendance", label: "เวลาเข้า-ออกงาน / ตั้งค่า", icon: "📸", officerGate: "attendance.view" }];

const factoryLinks: NavLink[] = [
  { href: "/factory/attendance", label: "เวลา/OT โรงงาน", icon: "🕒", officerGate: "factory.attendance.edit" },
  { href: "/adjustments/factory", label: "OT/ขาด/ลา/เบิก", icon: "📝", officerGate: "factory.attendance.edit" },
  { href: "/factory/rooms", label: "ห้องพักโรงงาน", icon: "🏠", officerGate: ["factory.room.", "factory.employee.edit.room"] },
];

const officeLinks: NavLink[] = [{ href: "/adjustments/office", label: "รายได้/รายหัก", icon: "📝", officerGate: "office.attendance.edit" }];

/** Does this role actually justify seeing the link? Every role but OFFICER
 * always does (see the comment above dataLinks). For OFFICER, `officerGate`
 * decides: null never passes; a string matches an exact permission key OR is
 * treated as a category prefix (any granted key starting with it) when it
 * ends in "."; an array passes if any entry does. */
function canSeeLink(link: NavLink, role: string, permissions: Record<string, boolean>): boolean {
  if (role !== "OFFICER" || link.officerGate === undefined) return true;
  const gates = link.officerGate === null ? [] : Array.isArray(link.officerGate) ? link.officerGate : [link.officerGate];
  return gates.some((gate) => (gate.endsWith(".") ? Object.keys(permissions).some((k) => k.startsWith(gate) && permissions[k]) : permissions[gate]));
}

/** One colour per work area, so which block you're in is obvious before you
 * read anything. Written as whole class strings rather than built from a
 * variable — Tailwind only ships classes it can see literally in the source. */
type Tone = keyof typeof TONES;

const TONES = {
  slate: {
    title: "text-slate-700",
    bar: "bg-slate-400",
    tab: "bg-slate-50",
    active: "bg-slate-600 text-white",
    idle: "text-gray-600 hover:bg-slate-100 hover:text-slate-800",
  },
  blue: {
    title: "text-brand-700",
    bar: "bg-brand-500",
    tab: "bg-brand-50/60",
    active: "bg-brand-600 text-white",
    idle: "text-gray-600 hover:bg-brand-50 hover:text-brand-700",
  },
  amber: {
    title: "text-amber-700",
    bar: "bg-amber-500",
    tab: "bg-amber-50/60",
    active: "bg-amber-600 text-white",
    idle: "text-gray-600 hover:bg-amber-50 hover:text-amber-800",
  },
  violet: {
    title: "text-violet-700",
    bar: "bg-violet-500",
    tab: "bg-violet-50/60",
    active: "bg-violet-600 text-white",
    idle: "text-gray-600 hover:bg-violet-50 hover:text-violet-800",
  },
  emerald: {
    title: "text-emerald-700",
    bar: "bg-emerald-500",
    tab: "bg-emerald-50/60",
    active: "bg-emerald-600 text-white",
    idle: "text-gray-600 hover:bg-emerald-50 hover:text-emerald-800",
  },
  rose: {
    title: "text-rose-700",
    bar: "bg-rose-400",
    tab: "bg-rose-50/60",
    active: "bg-rose-600 text-white",
    idle: "text-gray-600 hover:bg-rose-50 hover:text-rose-800",
  },
} as const;

/** One work area, collapsed to just its heading until opened — seven groups'
 * worth of links shown all at once is what actually reads as "เยอะมาก" here,
 * not any one group on its own. The heading itself is the toggle, and the
 * group holding the current page opens itself automatically (see the
 * `openGroup` effect in Nav) so you're never hunting for where you already
 * are. */
function NavGroup({
  title,
  hint,
  tone = "slate",
  links,
  pathname,
  open,
  onToggle,
}: {
  title?: string;
  hint?: string;
  tone?: Tone;
  links: NavLink[];
  pathname: string;
  open: boolean;
  onToggle: () => void;
}) {
  if (links.length === 0) return null;
  const t = TONES[tone];

  return (
    <div className={clsx("mb-3 rounded-xl py-2 pl-2 pr-1", t.tab)}>
      {title && (
        <button
          type="button"
          onClick={onToggle}
          className="mb-1.5 flex w-full items-center gap-2 px-1 text-left"
          aria-expanded={open}
        >
          <span className={clsx("h-6 w-1 shrink-0 rounded-full", t.bar)} />
          <div className="min-w-0 flex-1">
            <p className={clsx("text-xs font-extrabold tracking-wide", t.title)}>{title}</p>
            {hint && <p className="truncate text-[10px] font-medium text-gray-400">{hint}</p>}
          </div>
          <span className={clsx("shrink-0 text-[10px] transition-transform", t.title, open && "rotate-90")}>▸</span>
        </button>
      )}
      {open && (
        <div className="flex flex-col gap-0.5">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={clsx(
                "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors",
                pathname === link.href ? clsx("font-bold shadow-sm", t.active) : clsx("font-medium", t.idle)
              )}
            >
              <span>{link.icon}</span>
              {link.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Nav({
  role,
  name,
  permissions,
}: {
  role: string;
  name: string;
  permissions: Record<string, boolean>;
}) {
  const pathname = usePathname();
  const isMaster = role === "MASTER";
  const [mobileOpen, setMobileOpen] = useState(false);

  // Close the drawer automatically after navigating to a new page on mobile.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const seeable = (links: NavLink[]) => links.filter((l) => canSeeLink(l, role, permissions));

  const dataGroupLinks = [
    ...seeable(dataLinks),
    ...(permissions["employee.edit.employmentDates"] || permissions["factory.employee.edit.employmentDates"]
      ? [{ href: "/employment-dates", label: "เริ่มงาน/ลาออกไม่เต็มเดือน", icon: "📆" }]
      : []),
  ];
  const officeGroupLinks = [
    ...seeable(officeLinks),
    ...(permissions["office.tiktok.record"] || permissions["office.tiktok.approve"]
      ? [{ href: "/office/tiktok", label: "ค่าคอม TikTok", icon: "📱" }]
      : []),
    ...(permissions["report.officePayroll.view"] ? [{ href: "/office/payroll", label: "เงินเดือนออฟฟิส", icon: "💰" }] : []),
  ];
  // Everything about paying people, in the order it actually gets done:
  // check the data, approve it, then calculate and close.
  const payrollGroupLinks = [
    ...(permissions["payroll.branchReview.confirm"] ? [{ href: "/payroll/review", label: "ตรวจสอบข้อมูลสาขา", icon: "🔍" }] : []),
    ...(permissions["payroll.entryApproval.approve"] ? [{ href: "/approvals", label: "Approve ก่อนปิดรอบ", icon: "✅" }] : []),
    ...(permissions["report.payroll.view"] ? [{ href: "/payroll", label: "คำนวณเงินเดือนสาขา", icon: "💰" }] : []),
    ...(permissions["report.payroll.view"] ? [{ href: "/payroll/pt", label: "เงินเดือน Part-time (รายสัปดาห์)", icon: "🗓️" }] : []),
    ...(permissions["report.factoryPayroll.view"] ? [{ href: "/factory/payroll", label: "เงินเดือนโรงงาน", icon: "🏭" }] : []),
    ...(permissions["report.payroll.view"] || permissions["report.factoryPayroll.view"] || permissions["report.officePayroll.view"]
      ? [{ href: "/payroll/summary", label: "สรุปรวม + สลิป + ไฟล์โอนเงิน", icon: "🧮" }]
      : []),
    ...(permissions["report.accountingMonthly.view"] ? [{ href: "/reports/accounting-monthly", label: "ภงด.1 + ประกันสังคมรายเดือน", icon: "📋" }] : []),
    // Same gate as changing someone's ช่องทางรับเงิน (see canManagePaymentAgents).
    ...(permissions["employee.edit.paymentChannel"] || permissions["factory.employee.edit.paymentChannel"]
      ? [{ href: "/payroll/agents", label: "ตัวแทนรับเงินโอน", icon: "🤝" }]
      : []),
  ];
  const adminLinks = [
    ...(isMaster ? [{ href: "/accounts", label: "บัญชีผู้ใช้", icon: "🔑" }] : []),
    ...(isMaster ? [{ href: "/permissions", label: "ตั้งค่าสิทธิ์", icon: "🛡️" }] : []),
  ];

  // Titles double as the accordion's keys — each is already unique across the
  // groups rendered below.
  const groupDefs = [
    { title: "ข้อมูลรวม", links: dataGroupLinks },
    { title: "สาขา + Part-time", links: branchLinks },
    { title: "Check-in", links: checkinLinks },
    { title: "โรงงาน", links: factoryLinks },
    { title: "ออฟฟิส", links: officeGroupLinks },
    { title: "เงินเดือน", links: payrollGroupLinks },
    { title: "ผู้ดูแลระบบ", links: adminLinks },
  ];
  const activeGroupTitle = groupDefs.find((g) => g.links.some((l) => l.href === pathname))?.title ?? null;
  const [openGroup, setOpenGroup] = useState<string | null>(activeGroupTitle);

  // Whichever group holds the page you just navigated to opens on its own —
  // manually opening a different group in the meantime is still yours to do,
  // this only fires again once the route itself changes.
  useEffect(() => {
    if (activeGroupTitle) setOpenGroup(activeGroupTitle);
  }, [activeGroupTitle]);

  return (
    <>
      {/* Mobile top bar — the sidebar below is off-screen by default on small
          screens, so this is the only way to reach the menu on a phone. */}
      <div className="flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 md:hidden">
        <p className="text-lg font-extrabold tracking-tight text-brand-700">Employee Manage</p>
        <button
          onClick={() => setMobileOpen(true)}
          aria-label="เปิดเมนู"
          className="rounded-lg border border-gray-200 px-3 py-2 text-xl text-gray-600"
        >
          ☰
        </button>
      </div>

      {mobileOpen && <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setMobileOpen(false)} />}

      <aside
        className={clsx(
          "fixed inset-y-0 left-0 z-50 flex w-72 shrink-0 flex-col overflow-y-auto border-r border-gray-200 bg-white px-4 py-6 transition-transform duration-200 md:static md:z-auto md:w-60 md:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="mb-2 flex items-center justify-between px-2">
          <div>
            <p className="text-lg font-extrabold tracking-tight text-brand-700">Employee Manage</p>
            <p className="text-xs text-gray-400">ตารางเวร · เช็คอิน · เงินเดือน</p>
          </div>
          <button onClick={() => setMobileOpen(false)} aria-label="ปิดเมนู" className="rounded-lg px-2 py-1 text-2xl text-gray-400 md:hidden">
            ✕
          </button>
        </div>

        <div className="mb-6 rounded-xl bg-brand-50 px-3 py-2">
          <p className="text-sm font-bold text-gray-800">{name}</p>
          <p className="text-xs font-medium text-brand-700">{roleLabel[role] ?? role}</p>
        </div>

        <AppSwitcher current="hr" />

        <nav className="flex flex-1 flex-col overflow-y-auto">
          <NavGroup
            title="ข้อมูลรวม"
            hint="ทะเบียนพนักงานทุกประเภท"
            tone="slate"
            links={dataGroupLinks}
            pathname={pathname}
            open={openGroup === "ข้อมูลรวม"}
            onToggle={() => setOpenGroup((v) => (v === "ข้อมูลรวม" ? null : "ข้อมูลรวม"))}
          />
          <NavGroup
            title="สาขา + Part-time"
            hint="จัดคน ตารางเวร"
            tone="blue"
            links={seeable(branchLinks)}
            pathname={pathname}
            open={openGroup === "สาขา + Part-time"}
            onToggle={() => setOpenGroup((v) => (v === "สาขา + Part-time" ? null : "สาขา + Part-time"))}
          />
          <NavGroup
            title="Check-in"
            hint="เช็คอิน ตั้งค่า พนักงาน อุปกรณ์"
            tone="blue"
            links={seeable(checkinLinks)}
            pathname={pathname}
            open={openGroup === "Check-in"}
            onToggle={() => setOpenGroup((v) => (v === "Check-in" ? null : "Check-in"))}
          />
          <NavGroup
            title="โรงงาน"
            hint="เวลา ขาด ลา OT"
            tone="amber"
            links={seeable(factoryLinks)}
            pathname={pathname}
            open={openGroup === "โรงงาน"}
            onToggle={() => setOpenGroup((v) => (v === "โรงงาน" ? null : "โรงงาน"))}
          />
          <NavGroup
            title="ออฟฟิส"
            hint="ลา OT เงินเดือน"
            tone="violet"
            links={officeGroupLinks}
            pathname={pathname}
            open={openGroup === "ออฟฟิส"}
            onToggle={() => setOpenGroup((v) => (v === "ออฟฟิส" ? null : "ออฟฟิส"))}
          />
          <NavGroup
            title="เงินเดือน"
            hint="ตรวจ → approve → คำนวณ → สลิป"
            tone="emerald"
            links={payrollGroupLinks}
            pathname={pathname}
            open={openGroup === "เงินเดือน"}
            onToggle={() => setOpenGroup((v) => (v === "เงินเดือน" ? null : "เงินเดือน"))}
          />
          <NavGroup
            title="ผู้ดูแลระบบ"
            tone="rose"
            links={adminLinks}
            pathname={pathname}
            open={openGroup === "ผู้ดูแลระบบ"}
            onToggle={() => setOpenGroup((v) => (v === "ผู้ดูแลระบบ" ? null : "ผู้ดูแลระบบ"))}
          />
        </nav>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="rounded-lg px-3 py-2 text-left text-sm font-medium text-gray-400 hover:bg-red-50 hover:text-red-600"
        >
          ⎋ ออกจากระบบ
        </button>
      </aside>
    </>
  );
}
