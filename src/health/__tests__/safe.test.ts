import { safe, HealthSource } from '../HealthSource';
import { fakeHealthSource } from '../fake';

describe('health source when access is denied', () => {
  it('returns no data instead of throwing', async () => {
    const failing: HealthSource = {
      requestPermissions: async () => { throw new Error('SecurityException'); },
      getDayEnergy: async () => { throw new Error('SecurityException'); },
      getLastNightSleep: async () => { throw new Error('SecurityException'); },
      getWorkouts: async () => { throw new Error('SecurityException'); },
    };
    const s = safe(failing);
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(s.requestPermissions()).resolves.toBe('unavailable');
    await expect(s.getDayEnergy('2026-12-15')).resolves.toBeNull();
    await expect(s.getLastNightSleep('2026-12-15')).resolves.toBeNull();
    await expect(s.getWorkouts('2026-12-15')).resolves.toEqual([]);
  });

  it('fake source reports nothing once denied', async () => {
    const s = fakeHealthSource({ permission: 'denied', energy: { localDate: 'x', activeKcal: 1, totalKcal: 2 } });
    await expect(s.getDayEnergy('x')).resolves.toBeNull();
  });
});
