import { createLocalMealRepo, createLocalProfileRepo } from '../data/localRepos';
import type { Repos } from './repos';
import { registerDevice } from '../web/api';

let repos: Promise<Repos> | null = null;
export function getRepos(): Promise<Repos> {
  repos ??= Promise.resolve().then(() => {
    const profile = createLocalProfileRepo(localStorage);
    return {
      meals: createLocalMealRepo(localStorage, () => crypto.randomUUID()),
      profile: {
        getProfile: profile.getProfile,
        // The Worker needs the weight for recovery notifications it sends on its own.
        async saveProfile(p) {
          await profile.saveProfile(p);
          await registerDevice(p).catch((e) => console.warn('profile sync failed', e));
        },
      },
    };
  });
  return repos;
}
