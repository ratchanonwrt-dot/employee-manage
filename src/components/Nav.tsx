"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import clsx from "clsx";

const roleLabel: Record<string, string> = {
  SUPER_ADMIN: "HR (ทุกสาขา)",
  BRANCH_MANAGER: "ผู้จัดการสาขา",
};

const allLinks = [
  { href: "/dashboard", label: "ภาพรวม", icon: "📊", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
  { href: "/branches", label: "สาขา", icon: "🏬", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
  { href: "/staff", label: "พนักงาน", icon: "👥", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
  { href: "/shifts", label: "ตารางเวร", icon: "🗂️", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
  { href: "/today", label: "วันนี้", icon: "☀️", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
  { href: "/calendar", label: "ปฏิทิน", icon: "📅", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
  { href: "/summary", label: "สรุปเดือน", icon: "📋", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
  { href: "/payroll", label: "คำนวณเงินเดือน", icon: "💰", roles: ["SUPER_ADMIN"] },
  { href: "/accounts", label: "บัญชีผู้ใช้", icon: "🔑", roles: ["SUPER_ADMIN"] },
];

export default function Nav({ role, name }: { role: string; name: string }) {
  const pathname = usePathname();
  const links = allLinks.filter((l) => l.roles.includes(role));

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-gray-200 bg-white px-4 py-6">
      <div className="mb-2 px-2">
        <p className="text-lg font-extrabold tracking-tight text-brand-700">Employee Manage</p>
        <p className="text-xs text-gray-400">ระบบตารางเวร 21 สาขา</p>
      </div>

      <div className="mb-6 rounded-xl bg-brand-50 px-3 py-2">
        <p className="text-sm font-bold text-gray-800">{name}</p>
        <p className="text-xs font-medium text-brand-700">{roleLabel[role] ?? role}</p>
      </div>

      <nav className="flex flex-1 flex-col gap-1">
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
      </nav>
      <button
        onClick={() => signOut({ callbackUrl: "/login" })}
        className="rounded-lg px-3 py-2 text-left text-sm font-medium text-gray-400 hover:bg-red-50 hover:text-red-600"
      >
        ⎋ ออกจากระบบ
      </button>
    </aside>
  );
}
