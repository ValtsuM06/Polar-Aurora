import { Profile } from '../domain/types';
import { SqlDb } from './sqlDb';

export const DEFAULT_PROFILE: Profile = { weightKg: 70, sport: '', usualTrainingTimes: [] };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Parses "17:00, 7:30" into sorted valid "HH:MM" strings; invalid entries are dropped. */
export function parseTrainingTimes(text: string): string[] {
  return text
    .split(/[,\s]+/)
    .map((t) => t.trim().replace('.', ':'))
    .map((t) => (/^\d:\d\d$/.test(t) ? `0${t}` : t))
    .filter((t) => HHMM.test(t))
    .sort();
}

export type ProfileRepo = {
  getProfile(): Promise<Profile>;
  saveProfile(p: Profile): Promise<void>;
};

export function createProfileRepo(db: SqlDb): ProfileRepo {
  return {
    async getProfile() {
      const rows = await db.getAllAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['profile']);
      return rows[0] ? { ...DEFAULT_PROFILE, ...(JSON.parse(rows[0].value) as Partial<Profile>) } : DEFAULT_PROFILE;
    },
    async saveProfile(p) {
      await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['profile', JSON.stringify(p)]);
    },
  };
}
