import Database from 'better-sqlite3';
import { SqlDb, SqlParam } from '../data/sqlDb';

/** In-memory SqlDb for tests, backed by better-sqlite3. */
export function memoryDb(): SqlDb {
  const db = new Database(':memory:');
  return {
    async execAsync(source) {
      db.exec(source);
    },
    async runAsync(source, params: SqlParam[]) {
      return db.prepare(source).run(...params);
    },
    async getAllAsync<T>(source: string, params: SqlParam[]) {
      return db.prepare(source).all(...params) as T[];
    },
  };
}
