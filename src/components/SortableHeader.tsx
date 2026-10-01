import Link from "next/link";
import type { SortDir } from "@/lib/sort";

export default function SortableHeader({
  label,
  sortKey,
  currentSort,
  currentDir,
  buildHref,
  align = "left",
  className,
}: {
  label: string;
  sortKey: string;
  currentSort: string | undefined;
  currentDir: SortDir;
  buildHref: (key: string, dir: SortDir) => string;
  align?: "left" | "center" | "right";
  className?: string;
}) {
  const active = currentSort === sortKey;
  const nextDir: SortDir = active && currentDir === "asc" ? "desc" : "asc";

  return (
    <th className={`${className ?? "px-4 py-3"} ${align === "center" ? "text-center" : align === "right" ? "text-right" : "text-left"}`}>
      <Link
        href={buildHref(sortKey, nextDir)}
        // หัวคอลัมน์เป็นปุ่มเรียงลำดับ แต่เดิมพื้นที่กดเท่าตัวหนังสือและลูกศร 10px จนไม่รู้ว่ากดได้ —
        // ให้มีพื้นหลังเป็นปุ่มและขยายพื้นที่กด (margin ติดลบชดเชย ไม่ให้คอลัมน์ขยับ)
        className={`-mx-2 -my-1.5 inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 transition hover:bg-brand-50 hover:text-brand-700 ${
          active ? "bg-brand-100 text-brand-700" : ""
        }`}
      >
        {label}
        <span className={`text-xs ${active ? "" : "opacity-50"}`}>{active ? (currentDir === "asc" ? "▲" : "▼") : "⇅"}</span>
      </Link>
    </th>
  );
}
