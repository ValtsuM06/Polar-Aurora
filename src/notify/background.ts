import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { loadTodayNow } from '../state/services';
import { syncNotifications } from './sync';

const TASK = 'polar-aurora-refresh';

// Must run at module load (imported from the root layout) so the OS can wake the task.
TaskManager.defineTask(TASK, async () => {
  try {
    const today = await loadTodayNow({ background: true });
    // If health data could not be read (phone locked, no background access), keep the existing
    // schedule instead of rebuilding it from empty data.
    if (today.status !== 'ok') return BackgroundTask.BackgroundTaskResult.Success;
    await syncNotifications(today.suggestions);
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (e) {
    console.warn('background refresh failed', e);
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Re-checks Polar data roughly every 15 min (the OS decides the exact timing) so recovery advice arrives after a workout. */
export async function registerBackgroundRefresh(): Promise<void> {
  if (!(await TaskManager.isTaskRegisteredAsync(TASK))) {
    await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 15 });
  }
}
