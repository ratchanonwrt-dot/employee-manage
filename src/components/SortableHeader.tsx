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
        className={`inline-flex items-center gap-1 hover:text-brand-600 ${active ? "text-brand-600" : ""}`}
      >
        {label}
        <span className="text-[10px]">{active ? (currentDir === "asc" ? "▲" : "▼") : "⇅"}</span>
      </Link>
    </th>
  );
}
