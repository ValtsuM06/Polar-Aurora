export type Macros = { kcal: number; proteinG: number; carbsG: number; fatG: number };

/** A photo-based estimate: always carries a kcal range, never shown as exact. */
export type Estimate = Macros & { kcalLow: number; kcalHigh: number };

export type Confidence = 'high' | 'medium' | 'low';

export type FoodItem = { name: string; grams: number; macros: Macros; confidence: Confidence };

export type Meal = {
  id: string;
  /** ISO timestamp */
  eatenAt: string;
  /** YYYY-MM-DD in the user's local time zone */
  localDate: string;
  items: FoodItem[];
  total: Estimate;
  photoUri?: string;
};

/** Polar expenditure for one local day, or null when Polar Flow has not synced yet. */
export type DayEnergy = { localDate: string; activeKcal: number; totalKcal: number } | null;

/** Last night's sleep, attributed to the local date it ended on, or null when none was recorded. */
export type Sleep = {
  endLocalDate: string;
  start: string;
  end: string;
  totalMin: number;
  deepMin: number;
  remMin: number;
  lightMin: number;
  awakeMin: number;
  /** Polar sleep score 1–100, when known (AccessLink) */
  score?: number;
  /** Polar Nightly Recharge status 1 (very poor) … 6 (very good), when known */
  rechargeStatus?: number;
  /** ANS charge -10 … +10, when known */
  ansCharge?: number;
} | null;

export type CardioKind = 'basic' | 'tempo' | 'hard';

/** A finished workout from Polar. Detail fields are missing when the watch did not record them. */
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

/** A workout planned in the user's calendar (not yet done). */
export type PlannedWorkout = { start: string; end: string; title: string };

/** The user's own adjustments to the daily targets. Missing fields = automatic. */
export type TargetSettings = {
  /** 'auto' = from Polar/body weight, adjusted by adjustPct; 'fixed' = kcal exactly */
  kcalMode: 'auto' | 'fixed';
  kcal?: number;
  /** -30 … +30, e.g. -10 for a mild deficit */
  adjustPct?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
};

export type Profile = {
  weightKg: number;
  sport: string;
  /** "HH:MM" local times */
  usualTrainingTimes: string[];
  targets?: TargetSettings;
};

export const ZERO_MACROS: Macros = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

export function sumMacros(items: FoodItem[]): Macros {
  return items.reduce<Macros>(
    (acc, { macros: m }) => ({
      kcal: acc.kcal + m.kcal,
      proteinG: acc.proteinG + m.proteinG,
      carbsG: acc.carbsG + m.carbsG,
      fatG: acc.fatG + m.fatG,
    }),
    { ...ZERO_MACROS },
  );
}
