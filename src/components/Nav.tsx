"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import clsx from "clsx";

const roleLabel: Record<string, string> = {
  MASTER: "Master (สูงสุด)",
  MANAGER: "Manager",
  SUPERVISOR: "Supervisor",
  HR: "HR",
  OFFICER: "Officer",
};

// Links visible to everyone, regardless of role — every role sees every branch,
// permissions only gate specific actions. Grouped by employee population
// (branch front-line staff vs. factory workers) so the two parallel systems
// (rooms/payroll/etc. exist for both) don't read as one flat, ambiguous list.
const overviewLinks = [{ href: "/dashboard", label: "ภาพรวม", icon: "📊" }];

const branchStaffLinks = [
  { href: "/branches", label: "สาขา", icon: "🏬" },
  { href: "/staff", label: "พนักงานสาขา", icon: "👥" },
  { href: "/shifts", label: "ตารางเวร", icon: "🗂️" },
  { href: "/pt-schedule", label: "จัดกะพนักงาน Part-time", icon: "🧑‍💼" },
  { href: "/today", label: "วันนี้ / ปฏิทิน / สรุปเดือน", icon: "☀️" },
  { href: "/attendance", label: "เวลาเข้า-ออกงาน", icon: "📸" },
  { href: "/adjustments/branch", label: "OT/ขาด/ลา/เบิก", icon: "📝" },
];

const branchOpsLinks = [{ href: "/housing", label: "ที่พักพนักงานสาขา (หอ)", icon: "🛏️" }];

const factoryLinks = [
  { href: "/factory/employees", label: "พนักงานโรงงาน", icon: "👷" },
  { href: "/factory/rooms", label: "ห้องพักโรงงาน", icon: "🏠" },
  { href: "/factory/attendance", label: "เวลา/OT โรงงาน", icon: "🕒" },
  { href: "/adjustments/factory", label: "OT/ขาด/ลา/เบิก", icon: "📝" },
];

const officeLinks = [
  { href: "/office/employees", label: "พนักงานออฟฟิส", icon: "🗂️" },
  { href: "/adjustments/office", label: "OT/ลา", icon: "📝" },
];

interface NavLink {
  href: string;
  label: string;
  icon: string;
}

function NavGroup({ title, links, pathname }: { title?: string; links: NavLink[]; pathname: string }) {
  if (links.length === 0) return null;
  return (
    <div className="mb-4">
      {title && <p className="mb-1 px-3 text-[11px] font-bold uppercase tracking-wider text-gray-400">{title}</p>}
      <div className="flex flex-col gap-1">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={clsx(
              "flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
              pathname === link.href
                ? "bg-brand-600 font-bold text-white shadow-sm"
                : "font-medium text-gray-600 hover:bg-brand-50 hover:text-brand-700"
            )}
          >
            <span>{link.icon}</span>
            {link.label}
          </Link>
        ))}
      </div>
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

  const branchStaffGroupLinks = [
    ...branchStaffLinks,
    ...(permissions["payroll.branchReview.confirm"] ? [{ href: "/payroll/review", label: "ตรวจสอบข้อมูลสาขา", icon: "✅" }] : []),
  ];
  const branchOpsGroupLinks = [
    ...branchOpsLinks,
    ...(permissions["report.payroll.view"] ? [{ href: "/payroll", label: "คำนวณเงินเดือน", icon: "💰" }] : []),
    ...(permissions["report.payroll.view"] ? [{ href: "/payroll/pt", label: "เงินเดือน PT (รายสัปดาห์)", icon: "🗓️" }] : []),
    { href: "/staff/log", label: "Log เข้า-ย้ายสาขา", icon: "🧾" },
  ];
  const factoryGroupLinks = [
    ...factoryLinks,
    ...(permissions["report.factoryPayroll.view"] ? [{ href: "/factory/payroll", label: "เงินเดือนโรงงาน", icon: "🏭" }] : []),
  ];
  const officeGroupLinks = [
    ...officeLinks,
    ...(permissions["report.officePayroll.view"] ? [{ href: "/office/payroll", label: "เงินเดือนออฟฟิส", icon: "💼" }] : []),
  ];
  const approvalLinks = [
    ...(permissions["report.payroll.view"] || permissions["report.factoryPayroll.view"] || permissions["report.officePayroll.view"]
      ? [{ href: "/payroll/summary", label: "สรุปเงินเดือนรวม", icon: "🧮" }]
      : []),
    ...(permissions["payroll.entryApproval.approve"] ? [{ href: "/approvals", label: "Approve ก่อนปิดรอบ", icon: "✅" }] : []),
    ...(permissions["employee.edit.employmentDates"] || permissions["factory.employee.edit.employmentDates"]
      ? [{ href: "/employment-dates", label: "เริ่มงาน/ลาออกไม่เต็มเดือน", icon: "📆" }]
      : []),
  ];
  const adminLinks = [
    ...(isMaster ? [{ href: "/accounts", label: "บัญชีผู้ใช้", icon: "🔑" }] : []),
    ...(isMaster ? [{ href: "/permissions", label: "ตั้งค่าสิทธิ์", icon: "🛡️" }] : []),
  ];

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
            <p className="text-xs text-gray-400">ระบบตารางเวร 21 สาขา</p>
          </div>
          <button onClick={() => setMobileOpen(false)} aria-label="ปิดเมนู" className="rounded-lg px-2 py-1 text-2xl text-gray-400 md:hidden">
            ✕
          </button>
        </div>

        <div className="mb-6 rounded-xl bg-brand-50 px-3 py-2">
          <p className="text-sm font-bold text-gray-800">{name}</p>
          <p className="text-xs font-medium text-brand-700">{roleLabel[role] ?? role}</p>
        </div>

        <nav className="flex flex-1 flex-col overflow-y-auto">
          <NavGroup links={overviewLinks} pathname={pathname} />
          <NavGroup title="พนักงานสาขา" links={branchStaffGroupLinks} pathname={pathname} />
          <NavGroup title="ห้องพักและเงินเดือนสาขา" links={branchOpsGroupLinks} pathname={pathname} />
          <NavGroup title="พนักงานโรงงาน" links={factoryGroupLinks} pathname={pathname} />
          <NavGroup title="พนักงานออฟฟิส" links={officeGroupLinks} pathname={pathname} />
          <NavGroup links={approvalLinks} pathname={pathname} />
          <NavGroup title="ผู้ดูแลระบบ" links={adminLinks} pathname={pathname} />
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
