import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Image, Platform, ScrollView, Text, View } from 'react-native';
import { previousLocalDate, toLocalDate } from '../domain/time';
import { Meal, sumMacros } from '../domain/types';
import { getRepos } from '../state/services';
import { Button } from '../ui/components';
import { fmtKcal, fmtTime, ui } from '../ui/theme';

function nextLocalDate(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day + 1)).toISOString().slice(0, 10);
}

export default function HistoryScreen() {
  const today = toLocalDate(new Date().toISOString());
  const [date, setDate] = useState(today);
  const [meals, setMeals] = useState<Meal[]>([]);

  const load = useCallback(async () => {
    const { meals: repo } = await getRepos();
    setMeals(await repo.mealsForDay(date));
  }, [date]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const remove = (m: Meal) => {
    const del = async () => {
      const { meals: repo } = await getRepos();
      await repo.deleteMeal(m.id);
      load();
    };
    // react-native-web has no Alert dialog.
    if (Platform.OS === 'web') {
      if (window.confirm(`Poistetaanko ateria? ${fmtKcal(m.total.kcal)}`)) del();
      return;
    }
    Alert.alert('Poistetaanko ateria?', fmtKcal(m.total.kcal), [
      { text: 'Peru', style: 'cancel' },
      {
        text: 'Poista',
        style: 'destructive',
        onPress: del,
      },
    ]);
  };

  const total = sumMacros(meals.map((m) => ({ name: '', grams: 0, macros: m.total, confidence: 'high' as const })));

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <View style={ui.row}>
        <Button secondary title="‹ Edellinen" onPress={() => setDate(previousLocalDate(date))} />
        <Text style={ui.h2}>{date === today ? 'Tänään' : new Date(`${date}T12:00:00Z`).toLocaleDateString('fi-FI')}</Text>
        <Button secondary title="Seuraava ›" onPress={() => setDate(nextLocalDate(date))} disabled={date >= today} />
      </View>
      <View style={ui.card}>
        <Text style={ui.big}>≈ {fmtKcal(total.kcal)}</Text>
        <Text style={ui.muted}>
          P {Math.round(total.proteinG)} g · H {Math.round(total.carbsG)} g · R {Math.round(total.fatG)} g
        </Text>
      </View>
      {meals.length === 0 && <Text style={ui.muted}>Ei kirjattuja aterioita.</Text>}
      {meals.map((m) => (
        <View key={m.id} style={[ui.card, { flexDirection: 'row', gap: 12 }]}>
          {m.photoUri && <Image source={{ uri: m.photoUri }} style={{ width: 64, height: 64, borderRadius: 10 }} />}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={ui.text}>
              {fmtTime(m.eatenAt)} · ≈ {fmtKcal(m.total.kcal)}
            </Text>
            <Text style={ui.muted} numberOfLines={2}>
              {m.items.map((i) => i.name).join(', ')}
            </Text>
            <Text style={ui.muted}>
              {m.total.kcalLow}–{m.total.kcalHigh} kcal · P {Math.round(m.total.proteinG)} g
            </Text>
          </View>
          <Button secondary title="🗑" onPress={() => remove(m)} />
        </View>
      ))}
    </ScrollView>
  );
}
