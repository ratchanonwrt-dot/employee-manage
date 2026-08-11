import { Prisma } from "@prisma/client";

/** Normalizes a Prisma value for JSON storage / comparison (Decimal -> number). */
function normalize(value: unknown): unknown {
  if (value instanceof Prisma.Decimal) return value.toNumber();
  if (value instanceof Date) return value.toISOString();
  if (value === undefined) return null;
  return value;
}

/** Compares the employee's current DB row against a proposed partial update and
 * returns only the fields that actually changed, as { field: { from, to } }. */
export function diffEmployeeFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Record<string, { from: unknown; to: unknown }> {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of Object.keys(after)) {
    const from = normalize(before[key]);
    const to = normalize(after[key]);
    if (from !== to) changes[key] = { from, to };
  }
  return changes;
}

/** Diffs two sorted branch-id lists (used for the allowedBranchIds set, which
 * isn't a plain scalar field on Employee). */
export function diffBranchIdList(before: string[], after: string[]): { from: string[]; to: string[] } | null {
  const a = [...before].sort();
  const b = [...after].sort();
  if (a.length === b.length && a.every((id, i) => id === b[i])) return null;
  return { from: a, to: b };
}
