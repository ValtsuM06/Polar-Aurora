import { DayEnergy, PlannedWorkout, Sleep, Workout } from '../domain/types';

export type PermissionState = 'granted' | 'denied' | 'unavailable';

/** Reads Polar data that Polar Flow has synced into Apple Health or Health Connect. */
export interface HealthSource {
  requestPermissions(): Promise<PermissionState>;
  /** null when Polar Flow has not synced energy for this day yet (or access was denied) */
  getDayEnergy(localDate: string): Promise<DayEnergy>;
  /** the night that ended on the morning of localDate, or null */
  getLastNightSleep(localDate: string): Promise<Sleep>;
  getWorkouts(localDate: string): Promise<Workout[]>;
  /** calendar workouts planned for localDate (web: Google Calendar via the Worker) */
  getPlannedWorkouts?(localDate: string): Promise<PlannedWorkout[]>;
}

/** Wraps a source so that any read failure (e.g. access denied) degrades to "no data". */
export function safe(source: HealthSource): HealthSource {
  const guard = <T>(fallback: T) => async (p: Promise<T>): Promise<T> => {
    try {
      return await p;
    } catch (e) {
      console.warn('health read failed', e);
      return fallback;
    }
  };
  return {
    requestPermissions: () => guard<PermissionState>('unavailable')(source.requestPermissions()),
    getDayEnergy: (d) => guard<DayEnergy>(null)(source.getDayEnergy(d)),
    getLastNightSleep: (d) => guard<Sleep>(null)(source.getLastNightSleep(d)),
    getWorkouts: (d) => guard<Workout[]>([])(source.getWorkouts(d)),
    getPlannedWorkouts: (d) => guard<PlannedWorkout[]>([])(source.getPlannedWorkouts?.(d) ?? Promise.resolve([])),
  };
}
