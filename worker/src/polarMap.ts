/** Pure mapping from Polar AccessLink v3 responses to the app's shapes (see docs: polar.com/accesslink-api). */

export type PolarActivity = { calories?: number; active_calories?: number };
export type PolarNight = {
  date: string;
  sleep_start_time: string; // ISO with offset
  sleep_end_time: string;
  light_sleep: number; // seconds
  deep_sleep: number;
  rem_sleep: number;
  total_interruption_duration?: number;
  sleep_score?: number;
  sleep_charge?: number;
};
export type PolarRecharge = {
  date: string;
  nightly_recharge_status?: number; // 1 very poor … 6 very good
  ans_charge?: number; // -10 … +10
  ans_charge_status?: number;
};
export type PolarExercise = {
  id: string;
  start_time: string; // local, no offset
  start_time_utc_offset?: number; // minutes
  duration?: string; // ISO 8601 e.g. PT1H2M3S
  calories?: number;
  sport?: string;
  detailed_sport_info?: string;
};

export type DayEnergy = { localDate: string; activeKcal: number; totalKcal: number } | null;
export type Sleep = {
  endLocalDate: string;
  start: string;
  end: string;
  totalMin: number;
  deepMin: number;
  remMin: number;
  lightMin: number;
  awakeMin: number;
  score?: number;
  rechargeStatus?: number;
  ansCharge?: number;
} | null;
export type Workout = { start: string; end: string; kcal: number; sport: string };

export function energyFromActivity(localDate: string, a: PolarActivity | null): DayEnergy {
  if (!a || !a.calories) return null;
  return { localDate, activeKcal: Math.round(a.active_calories ?? 0), totalKcal: Math.round(a.calories) };
}

/** "2020-01-01T09:19:37+03:00" -> "2020-01-01" (the wall-clock date in the watch's time zone) */
const wallDate = (isoWithOffset: string) => isoWithOffset.slice(0, 10);

export function sleepForMorning(localDate: string, nights: PolarNight[], recharges: PolarRecharge[]): Sleep {
  const n = nights.find((x) => wallDate(x.sleep_end_time) === localDate);
  if (!n) return null;
  const r = recharges.find((x) => x.date === n.date) ?? recharges.find((x) => x.date === localDate);
  const min = (s: number | undefined) => Math.round((s ?? 0) / 60);
  return {
    endLocalDate: localDate,
    start: new Date(n.sleep_start_time).toISOString(),
    end: new Date(n.sleep_end_time).toISOString(),
    totalMin: min(n.light_sleep + n.deep_sleep + n.rem_sleep),
    deepMin: min(n.deep_sleep),
    remMin: min(n.rem_sleep),
    lightMin: min(n.light_sleep),
    awakeMin: min(n.total_interruption_duration),
    ...(n.sleep_score !== undefined ? { score: n.sleep_score } : {}),
    ...(r?.nightly_recharge_status !== undefined ? { rechargeStatus: r.nightly_recharge_status } : {}),
    ...(r?.ans_charge !== undefined ? { ansCharge: r.ans_charge } : {}),
  };
}

export function parseIsoDuration(d: string | undefined): number {
  const m = /^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(d ?? '');
  if (!m) return 0;
  return (Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) * 1000;
}

export function exerciseToWorkout(e: PolarExercise): Workout {
  const offsetMin = e.start_time_utc_offset ?? 0;
  const startMs = Date.parse(`${e.start_time.slice(0, 19)}Z`) - offsetMin * 60_000;
  return {
    start: new Date(startMs).toISOString(),
    end: new Date(startMs + parseIsoDuration(e.duration)).toISOString(),
    kcal: Math.round(e.calories ?? 0),
    sport: e.detailed_sport_info ?? e.sport ?? '',
  };
}

export function workoutsForDay(localDate: string, exercises: PolarExercise[]): Workout[] {
  return exercises
    .filter((e) => e.start_time.slice(0, 10) === localDate)
    .map(exerciseToWorkout)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
