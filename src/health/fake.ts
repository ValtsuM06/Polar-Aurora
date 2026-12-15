import { DayEnergy, Sleep, Workout } from '../domain/types';
import { HealthSource, PermissionState } from './HealthSource';

export function fakeHealthSource(data: {
  permission?: PermissionState;
  energy?: DayEnergy;
  sleep?: Sleep;
  workouts?: Workout[];
}): HealthSource {
  const denied = data.permission === 'denied' || data.permission === 'unavailable';
  return {
    requestPermissions: async () => data.permission ?? 'granted',
    getDayEnergy: async () => (denied ? null : (data.energy ?? null)),
    getLastNightSleep: async () => (denied ? null : (data.sleep ?? null)),
    getWorkouts: async () => (denied ? [] : (data.workouts ?? [])),
  };
}
