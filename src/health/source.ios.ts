import {
  queryCategorySamples,
  queryStatisticsForQuantity,
  queryWorkoutSamples,
  requestAuthorization,
} from '@kingstinct/react-native-healthkit';
import { HealthSource } from './HealthSource';
import { dayWindow, mapHealthKitSleep, preferPolar, sleepFromSegments, sleepWindow } from './mapping';

const READ = [
  'HKQuantityTypeIdentifierActiveEnergyBurned',
  'HKQuantityTypeIdentifierBasalEnergyBurned',
  'HKCategoryTypeIdentifierSleepAnalysis',
  'HKWorkoutTypeIdentifier',
] as const;

const range = (w: { start: string; end: string }) => ({
  date: { startDate: new Date(w.start), endDate: new Date(w.end) },
});

export function createHealthSource(): HealthSource {
  return {
    async requestPermissions() {
      // HealthKit never reveals whether read access was denied; reads just come back empty.
      return (await requestAuthorization({ toRead: READ })) ? 'granted' : 'denied';
    },

    async getDayEnergy(localDate) {
      const filter = range(dayWindow(localDate));
      const [active, basal] = await Promise.all([
        queryStatisticsForQuantity('HKQuantityTypeIdentifierActiveEnergyBurned', ['cumulativeSum'], { filter, unit: 'kcal' }),
        queryStatisticsForQuantity('HKQuantityTypeIdentifierBasalEnergyBurned', ['cumulativeSum'], { filter, unit: 'kcal' }),
      ]);
      const activeKcal = active.sumQuantity?.quantity ?? 0;
      const basalKcal = basal.sumQuantity?.quantity ?? 0;
      if (activeKcal + basalKcal === 0) return null;
      return { localDate, activeKcal: Math.round(activeKcal), totalKcal: Math.round(activeKcal + basalKcal) };
    },

    async getLastNightSleep(localDate) {
      const samples = await queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', {
        limit: -1,
        filter: range(sleepWindow(localDate)),
      });
      const own = preferPolar(samples, (s) => s.sourceRevision?.source.bundleIdentifier);
      return sleepFromSegments(mapHealthKitSleep(own.map((s) => ({ ...s, value: Number(s.value) }))));
    },

    async getWorkouts(localDate) {
      const workouts = await queryWorkoutSamples({ limit: -1, filter: range(dayWindow(localDate)) });
      return preferPolar(workouts, (w) => w.sourceRevision?.source.bundleIdentifier).map((w) => ({
        start: w.startDate.toISOString(),
        end: w.endDate.toISOString(),
        kcal: Math.round(w.totalEnergyBurned?.quantity ?? 0),
        sport: String(w.workoutActivityType),
      }));
    },
  };
}
