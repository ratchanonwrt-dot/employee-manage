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
  { href: "/dashboard", label: "ภาพรวม", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
  { href: "/branches", label: "สาขา", roles: ["SUPER_ADMIN"] },
  { href: "/staff", label: "พนักงาน", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
  { href: "/shifts", label: "ตารางเวร", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
  { href: "/today", label: "วันนี้", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
  { href: "/calendar", label: "ปฏิทิน", roles: ["SUPER_ADMIN", "BRANCH_MANAGER"] },
];

export default function Nav({ role, name }: { role: string; name: string }) {
  const pathname = usePathname();
  const links = allLinks.filter((l) => l.roles.includes(role));

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-gray-200 bg-white px-4 py-6">
      <div className="mb-6">
        <p className="font-semibold text-gray-800">{name}</p>
        <p className="text-xs text-gray-400">{roleLabel[role] ?? role}</p>
      </div>
      <nav className="flex flex-1 flex-col gap-1">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={clsx(
              "rounded-lg px-3 py-2 text-sm font-medium",
              pathname === link.href ? "bg-brand-50 text-brand-700" : "text-gray-600 hover:bg-gray-100"
            )}
          >
            {link.label}
          </Link>
        ))}
      </nav>
      <button
        onClick={() => signOut({ callbackUrl: "/login" })}
        className="rounded-lg px-3 py-2 text-left text-sm text-gray-400 hover:bg-gray-100"
      >
        ออกจากระบบ
      </button>
    </aside>
  );
}
