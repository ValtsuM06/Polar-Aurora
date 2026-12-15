import { randomUUID } from 'expo-crypto';
import { getDb } from '../data/db';
import { createMealRepo, MealRepo } from '../data/mealRepo';
import { createProfileRepo, ProfileRepo } from '../data/profileRepo';

export type Repos = { meals: MealRepo; profile: ProfileRepo };

let repos: Promise<Repos> | null = null;
/** Native: SQLite. Web: repos.web.ts (localStorage). */
export function getRepos(): Promise<Repos> {
  repos ??= getDb().then((db) => ({ meals: createMealRepo(db, randomUUID), profile: createProfileRepo(db) }));
  return repos;
}
