import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const defaultUrl = 'postgresql://skill_tree:skill_tree@localhost:5432/skill_tree';

const globalForPool = globalThis as typeof globalThis & { __skillTreePool?: Pool };

export function getPool(): Pool {
  if (!globalForPool.__skillTreePool) {
    globalForPool.__skillTreePool = new Pool({
      connectionString: process.env.DATABASE_URL ?? defaultUrl,
    });
  }
  return globalForPool.__skillTreePool;
}

export const db = drizzle(getPool(), { schema });
