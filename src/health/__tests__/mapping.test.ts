import { mapHealthConnectSleep, mapHealthKitSleep, preferPolar, sleepFromSegments, sleepWindow } from '../mapping';

// Night 23:10–06:50 Helsinki (UTC+2) = 21:10Z–04:50Z
describe('HealthKit sleep', () => {
  const d = (iso: string) => new Date(iso);
  const samples = [
    { startDate: d('2026-12-14T21:00:00Z'), endDate: d('2026-12-15T05:00:00Z'), value: 0 }, // in bed
    { startDate: d('2026-12-14T21:10:00Z'), endDate: d('2026-12-14T22:40:00Z'), value: 3 }, // core 90
    { startDate: d('2026-12-14T22:40:00Z'), endDate: d('2026-12-14T23:50:00Z'), value: 4 }, // deep 70
    { startDate: d('2026-12-14T23:50:00Z'), endDate: d('2026-12-15T00:10:00Z'), value: 2 }, // awake 20
    { startDate: d('2026-12-15T00:10:00Z'), endDate: d('2026-12-15T03:30:00Z'), value: 3 }, // core 200
    { startDate: d('2026-12-15T03:30:00Z'), endDate: d('2026-12-15T04:50:00Z'), value: 5 }, // rem 80
  ];

  it('sums stages and attributes the night to the morning date', () => {
    expect(sleepFromSegments(mapHealthKitSleep(samples))).toEqual({
      endLocalDate: '2026-12-15',
      start: '2026-12-14T21:10:00.000Z',
      end: '2026-12-15T04:50:00.000Z',
      totalMin: 440,
      deepMin: 70,
      remMin: 80,
      lightMin: 290,
      awakeMin: 20,
    });
  });

  it('returns null when only in-bed time exists', () => {
    expect(sleepFromSegments(mapHealthKitSleep([samples[0]]))).toBeNull();
  });
});

describe('Health Connect sleep', () => {
  it('maps stages from a Polar session', () => {
    const s = sleepFromSegments(
      mapHealthConnectSleep([
        {
          startTime: '2026-12-14T21:10:00Z',
          endTime: '2026-12-15T04:50:00Z',
          stages: [
            { startTime: '2026-12-14T21:10:00Z', endTime: '2026-12-14T22:40:00Z', stage: 4 },
            { startTime: '2026-12-14T22:40:00Z', endTime: '2026-12-14T23:50:00Z', stage: 5 },
            { startTime: '2026-12-14T23:50:00Z', endTime: '2026-12-15T00:10:00Z', stage: 1 },
            { startTime: '2026-12-15T00:10:00Z', endTime: '2026-12-15T03:30:00Z', stage: 4 },
            { startTime: '2026-12-15T03:30:00Z', endTime: '2026-12-15T04:50:00Z', stage: 6 },
          ],
        },
      ]),
    );
    expect(s).toMatchObject({ endLocalDate: '2026-12-15', totalMin: 440, deepMin: 70, remMin: 80, awakeMin: 20 });
  });

  it('does not count awake-in-bed (7) or unknown future codes as sleep', () => {
    const s = sleepFromSegments(
      mapHealthConnectSleep([
        {
          startTime: '2026-12-14T21:00:00Z',
          endTime: '2026-12-15T05:00:00Z',
          stages: [
            { startTime: '2026-12-14T21:00:00Z', endTime: '2026-12-14T21:40:00Z', stage: 7 },
            { startTime: '2026-12-14T21:40:00Z', endTime: '2026-12-15T04:40:00Z', stage: 4 },
            { startTime: '2026-12-15T04:40:00Z', endTime: '2026-12-15T05:00:00Z', stage: 42 },
          ],
        },
      ]),
    );
    expect(s).toMatchObject({ totalMin: 420, awakeMin: 60 });
  });

  it('treats an unstaged session as light sleep', () => {
    const s = sleepFromSegments(mapHealthConnectSleep([{ startTime: '2026-12-14T22:00:00Z', endTime: '2026-12-15T05:00:00Z' }]));
    expect(s).toMatchObject({ totalMin: 420, lightMin: 420, deepMin: 0 });
  });

  it('returns null with no sessions', () => {
    expect(sleepFromSegments(mapHealthConnectSleep([]))).toBeNull();
  });
});

describe('sleepWindow', () => {
  it('spans previous evening 18:00 to 14:00 local', () => {
    expect(sleepWindow('2026-12-15')).toEqual({ start: '2026-12-14T16:00:00.000Z', end: '2026-12-15T12:00:00.000Z' });
  });
});

describe('preferPolar', () => {
  const s = (id: string, src: string) => ({ id, src });
  it('keeps only Polar Flow samples when present', () => {
    const out = preferPolar([s('a', 'com.apple.health.123'), s('b', 'fi.polar.polarflow'), s('c', 'fi.polar.polarflow')], (x) => x.src);
    expect(out.map((x) => x.id)).toEqual(['b', 'c']);
  });
  it('falls back to one source so nights are not double-counted', () => {
    const out = preferPolar([s('a', 'com.apple.health'), s('b', 'com.sleep.app'), s('c', 'com.apple.health')], (x) => x.src);
    expect(out.map((x) => x.id)).toEqual(['a', 'c']);
  });
});
