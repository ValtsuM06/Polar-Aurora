import { computeTargets, Targets } from '../domain/targets';
import { suggest, Suggestion } from '../domain/suggestions';
import { localParts, toLocalDate } from '../domain/time';
import { DayEnergy, Macros, Meal, Profile, Sleep, sumMacros, Workout } from '../domain/types';
import { HealthSource, PermissionState } from '../health/HealthSource';

export type TodayStatus = 'ok' | 'no_polar_data' | 'no_permission';

export type Today = {
  localDate: string;
  profile: Profile;
  targets: Targets;
  eaten: Macros;
  meals: Meal[];
  energy: DayEnergy;
  sleep: Sleep;
  workouts: Workout[];
  suggestions: Suggestion[];
  status: TodayStatus;
};

export type TodayDeps = {
  health: HealthSource;
  permission: PermissionState;
  mealsForDay: (localDate: string) => Promise<Meal[]>;
  getProfile: () => Promise<Profile>;
};

export async function loadToday(now: string, deps: TodayDeps): Promise<Today> {
  const localDate = toLocalDate(now);
  const [profile, meals, energy, sleep, workouts] = await Promise.all([
    deps.getProfile(),
    deps.mealsForDay(localDate),
    deps.health.getDayEnergy(localDate),
    deps.health.getLastNightSleep(localDate),
    deps.health.getWorkouts(localDate),
  ]);
  const dayFractionLeft = 1 - localParts(now).minutesOfDay / (24 * 60);
  const targets = computeTargets(profile, energy, workouts, dayFractionLeft);
  const eaten = sumMacros(meals.map((m) => ({ name: '', grams: 0, macros: m.total, confidence: 'high' as const })));
  const status: TodayStatus = deps.permission !== 'granted' ? 'no_permission' : energy ? 'ok' : 'no_polar_data';
  return {
    localDate,
    profile,
    targets,
    eaten,
    meals,
    energy,
    sleep,
    workouts,
    suggestions: suggest({ now, profile, targets, meals, workouts, sleep }),
    status,
  };
}
