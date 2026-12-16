import { Text, View } from 'react-native';
import { Workout } from '../domain/types';
import { CARDIO_KIND, carbsBurnedG, durationMin, loadLevelName, sportName } from '../domain/workoutText';
import { colors, fmtKcal, fmtTime, ui } from './theme';

/** Polar's usual zone colours, light to hard. */
const ZONE_COLORS = ['#9AA4B2', '#3B8FE5', '#3CCB7F', '#F5B83D', '#E5002B'];

function ZoneBar({ zoneMin }: { zoneMin: number[] }) {
  const total = zoneMin.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.border }}>
        {zoneMin.map((m, i) => (m > 0 ? <View key={i} style={{ flex: m, backgroundColor: ZONE_COLORS[i] }} /> : null))}
      </View>
      <Text style={ui.muted}>
        {zoneMin.map((m, i) => `S${i + 1} ${Math.round(m)} min`).join(' · ')}
      </Text>
    </View>
  );
}

/** Today's finished workouts from Polar: energy, kind of cardio, load and what to refuel. */
export function WorkoutCard({ workouts }: { workouts: Workout[] }) {
  if (workouts.length === 0) return null;
  return (
    <View style={ui.card}>
      <Text style={ui.h2}>Tehdyt treenit (Polar)</Text>
      {workouts.map((w) => {
        const carbs = carbsBurnedG(w);
        return (
          <View key={w.start} style={{ gap: 4, paddingVertical: 6 }}>
            <Text style={ui.text}>
              {sportName(w.sport)} · {fmtTime(w.start)} · {durationMin(w)} min · {fmtKcal(w.kcal)}
            </Text>
            {w.kind && <Text style={[ui.text, { fontWeight: '600' }]}>{CARDIO_KIND[w.kind]}</Text>}
            {(w.avgHr || w.cardioLoad !== undefined) && (
              <Text style={ui.muted}>
                {[
                  w.avgHr ? `Syke ka ${w.avgHr}${w.maxHr ? `, max ${w.maxHr}` : ''}` : null,
                  w.cardioLoad !== undefined
                    ? `Kardiokuorma ${w.cardioLoad}${w.cardioLoadLevel ? ` (${loadLevelName(w.cardioLoadLevel)})` : ''}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            )}
            {w.zoneMin && <ZoneBar zoneMin={w.zoneMin} />}
            {carbs !== undefined && (
              <Text style={ui.muted}>
                Energiasta {w.carbPct} % hiilihydraateista (noin {carbs} g) ja {w.fatPct ?? 100 - (w.carbPct ?? 0)} % rasvasta
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}
