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
  heart_rate?: { average?: number; maximum?: number };
  carbohydrate_percentage?: number;
  fat_percentage?: number;
  protein_percentage?: number;
  heart_rate_zones?: { index: number; 'lower-limit'?: number; 'upper-limit'?: number; 'in-zone'?: string }[];
  training_load_pro?: { 'cardio-load'?: number; 'cardio-load-interpretation'?: string; 'muscle-load'?: number };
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
/** What kind of cardio a workout was, from the time spent in each heart-rate zone. */
export type CardioKind = 'basic' | 'tempo' | 'hard';

export type Workout = {
  start: string;
  end: string;
  kcal: number;
  sport: string;
  avgHr?: number;
  maxHr?: number;
  /** minutes in heart-rate zones 1–5 */
  zoneMin?: number[];
  kind?: CardioKind;
  cardioLoad?: number;
  /** Polar's wording, e.g. VERY_LOW … VERY_HIGH */
  cardioLoadLevel?: string;
  /** share of the energy from carbohydrate / fat, % */
  carbPct?: number;
  fatPct?: number;
};

/**
 * Basic endurance when most time is in zones 1–2, tempo when zone 3 has a big share,
 * hard (threshold / intervals) when at least a fifth is in zones 4–5.
 */
export function cardioKind(zoneMin: number[]): CardioKind | undefined {
  const total = zoneMin.reduce((a, b) => a + b, 0);
  if (total < 5) return undefined;
  const [, , z3 = 0, z4 = 0, z5 = 0] = zoneMin;
  if ((z4 + z5) / total >= 0.2) return 'hard';
  if ((z3 + z4 + z5) / total >= 0.3) return 'tempo';
  return 'basic';
}

function zonesOf(e: PolarExercise): number[] | undefined {
  if (!e.heart_rate_zones?.length) return undefined;
  const z = [0, 0, 0, 0, 0];
  for (const h of e.heart_rate_zones) {
    const i = h.index - (e.heart_rate_zones.some((x) => x.index === 0) ? 0 : 1);
    if (i >= 0 && i < 5) z[i] += Math.round(parseIsoDuration(h['in-zone']) / 6000) / 10;
  }
  return z;
}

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
  const zoneMin = zonesOf(e);
  const tlp = e.training_load_pro;
  return {
    start: new Date(startMs).toISOString(),
    end: new Date(startMs + parseIsoDuration(e.duration)).toISOString(),
    kcal: Math.round(e.calories ?? 0),
    sport: e.detailed_sport_info ?? e.sport ?? '',
    ...(e.heart_rate?.average ? { avgHr: Math.round(e.heart_rate.average) } : {}),
    ...(e.heart_rate?.maximum ? { maxHr: Math.round(e.heart_rate.maximum) } : {}),
    ...(zoneMin ? { zoneMin, kind: cardioKind(zoneMin) } : {}),
    ...(tlp?.['cardio-load'] !== undefined ? { cardioLoad: Math.round(tlp['cardio-load']) } : {}),
    ...(tlp?.['cardio-load-interpretation'] ? { cardioLoadLevel: tlp['cardio-load-interpretation'] } : {}),
    ...(e.carbohydrate_percentage !== undefined ? { carbPct: Math.round(e.carbohydrate_percentage) } : {}),
    ...(e.fat_percentage !== undefined ? { fatPct: Math.round(e.fat_percentage) } : {}),
  };
}

export function workoutsForDay(localDate: string, exercises: PolarExercise[]): Workout[] {
  return exercises
    .filter((e) => e.start_time.slice(0, 10) === localDate)
    .map(exerciseToWorkout)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
