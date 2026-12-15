import { Targets } from './targets';
import { addMinutes, localParts, minutesBetween, parseHHMM } from './time';
import { Meal, PlannedWorkout, Profile, Sleep, Workout } from './types';

export type SuggestionKind = 'pre_workout' | 'recovery' | 'snack' | 'sleep_adjust' | 'remaining';

export type Suggestion = {
  /** Stable id so the same advice is notified only once (e.g. one recovery per workout) */
  key: string;
  /** ISO time the suggestion applies from */
  at: string;
  kind: SuggestionKind;
  /** title + body stay within 100 characters so they fit a watch notification */
  title: string;
  body: string;
};

export type SuggestInput = {
  now: string;
  profile: Profile;
  targets: Targets;
  meals: Meal[];
  workouts: Workout[];
  sleep: Sleep;
  /** today's calendar workouts; when present they replace the usual training times */
  planned?: PlannedWorkout[];
};

// Rule thresholds (see design doc).
const RECOVERY_WINDOW_MIN = 60;
const RECOVERY_PROTEIN_G_PER_KG = 0.3;
const RECOVERY_CARBS_G_PER_KG = 1;
const PRE_WORKOUT_MIN_AHEAD = 60;
const PRE_WORKOUT_MAX_AHEAD = 180;
const PRE_WORKOUT_LEAD_MIN = 90;
const PRE_WORKOUT_RECENT_MEAL_MIN = 120;
const SNACK_GAP_MIN = 240;
const DAY_START_MIN = 8 * 60;
const DAY_END_MIN = 21 * 60;
const NO_MEAL_YET_MIN = 10 * 60;
const SHORT_SLEEP_MIN = 420;
const LOW_DEEP_SLEEP_MIN = 60;
/** Nightly Recharge 1–3 = very poor, poor, compromised */
const POOR_RECHARGE_STATUS = 3;
const EVENING_MIN = 18 * 60;
const PROTEIN_SHORTFALL_RATIO = 0.8;

function lastMealAt(meals: Meal[], before: string): string | null {
  const times = meals.map((m) => m.eatenAt).filter((t) => Date.parse(t) <= Date.parse(before));
  if (times.length === 0) return null;
  return times.reduce((a, b) => (Date.parse(a) > Date.parse(b) ? a : b));
}

export function suggest(input: SuggestInput): Suggestion[] {
  const { now, profile, targets, meals, workouts, sleep, planned = [] } = input;
  const local = localParts(now);
  const todayMeals = meals.filter((m) => m.localDate === local.date);
  const lastMeal = lastMealAt(meals, now);
  const minutesSinceMeal = lastMeal ? minutesBetween(lastMeal, now) : Infinity;
  const out: Suggestion[] = [];
  const nowIso = new Date(now).toISOString();

  // Recovery meal after a workout.
  const recent = workouts.find((w) => {
    const since = minutesBetween(w.end, now);
    return since >= 0 && since <= RECOVERY_WINDOW_MIN;
  });
  if (recent && !(lastMeal && Date.parse(lastMeal) >= Date.parse(recent.end))) {
    const p = Math.round(profile.weightKg * RECOVERY_PROTEIN_G_PER_KG);
    const c = Math.round(profile.weightKg * RECOVERY_CARBS_G_PER_KG);
    out.push({
      key: `recovery:${recent.end}`,
      at: nowIso,
      kind: 'recovery',
      title: 'Palautumisateria nyt',
      body: `Proteiinia ~${p} g ja hiilareita ~${c} g tunnin sisällä treenistä.`,
    });
  }

  // Pre-workout snack before today's calendar workouts, or the usual training times without a calendar plan.
  const plannedToday = planned.filter((w) => localParts(w.start).date === local.date).map((w) => localParts(w.start).hhmm);
  const trainingTimes = plannedToday.length > 0 ? [...new Set(plannedToday)] : profile.usualTrainingTimes;
  for (const hhmm of trainingTimes) {
    const ahead = parseHHMM(hhmm) - local.minutesOfDay;
    if (ahead < PRE_WORKOUT_MIN_AHEAD || ahead > PRE_WORKOUT_MAX_AHEAD) continue;
    if (minutesSinceMeal <= PRE_WORKOUT_RECENT_MEAL_MIN) continue;
    out.push({
      key: `pre_workout:${local.date}:${hhmm}`,
      at: addMinutes(nowIso, Math.max(0, ahead - PRE_WORKOUT_LEAD_MIN)),
      kind: 'pre_workout',
      title: `Välipala ennen klo ${hhmm} treeniä`,
      body: 'Kevyt, hiilaripitoinen: banaani, leipä tai jogurtti ja mysli.',
    });
  }

  // Snack after a long gap during the day.
  const daytime = local.minutesOfDay >= DAY_START_MIN && local.minutesOfDay < DAY_END_MIN;
  const noMealYet = todayMeals.length === 0 && local.minutesOfDay >= NO_MEAL_YET_MIN;
  const longGap = lastMeal !== null && minutesSinceMeal > SNACK_GAP_MIN;
  if (daytime && (longGap || noMealYet)) {
    out.push({
      key: `snack:${local.date}:${lastMeal ?? 'none'}`,
      at: nowIso,
      kind: 'snack',
      title: noMealYet ? 'Et ole vielä syönyt tänään' : 'Aika välipalalle',
      body: 'Proteiinia ja hiilareita, esim. rahka ja hedelmä.',
    });
  }

  // Adjust the day after a short or shallow night.
  if (
    sleep &&
    sleep.endLocalDate === local.date &&
    (sleep.totalMin < SHORT_SLEEP_MIN ||
      sleep.deepMin < LOW_DEEP_SLEEP_MIN ||
      (sleep.rechargeStatus !== undefined && sleep.rechargeStatus <= POOR_RECHARGE_STATUS))
  ) {
    const h = Math.floor(sleep.totalMin / 60);
    const m = Math.round(sleep.totalMin % 60);
    out.push({
      key: `sleep_adjust:${local.date}`,
      // Sleep often syncs well after waking; surface it when we learn about it.
      at: Date.parse(sleep.end) > Date.parse(nowIso) ? sleep.end : nowIso,
      kind: 'sleep_adjust',
      title: `Uni ${h} h ${m} min, syvää ${sleep.deepMin} min`,
      body:
        sleep.rechargeStatus !== undefined && sleep.rechargeStatus <= POOR_RECHARGE_STATUS
          ? 'Heikko palautuminen: kevennä treeniä, syö proteiinia 3–4 h välein.'
          : 'Tasainen energia: proteiinia 3–4 h välein, kofeiini ennen klo 14.',
    });
  }

  // Evening protein shortfall.
  const proteinEaten = todayMeals.reduce((s, m) => s + m.total.proteinG, 0);
  if (local.minutesOfDay >= EVENING_MIN && proteinEaten < targets.proteinG * PROTEIN_SHORTFALL_RATIO) {
    out.push({
      key: `remaining:${local.date}`,
      at: nowIso,
      kind: 'remaining',
      title: 'Proteiinia puuttuu',
      body: `Vielä ${Math.round(targets.proteinG - proteinEaten)} g tavoitteesta. Esim. rahka tai kananmunat.`,
    });
  }

  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
