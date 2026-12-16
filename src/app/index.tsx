import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Platform, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Today } from '../state/loadToday';
import { loadTodayNow } from '../state/services';
import { Bar, Button } from '../ui/components';
import { MonthCalendar } from '../ui/MonthCalendar';
import { WorkoutCard } from '../ui/WorkoutCard';
import { colors, fmtKcal, fmtMin, fmtTime, ui } from '../ui/theme';
import { syncNotifications } from '../notify/sync';

const RECHARGE: Record<number, string> = {
  1: 'erittäin heikko',
  2: 'heikko',
  3: 'vaarantunut',
  4: 'OK',
  5: 'hyvä',
  6: 'erittäin hyvä',
};

export default function TodayScreen() {
  const [today, setToday] = useState<Today | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const t = await loadTodayNow();
      setToday(t);
      await syncNotifications(t.suggestions);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  if (!today) {
    return (
      <View style={[ui.screen, { justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const { targets, eaten, energy, sleep, suggestions, status, planned, workouts } = today;
  const balance = Math.round(eaten.kcal - targets.kcal);

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.text} />}>
      {status === 'no_permission' && Platform.OS === 'web' && (
        <View style={[ui.card, { borderColor: colors.warn }]}>
          <Text style={ui.text}>Polar-tiliä ei ole yhdistetty</Text>
          <Text style={ui.muted}>Yhdistä Polar asetuksista, niin sovellus näkee kulutuksen, unen ja treenit.</Text>
          <Button secondary title="Avaa asetukset" onPress={() => router.push('/settings')} />
        </View>
      )}
      {status === 'no_permission' && Platform.OS !== 'web' && (
        <View style={[ui.card, { borderColor: colors.warn }]}>
          <Text style={ui.text}>Ei pääsyä terveystietoihin</Text>
          <Text style={ui.muted}>
            {Platform.OS === 'ios'
              ? 'Salli Polar Aurora lukemaan aktiivinen energia, lepoenergia, uni ja treenit: Asetukset › Terveys › Datan käyttö ja laitteet.'
              : 'Salli Polar Aurora lukemaan kalorit, uni ja treenit Health Connectissa.'}
          </Text>
          <Button secondary title="Avaa asetukset" onPress={() => Linking.openSettings()} />
        </View>
      )}
      {status === 'no_polar_data' && (
        <View style={[ui.card, { borderColor: colors.warn }]}>
          <Text style={ui.text}>Ei vielä Polar-dataa tältä päivältä – synkronoi kello Polar Flow’hun</Text>
          <Text style={ui.muted}>Tavoitteet on arvioitu painosi perusteella, kunnes Flow synkronoi kulutuksen.</Text>
        </View>
      )}

      <View style={ui.card}>
        <Text style={ui.muted}>
          Syöty / {targets.source === 'custom' ? 'oma tavoite' : energy ? 'päivän kulutusennuste (Polar)' : 'tavoite'}
        </Text>
        <Text style={ui.big}>
          {fmtKcal(eaten.kcal)} / {fmtKcal(targets.kcal)}
        </Text>
        <Text style={[ui.muted, { color: balance < 0 ? colors.muted : colors.ok }]}>
          {balance < 0 ? `Vielä ${fmtKcal(-balance)}` : `Yli ${fmtKcal(balance)}`}
          {energy ? ` · kulutettu tähän mennessä ${fmtKcal(energy.totalKcal)}` : ''}
        </Text>
        <Bar label="Proteiini" value={eaten.proteinG} target={targets.proteinG} unit="g" />
        <Bar label="Hiilihydraatit" value={eaten.carbsG} target={targets.carbsG} unit="g" />
        <Bar label="Rasva" value={eaten.fatG} target={targets.fatG} unit="g" />
      </View>

      <WorkoutCard workouts={workouts} />

      {planned.length > 0 && (
        <View style={ui.card}>
          <Text style={ui.h2}>Tämän päivän treenit (kalenteri)</Text>
          {planned.map((w) => (
            <Text key={w.start + w.title} style={ui.text}>
              {fmtTime(w.start)}–{fmtTime(w.end)} · {w.title}
            </Text>
          ))}
        </View>
      )}

      <View style={ui.card}>
        <Text style={ui.h2}>Uni</Text>
        {sleep ? (
          <>
            <Text style={ui.text}>
              {fmtMin(sleep.totalMin)} · syvä {fmtMin(sleep.deepMin)} · REM {fmtMin(sleep.remMin)}
            </Text>
            <Text style={ui.muted}>
              {fmtTime(sleep.start)}–{fmtTime(sleep.end)}, hereillä {Math.round(sleep.awakeMin)} min
            </Text>
            {(sleep.score !== undefined || sleep.rechargeStatus !== undefined) && (
              <Text style={ui.muted}>
                {[
                  sleep.score !== undefined ? `Unipisteet ${sleep.score}` : null,
                  sleep.rechargeStatus !== undefined ? `Nightly Recharge: ${RECHARGE[sleep.rechargeStatus] ?? '–'}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            )}
          </>
        ) : (
          <Text style={ui.muted}>Unitietoa ei löytynyt viime yöltä.</Text>
        )}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>Ehdotukset</Text>
        {suggestions.length === 0 ? (
          <Text style={ui.muted}>Kaikki kunnossa juuri nyt.</Text>
        ) : (
          suggestions.map((s) => (
            <View key={`${s.kind}-${s.at}`} style={{ gap: 2, paddingVertical: 4 }}>
              <Text style={ui.text}>
                {fmtTime(s.at)} · {s.title}
              </Text>
              <Text style={ui.muted}>{s.body}</Text>
            </View>
          ))
        )}
      </View>

      <Button title="📷 Kuvaa ruoka" onPress={() => router.push('/capture')} />
      {Platform.OS === 'web' && <MonthCalendar onChange={refresh} onNotConnected={() => router.push('/settings')} />}

      <View style={ui.row}>
        <View style={{ flex: 1 }}>
          <Link href="/history" asChild>
            <Button secondary title="Historia" onPress={() => {}} />
          </Link>
        </View>
        <View style={{ flex: 1 }}>
          <Link href="/settings" asChild>
            <Button secondary title="Asetukset" onPress={() => {}} />
          </Link>
        </View>
      </View>
    </ScrollView>
  );
}
