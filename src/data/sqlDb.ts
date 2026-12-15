/** The subset of expo-sqlite's SQLiteDatabase that the app uses; lets tests swap in another driver. */
export type SqlParam = string | number | null;

export interface SqlDb {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params: SqlParam[]): Promise<unknown>;
  getAllAsync<T>(source: string, params: SqlParam[]): Promise<T[]>;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS meals (
  id TEXT PRIMARY KEY NOT NULL,
  eaten_at TEXT NOT NULL,
  local_date TEXT NOT NULL,
  items_json TEXT NOT NULL,
  total_json TEXT NOT NULL,
  photo_uri TEXT
);
CREATE INDEX IF NOT EXISTS meals_local_date ON meals(local_date);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`;

export async function migrate(db: SqlDb): Promise<void> {
  await db.execAsync(SCHEMA);
}
