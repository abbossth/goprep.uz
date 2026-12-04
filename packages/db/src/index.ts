import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from './generated/prisma/client.js';

export * from './generated/prisma/client.js';
export * from './platform-settings.js';

const globalForPrisma = globalThis as unknown as {
  prismaPool?: Pool;
  prismaClient?: PrismaClient;
};

export function createPrismaClient(connectionString = process.env.DATABASE_URL): PrismaClient {
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required to initialize PrismaClient');
  }
  const pool =
    globalForPrisma.prismaPool ??
    new Pool({
      connectionString,
      // Without this, a request waits forever for a connection when Postgres is unreachable.
      connectionTimeoutMillis: Number(process.env.DATABASE_CONNECT_TIMEOUT_MS || 5_000),
    });
  const adapter = new PrismaPg(pool);
  const client = globalForPrisma.prismaClient ?? new PrismaClient({ adapter });

  if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prismaPool = pool;
    globalForPrisma.prismaClient = client;
  }

  return client;
}
