import { toLocalDate } from '../domain/time';
import { polarDay } from '../web/api';
import { HealthSource } from './HealthSource';

/** Web: Polar data comes from Polar AccessLink through the Worker. */
export function createHealthSource(): HealthSource {
  return {
    async requestPermissions() {
      // "Permission" on the web = this phone is linked to a Polar account.
      const today = toLocalDate(new Date().toISOString());
      return (await polarDay(today)).connected ? 'granted' : 'unavailable';
    },
    getDayEnergy: async (d) => (await polarDay(d)).energy,
    getLastNightSleep: async (d) => (await polarDay(d)).sleep,
    getWorkouts: async (d) => (await polarDay(d)).workouts,
    getPlannedWorkouts: async (d) => (await polarDay(d)).planned ?? [],
  };
}
