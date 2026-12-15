import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Platform, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Today } from '../state/loadToday';
import { loadTodayNow } from '../state/services';
import { Bar, Button } from '../ui/components';
import { colors, fmtKcal, fmtMin, fmtTime, ui } from '../ui/theme';
import { syncNotifications } from '../notify/sync';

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

  const { targets, eaten, energy, sleep, suggestions, status } = today;
  const balance = Math.round(eaten.kcal - targets.kcal);

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.text} />}>
      {status === 'no_permission' && (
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
          <Text style={ui.text}>Ei vielä Polar-dataa tältä päivältä – avaa Polar Flow</Text>
          <Text style={ui.muted}>Tavoitteet on arvioitu painosi perusteella, kunnes Flow synkronoi kulutuksen.</Text>
        </View>
      )}

      <View style={ui.card}>
        <Text style={ui.muted}>Syöty / {energy ? 'päivän kulutusennuste (Polar)' : 'tavoite'}</Text>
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
