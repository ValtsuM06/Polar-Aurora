import { CardioKind, Workout } from './types';

const SPORTS: Record<string, string> = {
  RUNNING: 'Juoksu',
  ROAD_RUNNING: 'Maantiejuoksu',
  TRAIL_RUNNING: 'Polkujuoksu',
  TREADMILL_RUNNING: 'Juoksumatto',
  WALKING: 'Kävely',
  CYCLING: 'Pyöräily',
  ROAD_BIKING: 'Maantiepyöräily',
  MOUNTAIN_BIKING: 'Maastopyöräily',
  INDOOR_CYCLING: 'Sisäpyöräily',
  STRENGTH_TRAINING: 'Voimaharjoittelu',
  CIRCUIT_TRAINING: 'Kiertoharjoittelu',
  CORE: 'Keskivartalo',
  MOBILITY_DYNAMIC: 'Liikkuvuus',
  MOBILITY_STATIC: 'Venyttely',
  SWIMMING: 'Uinti',
  POOL_SWIMMING: 'Allasuinti',
  CROSS_COUNTRY_SKIING: 'Hiihto',
  CLASSIC_XC_SKIING: 'Perinteinen hiihto',
  SKATING_XC_SKIING: 'Vapaa hiihto',
  ROLLER_SKIING: 'Rullahiihto',
  FLOORBALL: 'Salibandy',
  FOOTBALL: 'Jalkapallo',
  SOCCER: 'Jalkapallo',
  ICE_HOCKEY: 'Jääkiekko',
  BASKETBALL: 'Koripallo',
  VOLLEYBALL: 'Lentopallo',
  TENNIS: 'Tennis',
  PADEL: 'Padel',
  BADMINTON: 'Sulkapallo',
  YOGA: 'Jooga',
  ROWING: 'Soutu',
  INDOOR_ROWING: 'Sisäsoutu',
  HIKING: 'Vaellus',
  OTHER_INDOOR: 'Sisäliikunta',
  OTHER_OUTDOOR: 'Ulkoliikunta',
};

/** Polar sport id (e.g. "STRENGTH_TRAINING") in Finnish; unknown ids are made readable. */
export function sportName(id: string): string {
  if (!id) return 'Treeni';
  const name = SPORTS[id.toUpperCase()];
  if (name) return name;
  const t = id.replace(/_/g, ' ').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export const CARDIO_KIND: Record<CardioKind, string> = {
  basic: 'Peruskestävyys',
  tempo: 'Vauhtikestävyys',
  hard: 'Kova: kynnys tai intervalli',
};

const LOAD_LEVEL: Record<string, string> = {
  VERY_LOW: 'hyvin kevyt',
  LOW: 'kevyt',
  MEDIUM: 'kohtalainen',
  HIGH: 'kova',
  VERY_HIGH: 'hyvin kova',
};
export const loadLevelName = (level: string) => LOAD_LEVEL[level.toUpperCase()] ?? level.toLowerCase();

/** Grams of carbohydrate the workout burned (Polar's energy-source split), for refuelling. */
export function carbsBurnedG(w: Workout): number | undefined {
  return w.carbPct === undefined ? undefined : Math.round((w.kcal * w.carbPct) / 100 / 4);
}

export const durationMin = (w: Workout) => Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60_000);
