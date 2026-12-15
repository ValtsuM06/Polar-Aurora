import { safe } from './HealthSource';
import { createHealthSource } from './source';

export type { HealthSource, PermissionState } from './HealthSource';
export const health = safe(createHealthSource());
