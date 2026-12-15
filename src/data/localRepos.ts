import { DEFAULT_TZ, toLocalDate } from '../domain/time';
import { Meal, Profile } from '../domain/types';
import type { MealRepo } from './mealRepo';
import { DEFAULT_PROFILE, ProfileRepo } from './profileRepo';

/** The part of window.localStorage the web app uses. */
export type KeyValueStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

const read = <T,>(s: KeyValueStorage, key: string, fallback: T): T => {
  const v = s.getItem(key);
  if (v === null) return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
};
const dayKey = (localDate: string) => `meals:${localDate}`;

/** Meals stored per day in localStorage (web). Photos are not kept: they would not fit. */
export function createLocalMealRepo(s: KeyValueStorage, newId: () => string, tz: string = DEFAULT_TZ): MealRepo {
  return {
    async addMeal(m) {
      const { photoUri: _photo, ...rest } = m;
      const meal: Meal = { ...rest, id: newId(), localDate: toLocalDate(m.eatenAt, tz) };
      const day = read<Meal[]>(s, dayKey(meal.localDate), []);
      s.setItem(dayKey(meal.localDate), JSON.stringify([...day, meal]));
      s.setItem(`meal-day:${meal.id}`, meal.localDate);
      return meal;
    },
    async mealsForDay(localDate) {
      return read<Meal[]>(s, dayKey(localDate), []).sort((a, b) => a.eatenAt.localeCompare(b.eatenAt));
    },
    async deleteMeal(id) {
      const date = s.getItem(`meal-day:${id}`);
      if (!date) return;
      s.setItem(dayKey(date), JSON.stringify(read<Meal[]>(s, dayKey(date), []).filter((m) => m.id !== id)));
    },
  };
}

export function createLocalProfileRepo(s: KeyValueStorage): ProfileRepo {
  return {
    async getProfile() {
      return { ...DEFAULT_PROFILE, ...read<Partial<Profile>>(s, 'profile', {}) };
    },
    async saveProfile(p) {
      s.setItem('profile', JSON.stringify(p));
    },
  };
}
