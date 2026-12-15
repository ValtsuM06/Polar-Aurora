import { DEFAULT_TZ, localTimeToIso, previousLocalDate, toLocalDate } from '../domain/time';
import { Sleep } from '../domain/types';

export type SleepStage = 'deep' | 'rem' | 'light' | 'asleep' | 'awake' | 'inBed';
export type SleepSegment = { start: string; end: string; stage: SleepStage };

/** Night window for a morning: previous day 18:00 → this day 14:00, local time. */
export function sleepWindow(localDate: string, tz: string = DEFAULT_TZ): { start: string; end: string } {
  return {
    start: localTimeToIso(previousLocalDate(localDate), 18 * 60, tz),
    end: localTimeToIso(localDate, 14 * 60, tz),
  };
}

export function dayWindow(localDate: string, tz: string = DEFAULT_TZ): { start: string; end: string } {
  return { start: localTimeToIso(localDate, 0, tz), end: localTimeToIso(localDate, 24 * 60, tz) };
}

const minutes = (s: SleepSegment) => Math.max(0, Date.parse(s.end) - Date.parse(s.start)) / 60_000;

/** Sums stage minutes. Unstaged "asleep" counts as light sleep. Returns null when nothing was recorded. */
export function sleepFromSegments(segments: SleepSegment[], tz: string = DEFAULT_TZ): Sleep {
  const counted = segments.filter((s) => s.stage !== 'inBed');
  if (counted.length === 0) return null;
  const sum = (stages: SleepStage[]) =>
    Math.round(counted.filter((s) => stages.includes(s.stage)).reduce((a, s) => a + minutes(s), 0));
  const deepMin = sum(['deep']);
  const remMin = sum(['rem']);
  const lightMin = sum(['light', 'asleep']);
  const awakeMin = sum(['awake']);
  const start = counted.reduce((a, s) => (Date.parse(s.start) < Date.parse(a) ? s.start : a), counted[0].start);
  const end = counted.reduce((a, s) => (Date.parse(s.end) > Date.parse(a) ? s.end : a), counted[0].end);
  const totalMin = deepMin + remMin + lightMin;
  if (totalMin === 0) return null;
  return { endLocalDate: toLocalDate(end, tz), start, end, totalMin, deepMin, remMin, lightMin, awakeMin };
}

/** HealthKit HKCategoryValueSleepAnalysis: 0 inBed, 1 asleepUnspecified, 2 awake, 3 core, 4 deep, 5 REM */
const HK_STAGE: Record<number, SleepStage> = { 0: 'inBed', 1: 'asleep', 2: 'awake', 3: 'light', 4: 'deep', 5: 'rem' };

export function mapHealthKitSleep(samples: readonly { startDate: Date; endDate: Date; value: number }[]): SleepSegment[] {
  return samples.map((s) => ({
    start: s.startDate.toISOString(),
    end: s.endDate.toISOString(),
    stage: HK_STAGE[s.value] ?? 'asleep',
  }));
}

/** Health Connect SleepStageType: 0 unknown, 1 awake, 2 sleeping, 3 out of bed, 4 light, 5 deep, 6 REM, 7 awake in bed */
const HC_STAGE: Record<number, SleepStage> = { 0: 'asleep', 1: 'awake', 2: 'asleep', 3: 'awake', 4: 'light', 5: 'deep', 6: 'rem', 7: 'awake' };

export function mapHealthConnectSleep(
  sessions: readonly { startTime: string; endTime: string; stages?: { startTime: string; endTime: string; stage: number }[] }[],
): SleepSegment[] {
  return sessions.flatMap((s) =>
    s.stages && s.stages.length > 0
      ? s.stages.map((st) => ({ start: st.startTime, end: st.endTime, stage: HC_STAGE[st.stage] ?? 'awake' }))
      : [{ start: s.startTime, end: s.endTime, stage: 'asleep' as const }],
  );
}

const isPolar = (bundleId: string | undefined) => !!bundleId && bundleId.toLowerCase().startsWith('fi.polar');

/**
 * Apple Health mixes sources (Polar Flow, iPhone, Apple Watch, other apps) and adding them up would
 * double-count. Use Polar Flow's samples when there are any; otherwise those of a single source.
 */
export function preferPolar<T>(items: readonly T[], bundleId: (t: T) => string | undefined): T[] {
  const polar = items.filter((t) => isPolar(bundleId(t)));
  if (polar.length > 0) return polar;
  const first = items.length > 0 ? bundleId(items[0]) : undefined;
  return items.filter((t) => bundleId(t) === first);
}
