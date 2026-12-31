import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@prisma/client";
import ws from "ws";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const log =
  process.env.NODE_ENV === "development"
    ? (["warn", "error"] as const)
    : (["error"] as const);

const PRISMA_ONLY_PARAMS = [
  "pgbouncer",
  "connection_limit",
  "pool_timeout",
  "channel_binding",
  "schema",
] as const;

function neonConnectionString(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!url.hostname.endsWith(".neon.tech")) return null;
  for (const param of PRISMA_ONLY_PARAMS) url.searchParams.delete(param);
  return url.toString();
}

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL
    ? neonConnectionString(process.env.DATABASE_URL)
    : null;

  if (!connectionString) {
    return new PrismaClient({ log: [...log] });
  }

  // Node >=22 has a global WebSocket; bundled `ws` breaks (mask is not a function).
  neonConfig.webSocketConstructor =
    typeof WebSocket !== "undefined" ? WebSocket : ws;
  const adapter = new PrismaNeon({ connectionString });
  return new PrismaClient({ adapter, log: [...log] });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
