import { registerDevice } from '../web/api';
import { registerServiceWorker } from '../web/push';
import { getRepos } from '../state/repos';

/** Web has no background tasks: the Worker's cron and Polar webhook cover that. Register this phone instead. */
export async function registerBackgroundRefresh(): Promise<void> {
  const { profile } = await getRepos();
  await Promise.all([registerDevice(await profile.getProfile()), registerServiceWorker()]);
}
