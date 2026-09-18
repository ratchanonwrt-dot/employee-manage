import { PrismaClient } from "@prisma/client";

const globalForPrisma = global as unknown as { prisma: PrismaClient };

// Already going through Supabase's pgbouncer (transaction mode) — see
// DATABASE_URL. The URL carries connection_limit=1, the textbook serverless
// setting, but it means every Promise.all([...5 queries]) in a page or API
// route actually runs those queries one after another on the single
// connection. Same finding Lamunn-Finance measured on its dashboard. 5 per
// instance is still tiny against pgbouncer's client-side capacity (fewer than
// ten real concurrent users) but lets a page's parallel queries be parallel.
function withConnectionLimit(url: string | undefined): string | undefined {
  if (!url) return url;
  if (/[?&]connection_limit=/.test(url)) return url.replace(/([?&])connection_limit=\d+/, "$1connection_limit=5");
  return `${url}${url.includes("?") ? "&" : "?"}connection_limit=5`;
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ datasources: { db: { url: withConnectionLimit(process.env.DATABASE_URL) } } });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
