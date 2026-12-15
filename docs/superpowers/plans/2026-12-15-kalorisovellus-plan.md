# Polar Calorie App (phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone app (iPhone + Android) that logs food from a photo with AI calorie/macro estimates, compares intake with Polar Vantage M3 expenditure read from Apple Health / Health Connect, and gives timed eating suggestions for athletic performance adjusted by last night's sleep.

**Architecture:** Expo (React Native, TypeScript) app. Pure TypeScript domain core (targets + suggestion rules) with unit tests; thin adapters for health data (HealthKit / Health Connect behind one interface), local SQLite food log, and a small Cloudflare Worker that proxies the food photo to Claude vision so no API key ships in the app. Suggestions are delivered as local notifications, which the Polar watch mirrors.

**Tech Stack:** Expo SDK (latest), TypeScript strict, expo-router, expo-sqlite, expo-camera / expo-image-picker, expo-notifications, `@kingstinct/react-native-healthkit`, `react-native-health-connect` (+ `expo-health-connect` config plugin), Jest + `jest-expo`, Cloudflare Workers (wrangler, vitest), Anthropic Messages API (`claude-sonnet-5-5`).

**Spec:** `docs/superpowers/specs/2026-12-15-kalorisovellus-design.md`.

## Global Constraints

- Runs on both iOS and Android from one codebase; no platform-only features in phase 1.
- Nothing is written to the watch or Polar Flow; Polar data is read only from Apple Health / Health Connect.
- No Anthropic API key in the app bundle; only the Worker holds it (`ANTHROPIC_API_KEY` secret).
- Food data is stored only on the phone (SQLite); no user accounts.
- All UI copy in Finnish.
- Calorie estimates from photos are always shown as estimates with a range (e.g. "≈ 650 kcal (550–750)"), never as exact.
- Photo → saved meal in under 15 s on a normal connection.
- Sports-nutrition defaults: protein 1.6–2.2 g/kg/day; recovery meal within 30–60 min after a workout; carbs scale with training load.

## Review Focus

1. Polar Flow hasn't synced yet today (no energy data): Today screen shows "Ei vielä Polar-dataa – avaa Polar Flow" instead of 0 kcal expenditure, and suggestions fall back to profile-based targets. → test in Task 2.
2. No sleep record for last night (watch not worn): sleep adjustment is skipped and the UI says "Unitietoa ei löytynyt", not "0 h". → test in Task 3.
3. Photo has no food or the model is unsure: user sees "En tunnistanut ruokaa" and can enter manually; low-confidence items are flagged. → tests in Task 5.
4. Health permission denied: app still works for food logging and explains how to grant access. → test in Task 6.
5. Sleep crossing midnight / day boundaries in local time (Europe/Helsinki): sleep is attributed to the morning it ends; meals to the local date. → test in Task 4 and Task 6.

---

### Task 1: Project scaffold and domain types

**Files:**
- Create: Expo app (`npx create-expo-app@latest . --template blank-typescript`), `src/app/_layout.tsx`, `src/domain/types.ts`, `jest.config.js`, `tsconfig.json` (strict), `README.md`
- Test: `src/domain/__tests__/types.test.ts`

**Interfaces:**
- Produces (in `src/domain/types.ts`):
  - `type Macros = { kcal: number; proteinG: number; carbsG: number; fatG: number }`
  - `type Estimate = Macros & { kcalLow: number; kcalHigh: number }`
  - `type FoodItem = { name: string; grams: number; macros: Macros; confidence: 'high'|'medium'|'low' }`
  - `type Meal = { id: string; eatenAt: string /* ISO */; localDate: string /* YYYY-MM-DD */; items: FoodItem[]; total: Estimate; photoUri?: string }`
  - `type DayEnergy = { localDate: string; activeKcal: number; totalKcal: number } | null`
  - `type Sleep = { endLocalDate: string; start: string; end: string; totalMin: number; deepMin: number; remMin: number; lightMin: number; awakeMin: number } | null`
  - `type Workout = { start: string; end: string; kcal: number; sport: string }`
  - `type Profile = { weightKg: number; sport: string; usualTrainingTimes: string[] /* "HH:MM" */ }`
  - `function sumMacros(items: FoodItem[]): Macros`

- [ ] **Step 1:** Scaffold the Expo app, enable TS strict, add `jest-expo`; `npm test` runs.
- [ ] **Step 2: Failing test** `sumMacros sums kcal and macros` — two items {kcal 300, p 20, c 30, f 10} + {kcal 200, p 10, c 25, f 5} → {kcal 500, proteinG 30, carbsG 55, fatG 15}; empty array → all zeros.
- [ ] **Step 3:** Run `npx jest src/domain` → FAIL. Implement types + `sumMacros`. Run → PASS.
- [ ] **Step 4:** Commit `chore: scaffold Expo app and domain types`.

### Task 2: Daily targets

**Files:** Create `src/domain/targets.ts`; Test `src/domain/__tests__/targets.test.ts`

**Interfaces:**
- Consumes: `Profile`, `DayEnergy`, `Workout`, `Sleep` (Task 1)
- Produces: `type Targets = { kcal: number; proteinG: number; carbsG: number; fatG: number; source: 'polar'|'profile' }`; `function computeTargets(p: Profile, energy: DayEnergy, workouts: Workout[]): Targets`

Rules: protein = 2.0 g/kg if any workout today else 1.6 g/kg. Carbs = 5 g/kg (rest), 7 g/kg (workouts ≤ 90 min total), 9 g/kg (> 90 min). kcal = energy.totalKcal when energy present (`source:'polar'`), else 33 kcal/kg (`source:'profile'`). Fat = remainder of kcal (min 0.8 g/kg).

- [ ] **Step 1: Failing tests:** 70 kg, energy null, no workouts → kcal 2310, protein 112, carbs 350, source 'profile'. 70 kg, totalKcal 3000, one 60-min workout → kcal 3000, protein 140, carbs 490, source 'polar'. 120-min workouts → carbs 630. Fat never below 56 g for 70 kg.
- [ ] **Step 2:** Run → FAIL; implement; run → PASS.
- [ ] **Step 3:** Commit `feat: daily targets from profile and Polar energy`.

### Task 3: Suggestion engine

**Files:** Create `src/domain/suggestions.ts`; Test `src/domain/__tests__/suggestions.test.ts`

**Interfaces:**
- Consumes: `Targets` (Task 2), `Meal`, `Workout`, `Sleep`, `Profile`
- Produces: `type Suggestion = { at: string /* ISO */; kind: 'pre_workout'|'recovery'|'snack'|'sleep_adjust'|'remaining'; title: string; body: string }`; `function suggest(input: { now: string; profile: Profile; targets: Targets; meals: Meal[]; workouts: Workout[]; sleep: Sleep }): Suggestion[]` (sorted by `at`)

Rules (Finnish copy decided by implementer, keep short enough for a watch notification ≤ 100 chars):
- Workout ended within last 60 min and no meal since → `recovery` now: protein ≈ 0.3 g/kg + carbs ≈ 1 g/kg.
- Usual training time 60–180 min ahead and no meal in last 2 h → `pre_workout` 90 min before: carb-rich light snack.
- No meal for > 4 h during 08–21 local → `snack`.
- Sleep present and (totalMin < 420 or deepMin < 60) → one `sleep_adjust` in the morning: steady energy, protein every 3–4 h, avoid big sugar spikes, caffeine before 14.
- Sleep null → no `sleep_adjust`.
- After 18:00, if protein eaten < 80 % of target → `remaining` naming grams left.

- [ ] **Step 1: Failing tests** (one per rule, plus `sleep null → no sleep_adjust`, plus `6h40 sleep with 65 min deep → sleep_adjust present`, plus `7h30 with 90 min deep → none`).
- [ ] **Step 2:** Run → FAIL; implement; run → PASS.
- [ ] **Step 3:** Commit `feat: rule-based eating suggestions`.

### Task 4: Local food log

**Files:** Create `src/data/db.ts`, `src/data/mealRepo.ts`; Test `src/data/__tests__/mealRepo.test.ts` (use an in-memory SQLite mock or `better-sqlite3` adapter in tests)

**Interfaces:**
- Consumes: `Meal` (Task 1)
- Produces: `function addMeal(m: Omit<Meal,'id'|'localDate'>): Promise<Meal>`; `function mealsForDay(localDate: string): Promise<Meal[]>`; `function deleteMeal(id: string): Promise<void>`; `function toLocalDate(iso: string, tz = 'Europe/Helsinki'): string`

- [ ] **Step 1: Failing tests:** add then read back by day; meal at `2026-12-15T22:30:00Z` → localDate `2026-12-16` (Helsinki UTC+2); delete removes it.
- [ ] **Step 2:** Run → FAIL; implement (items stored as JSON column); run → PASS.
- [ ] **Step 3:** Commit `feat: local SQLite meal log`.

### Task 5: Food photo analysis (Worker + client)

**Files:**
- Create: `worker/src/index.ts`, `worker/wrangler.toml`, `worker/test/index.test.ts`; `src/ai/analyzeFood.ts`; Test `src/ai/__tests__/analyzeFood.test.ts`

**Interfaces:**
- Worker: `POST /analyze` body `{ imageBase64: string, mediaType: 'image/jpeg' }`, header `X-App-Token` (shared secret `APP_TOKEN`). Calls Anthropic Messages API with `claude-sonnet-5-5`, image + instructions to return JSON only via a tool/structured output: `{ items: FoodItem[], kcalLow, kcalHigh, notFood: boolean }`. Returns 401 without token, 413 if image > 5 MB, 502 on upstream error.
- Client produces: `function analyzeFoodPhoto(uri: string): Promise<{ ok: true; items: FoodItem[]; total: Estimate } | { ok: false; reason: 'not_food'|'offline'|'server' }>` (resizes to max 1024 px with `expo-image-manipulator` before upload).

- [ ] **Step 1: Worker failing tests** (vitest, mocked fetch): missing token → 401; mocked model JSON → 200 with same items; `notFood:true` passes through; upstream 500 → 502.
- [ ] **Step 2:** Run `cd worker && npx vitest run` → FAIL; implement; → PASS.
- [ ] **Step 3: Client failing tests** (mock fetch): success → `total.kcal` equals `sumMacros(items).kcal` and range from server; `notFood` → `{ok:false, reason:'not_food'}`; fetch throws → `'offline'`; 502 → `'server'`.
- [ ] **Step 4:** Run → FAIL; implement; → PASS.
- [ ] **Step 5:** Commit `feat: food photo analysis via Claude proxy`.

### Task 6: Health data adapter

**Files:** Create `src/health/HealthSource.ts`, `src/health/healthkit.ts` (iOS), `src/health/healthConnect.ts` (Android), `src/health/fake.ts`, `src/health/index.ts`; config plugins in `app.json`; Test `src/health/__tests__/mapping.test.ts`

**Interfaces:**
- Produces: `interface HealthSource { requestPermissions(): Promise<'granted'|'denied'>; getDayEnergy(localDate: string): Promise<DayEnergy>; getLastNightSleep(localDate: string): Promise<Sleep>; getWorkouts(localDate: string): Promise<Workout[]> }`; `function getHealthSource(): HealthSource` (Platform switch); pure mappers `mapHealthKitSleep(samples)`, `mapHealthConnectSleep(session)` → `Sleep`.
- Reads: active + basal/total energy, sleep stages, workouts. Total = active + resting when platform gives them separately.

- [ ] **Step 1: Failing mapper tests:** sample sets for each platform covering a sleep 23:10–06:50 local → `endLocalDate` = morning date, stage minutes summed correctly; empty samples → `null`; denied permissions → `getDayEnergy` resolves `null` (via fake) without throwing.
- [ ] **Step 2:** Run → FAIL; implement mappers + adapters; → PASS.
- [ ] **Step 3:** Manual check on an Android dev build with Polar Flow → Health Connect enabled: values match Polar Flow app for today ±1 %.
- [ ] **Step 4:** Commit `feat: read Polar data from Apple Health and Health Connect`.

### Task 7: Screens

**Files:** Create `src/app/index.tsx` (Tänään), `src/app/capture.tsx` (Kuvaa ruoka → arvio → korjaa → tallenna), `src/app/history.tsx`, `src/app/settings.tsx` (paino, laji, treeniajat), `src/state/useToday.ts`; Test `src/state/__tests__/useToday.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces: `function useToday(now: string): { targets: Targets; eaten: Macros; energy: DayEnergy; sleep: Sleep; suggestions: Suggestion[]; status: 'ok'|'no_polar_data'|'no_permission' }`

- [ ] **Step 1: Failing tests** for `useToday` with fake HealthSource: energy null → `status 'no_polar_data'`, targets.source 'profile'; denied → `'no_permission'`.
- [ ] **Step 2:** Implement hook + screens (Today layout as in the spec sketch; capture screen lets the user edit item grams, which rescales macros). Run tests → PASS.
- [ ] **Step 3:** Manual: photo → saved meal < 15 s; Today shows "≈" range.
- [ ] **Step 4:** Commit `feat: Today, capture, history and settings screens`.

### Task 8: Notifications to the watch

**Files:** Create `src/notify/scheduler.ts`; Test `src/notify/__tests__/scheduler.test.ts`

**Interfaces:**
- Consumes: `Suggestion[]` (Task 3)
- Produces: `function planNotifications(s: Suggestion[], now: string, alreadySent: string[]): Suggestion[]` (pure: future only, max 6/day, no duplicates by `kind+at`); `function scheduleAll(s: Suggestion[]): Promise<void>` (expo-notifications); background refresh with `expo-background-task` re-runs suggestions when health data changes.

- [ ] **Step 1: Failing tests:** past suggestions dropped; 8 inputs → 6; duplicate dropped.
- [ ] **Step 2:** Implement; run → PASS.
- [ ] **Step 3:** Manual: notification appears on the Vantage M3 (phone notifications enabled in Polar Flow).
- [ ] **Step 4:** Commit `feat: suggestion notifications`.

## Phase 2 (separate plan later)

Polar AccessLink (OAuth + Worker webhooks) for Nightly Recharge, Cardio Load; feed ANS charge into `sleep_adjust`.
