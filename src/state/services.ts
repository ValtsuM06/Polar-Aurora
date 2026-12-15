import { randomUUID } from 'expo-crypto';
import { analyzeFoodPhoto, AnalyzeResult } from '../ai/analyzeFood';
import { prepareImage } from '../ai/prepareImage';
import { getDb } from '../data/db';
import { createMealRepo, MealRepo } from '../data/mealRepo';
import { createProfileRepo, ProfileRepo } from '../data/profileRepo';
import { health, PermissionState } from '../health';
import { loadToday, Today } from './loadToday';

let repos: Promise<{ meals: MealRepo; profile: ProfileRepo }> | null = null;
export function getRepos() {
  repos ??= getDb().then((db) => ({ meals: createMealRepo(db, randomUUID), profile: createProfileRepo(db) }));
  return repos;
}

let permission: Promise<PermissionState> | null = null;
/** Asks once per app start; HealthKit/Health Connect show their own dialog only the first time. */
export function ensureHealthPermission(force = false): Promise<PermissionState> {
  if (force || !permission) permission = health.requestPermissions();
  return permission;
}

/** In the background no permission dialog can be shown, so reads just try and degrade to "no data". */
export async function loadTodayNow(opts: { background?: boolean } = {}): Promise<Today> {
  const [{ meals, profile }, perm] = await Promise.all([
    getRepos(),
    opts.background ? Promise.resolve<PermissionState>('granted') : ensureHealthPermission(),
  ]);
  return loadToday(new Date().toISOString(), {
    health,
    permission: perm,
    mealsForDay: meals.mealsForDay,
    getProfile: profile.getProfile,
  });
}

export function analyze(uri: string): Promise<AnalyzeResult> {
  return analyzeFoodPhoto(uri, {
    endpoint: process.env.EXPO_PUBLIC_ANALYZE_ENDPOINT ?? '',
    appToken: process.env.EXPO_PUBLIC_APP_TOKEN ?? '',
    prepareImage,
    fetch,
  });
}
