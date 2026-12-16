import { describe, expect, it } from 'vitest';
import { energyFromActivity, exerciseToWorkout, parseIsoDuration, sleepForMorning, workoutsForDay } from '../src/polarMap';

describe('polar mapping', () => {
  it('maps daily activity, null when nothing synced', () => {
    expect(energyFromActivity('2026-12-15', { calories: 2500, active_calories: 1500 })).toEqual({
      localDate: '2026-12-15',
      activeKcal: 1500,
      totalKcal: 2500,
    });
    expect(energyFromActivity('2026-12-15', null)).toBeNull();
  });

  it('picks the night that ended on the morning and merges Nightly Recharge', () => {
    const s = sleepForMorning(
      '2026-12-15',
      [
        { date: '2026-12-14', sleep_start_time: '2026-12-13T23:00:00+02:00', sleep_end_time: '2026-12-14T07:00:00+02:00', light_sleep: 1, deep_sleep: 1, rem_sleep: 1 },
        {
          date: '2026-12-15',
          sleep_start_time: '2026-12-14T23:10:00+02:00',
          sleep_end_time: '2026-12-15T06:50:00+02:00',
          light_sleep: 17400,
          deep_sleep: 4200,
          rem_sleep: 4800,
          total_interruption_duration: 1200,
          sleep_score: 78,
        },
      ],
      [{ date: '2026-12-15', nightly_recharge_status: 2, ans_charge: -4.5 }],
    );
    expect(s).toEqual({
      endLocalDate: '2026-12-15',
      start: '2026-12-14T21:10:00.000Z',
      end: '2026-12-15T04:50:00.000Z',
      totalMin: 440,
      deepMin: 70,
      remMin: 80,
      lightMin: 290,
      awakeMin: 20,
      score: 78,
      rechargeStatus: 2,
      ansCharge: -4.5,
    });
  });

  it('returns null when no night ended that morning', () => {
    expect(sleepForMorning('2026-12-15', [], [])).toBeNull();
  });

  it('parses ISO durations', () => {
    expect(parseIsoDuration('PT2H44M')).toBe((2 * 3600 + 44 * 60) * 1000);
    expect(parseIsoDuration('PT45M30.5S')).toBe((45 * 60 + 30.5) * 1000);
    expect(parseIsoDuration(undefined)).toBe(0);
  });

  it('converts local exercise start with UTC offset', () => {
    expect(exerciseToWorkout({ id: 'a', start_time: '2026-12-15T17:00:00', start_time_utc_offset: 120, duration: 'PT1H', calories: 650, sport: 'RUNNING' })).toEqual({
      start: '2026-12-15T15:00:00.000Z',
      end: '2026-12-15T16:00:00.000Z',
      kcal: 650,
      sport: 'RUNNING',
    });
  });

  it('keeps only the given day', () => {
    const w = workoutsForDay('2026-12-15', [
      { id: 'a', start_time: '2026-12-14T17:00:00', duration: 'PT1H' },
      { id: 'b', start_time: '2026-12-15T07:00:00', duration: 'PT30M' },
    ]);
    expect(w).toHaveLength(1);
  });
});

describe('exercise details', () => {
  it('maps heart rate, zones, cardio load and energy sources', async () => {
    const { exerciseToWorkout } = await import('../src/polarMap');
    const w = exerciseToWorkout({
      id: 'x', start_time: '2026-12-15T17:00:00', start_time_utc_offset: 120, duration: 'PT1H', calories: 640, sport: 'RUNNING',
      heart_rate: { average: 151.4, maximum: 182 },
      heart_rate_zones: [
        { index: 1, 'in-zone': 'PT5M' }, { index: 2, 'in-zone': 'PT20M' }, { index: 3, 'in-zone': 'PT15M' },
        { index: 4, 'in-zone': 'PT14M' }, { index: 5, 'in-zone': 'PT6M' },
      ],
      training_load_pro: { 'cardio-load': 98.6, 'cardio-load-interpretation': 'HIGH' },
      carbohydrate_percentage: 62, fat_percentage: 38,
    });
    expect(w).toMatchObject({ avgHr: 151, maxHr: 182, zoneMin: [5, 20, 15, 14, 6], kind: 'hard', cardioLoad: 99, cardioLoadLevel: 'HIGH', carbPct: 62, fatPct: 38 });
  });

  it('classifies cardio by zone time', async () => {
    const { cardioKind } = await import('../src/polarMap');
    expect(cardioKind([10, 40, 5, 0, 0])).toBe('basic');
    expect(cardioKind([5, 20, 20, 5, 0])).toBe('tempo');
    expect(cardioKind([5, 10, 10, 10, 5])).toBe('hard');
    expect(cardioKind([1, 1, 0, 0, 0])).toBeUndefined();
  });
});
