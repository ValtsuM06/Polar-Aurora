import { SqlDb } from './sqlDb';

export async function kvGet<T>(db: SqlDb, key: string, fallback: T): Promise<T> {
  const rows = await db.getAllAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return rows[0] ? (JSON.parse(rows[0].value) as T) : fallback;
}

export async function kvSet<T>(db: SqlDb, key: string, value: T): Promise<void> {
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, JSON.stringify(value)]);
}
