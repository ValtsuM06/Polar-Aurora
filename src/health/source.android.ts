import { aggregateRecord, getGrantedPermissions, initialize, readRecords, requestPermission } from 'react-native-health-connect';
import { HealthSource } from './HealthSource';
import { dayWindow, mapHealthConnectSleep, sleepFromSegments, sleepWindow } from './mapping';

/** Only count data written by Polar Flow, so Health Connect's own BMR estimate doesn't look like Polar data. */
const POLAR_FLOW = ['fi.polar.polarflow'];

const PERMISSIONS = [
  { accessType: 'read', recordType: 'TotalCaloriesBurned' },
  { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'ExerciseSession' },
  // Lets the background refresh read new workouts while the app is closed.
  { accessType: 'read', recordType: 'BackgroundAccessPermission' },
] as const;

const between = (w: { start: string; end: string }) => ({
  operator: 'between' as const,
  startTime: w.start,
  endTime: w.end,
});

export function createHealthSource(): HealthSource {
  let ready: Promise<boolean> | null = null;
  const init = () => (ready ??= initialize());

  return {
    async requestPermissions() {
      if (!(await init())) return 'unavailable';
      await requestPermission([...PERMISSIONS]);
      const granted = await getGrantedPermissions();
      return granted.some((p) => 'recordType' in p && p.recordType === 'TotalCaloriesBurned') ? 'granted' : 'denied';
    },

    async getDayEnergy(localDate) {
      await init();
      const timeRangeFilter = between(dayWindow(localDate));
      const [total, active] = await Promise.all([
        aggregateRecord({ recordType: 'TotalCaloriesBurned', timeRangeFilter, dataOriginFilter: POLAR_FLOW }),
        aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter, dataOriginFilter: POLAR_FLOW }),
      ]);
      const totalKcal = total.ENERGY_TOTAL?.inKilocalories ?? 0;
      if (totalKcal === 0) return null;
      return {
        localDate,
        activeKcal: Math.round(active.ACTIVE_CALORIES_TOTAL?.inKilocalories ?? 0),
        totalKcal: Math.round(totalKcal),
      };
    },

    async getLastNightSleep(localDate) {
      await init();
      const { records } = await readRecords('SleepSession', {
        timeRangeFilter: between(sleepWindow(localDate)),
        dataOriginFilter: POLAR_FLOW,
      });
      return sleepFromSegments(mapHealthConnectSleep(records));
    },

    async getWorkouts(localDate) {
      await init();
      const { records } = await readRecords('ExerciseSession', {
        timeRangeFilter: between(dayWindow(localDate)),
        dataOriginFilter: POLAR_FLOW,
      });
      return Promise.all(
        records.map(async (r) => {
          const energy = await aggregateRecord({
            recordType: 'ActiveCaloriesBurned',
            timeRangeFilter: between({ start: r.startTime, end: r.endTime }),
            dataOriginFilter: POLAR_FLOW,
          });
          return {
            start: r.startTime,
            end: r.endTime,
            kcal: Math.round(energy.ACTIVE_CALORIES_TOTAL?.inKilocalories ?? 0),
            sport: r.title ?? String(r.exerciseType),
          };
        }),
      );
    },
  };
}
