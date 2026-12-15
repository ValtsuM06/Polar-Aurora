import { DayEnergy, PlannedWorkout, Profile, Workout } from './types';

export type Targets = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** 'polar' when kcal comes from the watch, 'profile' when estimated from body weight, 'custom' when set by the user */
  source: 'polar' | 'profile' | 'custom';
};

// Sports-nutrition defaults (see design doc).
const PROTEIN_REST_G_PER_KG = 1.6;
const PROTEIN_TRAINING_G_PER_KG = 2.0;
const CARBS_REST_G_PER_KG = 5;
const CARBS_MODERATE_G_PER_KG = 7;
const CARBS_HEAVY_G_PER_KG = 9;
const HEAVY_TRAINING_MIN = 90;
const FAT_MIN_G_PER_KG = 0.8;
const FALLBACK_KCAL_PER_KG = 33;
/** Rough resting expenditure used to project the rest of the day (≈ 1 kcal/kg/h). */
const RESTING_KCAL_PER_KG_PER_DAY = 24;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function trainingMinutes(workouts: { start: string; end: string }[]): number {
  return workouts.reduce((sum, w) => sum + Math.max(0, Date.parse(w.end) - Date.parse(w.start)) / 60_000, 0);
}

/**
 * @param dayFractionLeft share of the local day still ahead (0–1). Polar data is "burned so far",
 * so the rest of the day's resting burn is projected on top; never below the profile estimate.
 */
export function computeTargets(
  p: Profile,
  energy: DayEnergy,
  workouts: Workout[],
  dayFractionLeft = 0,
  /** calendar workouts still ahead today: fuel for them counts too */
  upcoming: PlannedWorkout[] = [],
): Targets {
  const minutes = trainingMinutes(workouts) + trainingMinutes(upcoming);
  const trained = workouts.length > 0 || upcoming.length > 0;

  const proteinG = Math.round(p.weightKg * (trained ? PROTEIN_TRAINING_G_PER_KG : PROTEIN_REST_G_PER_KG));
  const carbsPerKg = !trained
    ? CARBS_REST_G_PER_KG
    : minutes > HEAVY_TRAINING_MIN
      ? CARBS_HEAVY_G_PER_KG
      : CARBS_MODERATE_G_PER_KG;
  const carbsG = Math.round(p.weightKg * carbsPerKg);

  const fallback = p.weightKg * FALLBACK_KCAL_PER_KG;
  const projected = energy ? energy.totalKcal + p.weightKg * RESTING_KCAL_PER_KG_PER_DAY * dayFractionLeft : 0;
  const autoKcal = energy ? Math.max(projected, fallback) : fallback;

  // The user's own settings win over the automatic values.
  const s = p.targets;
  const fixed = s?.kcalMode === 'fixed' && s.kcal !== undefined;
  const adjust = 1 + clamp(s?.adjustPct ?? 0, -30, 30) / 100;
  const kcal = Math.round(fixed ? s!.kcal! : autoKcal * adjust);
  const protein = s?.proteinG ?? proteinG;
  const fatFloor = s?.fatG ?? p.weightKg * FAT_MIN_G_PER_KG;
  // With a user-set kcal, automatic carbs shrink to fit it instead of overshooting the total.
  const kcalSetByUser = fixed || (s?.adjustPct ?? 0) !== 0;
  const carbsRoom = Math.max(0, Math.round((kcal - protein * 4 - fatFloor * 9) / 4));
  const carbs = s?.carbsG ?? (kcalSetByUser ? Math.min(carbsG, carbsRoom) : carbsG);

  const fatFromRemainder = (kcal - protein * 4 - carbs * 4) / 9;
  const fatG = s?.fatG ?? Math.round(Math.max(p.weightKg * FAT_MIN_G_PER_KG, fatFromRemainder));

  const custom = fixed || (s?.adjustPct ?? 0) !== 0 || s?.proteinG !== undefined || s?.carbsG !== undefined || s?.fatG !== undefined;
  const source = custom ? 'custom' : energy ? 'polar' : 'profile';
  return { kcal, proteinG: protein, carbsG: carbs, fatG, source };
}
