import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema/index.js";

export * from "./schema/index.js";
export { schema };

let _db: ReturnType<typeof drizzle> | null = null;

export function getDb(connectionString: string) {
  if (!_db) {
    const pool = new Pool({ connectionString });
    _db = drizzle(pool, { schema });
  }
  return _db;
}

export type DB = ReturnType<typeof getDb>;
