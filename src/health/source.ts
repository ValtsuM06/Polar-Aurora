import { HealthSource } from './HealthSource';

/** Fallback for platforms without a health store (web). Platform files: source.ios.ts, source.android.ts */
export function createHealthSource(): HealthSource {
  return {
    requestPermissions: async () => 'unavailable',
    getDayEnergy: async () => null,
    getLastNightSleep: async () => null,
    getWorkouts: async () => [],
  };
}
