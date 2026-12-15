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
