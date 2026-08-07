export type SortDir = "asc" | "desc";

/** Generic comparator for table sorting — strings collate in Thai locale,
 * nulls always sort last regardless of direction (missing data shouldn't
 * jump to the top just because the direction flipped). */
export function compareValues(a: string | number | boolean | null | undefined, b: string | number | boolean | null | undefined, dir: SortDir): number {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;

  let result: number;
  if (typeof a === "string" && typeof b === "string") {
    result = a.localeCompare(b, "th");
  } else {
    result = Number(a) - Number(b);
  }
  return dir === "asc" ? result : -result;
}
