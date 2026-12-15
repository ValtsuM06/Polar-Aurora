import * as SQLite from 'expo-sqlite';
import { migrate, SqlDb } from './sqlDb';

let dbPromise: Promise<SqlDb> | null = null;

export function getDb(): Promise<SqlDb> {
  dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync('polar-aurora.db');
    await migrate(db);
    return db;
  })();
  return dbPromise;
}
