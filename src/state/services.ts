import { Platform } from 'react-native';
import { analyzeFoodPhoto, AnalyzeResult } from '../ai/analyzeFood';
import { prepareImage } from '../ai/prepareImage';
import { health, PermissionState } from '../health';
import { deviceId } from '../web/api';
import { loadToday, Today } from './loadToday';
import { getRepos } from './repos';

export { getRepos };

let permission: Promise<PermissionState> | null = null;
/** Asks once per app start; HealthKit/Health Connect show their own dialog only the first time. */
export function ensureHealthPermission(force = false): Promise<PermissionState> {
  if (force || !permission) permission = health.requestPermissions();
  return permission;
}

/** In the background no permission dialog can be shown, so reads just try and degrade to "no data". */
export async function loadTodayNow(opts: { background?: boolean } = {}): Promise<Today> {
  const [{ meals, profile }, perm] = await Promise.all([
    getRepos(),
    opts.background ? Promise.resolve<PermissionState>('granted') : ensureHealthPermission(),
  ]);
  return loadToday(new Date().toISOString(), {
    health,
    permission: perm,
    mealsForDay: meals.mealsForDay,
    getProfile: profile.getProfile,
  });
}

export function analyze(uri: string): Promise<AnalyzeResult> {
  const web = Platform.OS === 'web';
  return analyzeFoodPhoto(uri, {
    // Web: same-origin Worker, identified by device id. Native: Worker URL + shared app token.
    url: web ? '/api/analyze' : `${(process.env.EXPO_PUBLIC_ANALYZE_ENDPOINT ?? '').replace(/\/$/, '')}/analyze`,
    headers: web ? { 'x-device-id': deviceId() } : { 'x-app-token': process.env.EXPO_PUBLIC_APP_TOKEN ?? '' },
    prepareImage,
    // Wrapped: browsers throw "Illegal invocation" when fetch is called as a method of another object.
    fetch: (input, init) => fetch(input, init),
  });
}
