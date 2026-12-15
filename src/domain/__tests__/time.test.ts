import { localParts, localTimeToIso, previousLocalDate, toLocalDate } from '../time';

describe('time', () => {
  it('attributes late-evening UTC times to the next Helsinki day', () => {
    expect(toLocalDate('2026-12-15T22:30:00Z')).toBe('2026-12-16');
  });
  it('gives local minutes of day', () => {
    expect(localParts('2026-12-15T13:00:00Z')).toEqual({ date: '2026-12-15', minutesOfDay: 15 * 60, hhmm: '15:00' });
  });
  it('handles summer time', () => {
    expect(localParts('2026-07-01T12:00:00Z').minutesOfDay).toBe(15 * 60);
  });
});

describe('localTimeToIso', () => {
  it('converts Helsinki midnight in winter', () => {
    expect(localTimeToIso('2026-12-15', 0)).toBe('2026-12-14T22:00:00.000Z');
  });
  it('converts Helsinki 18:00 in summer', () => {
    expect(localTimeToIso('2026-07-01', 18 * 60)).toBe('2026-07-01T15:00:00.000Z');
  });
  it('gives the previous date across month ends', () => {
    expect(previousLocalDate('2026-03-01')).toBe('2026-02-28');
  });
});

describe('mealTime', () => {
  const { mealTime } = require('../time') as typeof import('../time');
  const now = '2026-12-15T19:00:00Z'; // 21:00 in Helsinki
  it('reads the typed time as Helsinki time today', () => {
    expect(mealTime(now, '12:30', false)).toEqual({ iso: '2026-12-15T10:30:00.000Z' });
    expect(mealTime(now, '12.30', false)).toEqual({ iso: '2026-12-15T10:30:00.000Z' });
    expect(mealTime(now, '1230', false)).toEqual({ iso: '2026-12-15T10:30:00.000Z' });
    expect(mealTime(now, '7', false)).toEqual({ iso: '2026-12-15T05:00:00.000Z' });
  });
  it('picks yesterday and refuses bad or future times', () => {
    expect(mealTime(now, '23:15', true)).toEqual({ iso: '2026-12-14T21:15:00.000Z' });
    expect(mealTime(now, '23:15', false)).toEqual({ error: 'future' });
    expect(mealTime(now, '25:00', false)).toEqual({ error: 'format' });
    expect(mealTime(now, 'kahvi', false)).toEqual({ error: 'format' });
  });
});
