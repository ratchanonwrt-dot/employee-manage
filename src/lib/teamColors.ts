// Distinct color per factory team so they're visually scannable in lists —
// falls back to a neutral color for any team added later that isn't in the map.
const TEAM_COLOR: Record<string, { badge: string; text: string }> = {
  "Candy Team": { badge: "bg-pink-100 text-pink-700", text: "text-pink-600" },
  "Office Team": { badge: "bg-blue-100 text-blue-700", text: "text-blue-600" },
  "Crepe Team": { badge: "bg-orange-100 text-orange-700", text: "text-orange-600" },
  "คนขับ": { badge: "bg-green-100 text-green-700", text: "text-green-600" },
};
const DEFAULT_TEAM_COLOR = { badge: "bg-amber-100 text-amber-700", text: "text-amber-600" };

export function teamBadgeClass(name: string): string {
  return (TEAM_COLOR[name] ?? DEFAULT_TEAM_COLOR).badge;
}

export function teamTextClass(name: string): string {
  return (TEAM_COLOR[name] ?? DEFAULT_TEAM_COLOR).text;
}
