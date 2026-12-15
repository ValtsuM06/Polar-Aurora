import { createProfileRepo, DEFAULT_PROFILE, parseTrainingTimes } from '../profileRepo';
import { migrate } from '../sqlDb';
import { memoryDb } from '../../test/betterSqliteDb';

describe('profileRepo', () => {
  it('returns defaults before anything is saved, then the saved profile', async () => {
    const db = memoryDb();
    await migrate(db);
    const repo = createProfileRepo(db);
    expect(await repo.getProfile()).toEqual(DEFAULT_PROFILE);
    await repo.saveProfile({ weightKg: 82, sport: 'pyöräily', usualTrainingTimes: ['17:30'] });
    expect(await repo.getProfile()).toEqual({ weightKg: 82, sport: 'pyöräily', usualTrainingTimes: ['17:30'] });
  });
});

describe('parseTrainingTimes', () => {
  it('accepts commas, dots and single-digit hours and drops junk', () => {
    expect(parseTrainingTimes('17.30, 7:00 25:00 abc')).toEqual(['07:00', '17:30']);
  });
});
