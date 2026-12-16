import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { manualItem, rescaleItem } from '../ai/analyzeFood';
import { localParts, mealTime } from '../domain/time';
import { FoodItem, sumMacros } from '../domain/types';
import { analyze, getRepos } from '../state/services';
import { Button } from '../ui/components';
import { colors, fmtKcal, ui } from '../ui/theme';

type Phase = 'camera' | 'analyzing' | 'review' | 'error';

const ERRORS = {
  not_food: 'En tunnistanut kuvasta ruokaa. Voit lisätä ruoan käsin.',
  offline: 'Ei verkkoyhteyttä. Yritä uudelleen tai lisää ruoka käsin.',
  server: 'Arviointi epäonnistui. Yritä uudelleen tai lisää ruoka käsin.',
  camera: 'Kameran käyttö ei ole sallittu. Salli se puhelimen asetuksista.',
} as const;

export default function CaptureScreen() {
  const [phase, setPhase] = useState<Phase>('camera');
  const [photo, setPhoto] = useState<string | undefined>();
  const [items, setItems] = useState<FoodItem[]>([]);
  const [range, setRange] = useState<{ low: number; high: number } | null>(null);
  const [error, setError] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [eatenTime, setEatenTime] = useState(() => localParts(new Date().toISOString()).hhmm);
  const [yesterday, setYesterday] = useState(false);
  const [timeError, setTimeError] = useState('');
  const [manual, setManual] = useState({ name: '', grams: '', kcal: '', proteinG: '', carbsG: '', fatG: '' });

  const web = Platform.OS === 'web';

  const takePhoto = async () => {
    // Web: the browser's file picker handles camera access itself.
    const perm = web ? { granted: true } : await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError(ERRORS.camera);
      setPhase('error');
      return;
    }
    let res: ImagePicker.ImagePickerResult;
    try {
      // Web: the library picker lets iOS offer both "Take Photo" and "Photo Library".
      res = await (web ? ImagePicker.launchImageLibraryAsync : ImagePicker.launchCameraAsync)({ mediaTypes: ['images'], quality: 0.8 });
    } catch {
      setError(ERRORS.camera);
      setPhase('error');
      return;
    }
    if (res.canceled) {
      if (!web) router.back();
      return;
    }
    const uri = res.assets[0].uri;
    setPhoto(uri);
    setPhase('analyzing');
    const r = await analyze(uri).catch(() => ({ ok: false as const, reason: 'server' as const }));
    if (r.ok) {
      setItems(r.items);
      const k = Math.max(1, r.total.kcal);
      setRange({ low: r.total.kcalLow / k, high: r.total.kcalHigh / k });
      setPhase('review');
    } else {
      setError(ERRORS[r.reason]);
      setPhase('error');
    }
  };

  useEffect(() => {
    // Safari opens the camera only from a tap, so on the web the user presses a button instead.
    if (web) return;
    // Opening the camera on mount is the point of this screen; state updates happen after it returns.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    takePhoto();
  }, []);

  const setGrams = (i: number, text: string) => {
    const g = Number(text.replace(',', '.'));
    if (g > 0 && g !== items[i].grams) setItems(items.map((x, j) => (j === i ? rescaleItem(x, g) : x)));
  };

  const total = sumMacros(items);
  // Keep the model's relative uncertainty around the edited total; manual-only meals get ±15 %.
  const low = Math.round(total.kcal * (range?.low ?? 0.85));
  const high = Math.round(total.kcal * (range?.high ?? 1.15));

  const addManual = () => {
    const n = (s: string) => Number(s.replace(',', '.')) || 0;
    if (!manual.name || !manual.kcal || !(n(manual.grams) > 0)) return;
    const per100g = { kcal: n(manual.kcal), proteinG: n(manual.proteinG), carbsG: n(manual.carbsG), fatG: n(manual.fatG) };
    setItems([...items, manualItem(manual.name, Math.round(n(manual.grams)), per100g)]);
    setManual({ name: '', grams: '', kcal: '', proteinG: '', carbsG: '', fatG: '' });
    setPhase('review');
  };

  const setNow = () => {
    setEatenTime(localParts(new Date().toISOString()).hhmm);
    setYesterday(false);
    setTimeError('');
  };

  const save = async () => {
    if (saving) return;
    const when = mealTime(new Date().toISOString(), eatenTime, yesterday);
    if ('error' in when) {
      setTimeError(when.error === 'future' ? 'Kellonaika on tulevaisuudessa. Jos söit eilen, valitse se yltä.' : 'Kirjoita aika muodossa 12:30.');
      return;
    }
    setTimeError('');
    setSaving(true);
    try {
      const { meals } = await getRepos();
      await meals.addMeal({
        eatenAt: when.iso,
        items,
        total: { ...total, kcalLow: Math.min(low, total.kcal), kcalHigh: Math.max(high, total.kcal) },
        photoUri: photo,
      });
      router.back();
    } catch {
      setSaving(false);
      setError('Tallennus epäonnistui. Yritä uudelleen.');
      setPhase('error');
    }
  };

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      {photo && <Image source={{ uri: photo }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 14 }} />}

      {phase === 'camera' && web && (
        <View style={ui.card}>
          <Text style={ui.text}>Ota kuva annoksesta tai valitse kuva kuvista.</Text>
          <Button title="📷 Ota kuva" onPress={takePhoto} />
          <Button secondary title="Lisää käsin" onPress={() => setPhase('review')} />
        </View>
      )}

      {phase === 'analyzing' && (
        <View style={[ui.card, { alignItems: 'center' }]}>
          <ActivityIndicator color={colors.accent} />
          <Text style={ui.muted}>Arvioidaan ravintoarvoja…</Text>
        </View>
      )}

      {phase === 'error' && (
        <View style={[ui.card, { borderColor: colors.warn }]}>
          <Text style={ui.text}>{error}</Text>
          <Button secondary title="Ota uusi kuva" onPress={takePhoto} />
        </View>
      )}

      {items.length > 0 && (
        <View style={ui.card}>
          <Text style={ui.muted}>Arvio – korjaa grammat tarvittaessa</Text>
          <Text style={ui.big}>≈ {fmtKcal(total.kcal)}</Text>
          <Text style={ui.muted}>
            ({low}–{high} kcal) · P {Math.round(total.proteinG)} g · H {Math.round(total.carbsG)} g · R {Math.round(total.fatG)} g
          </Text>
          {items.map((it, i) => (
            <View key={`${it.name}-${i}`} style={[ui.row, { paddingVertical: 6 }]}>
              <View style={{ flex: 1 }}>
                <Text style={ui.text}>
                  {it.name} {it.confidence === 'low' ? '⚠︎' : ''}
                </Text>
                <Text style={ui.muted}>
                  {it.macros.kcal} kcal{it.confidence === 'low' ? ' · epävarma arvio' : ''}
                </Text>
              </View>
              {it.grams > 0 && (
                <TextInput
                  style={[ui.input, { width: 80, textAlign: 'right' }]}
                  keyboardType="number-pad"
                  defaultValue={String(it.grams)}
                  onEndEditing={(e) => setGrams(i, e.nativeEvent.text)}
                  // react-native-web has no onEndEditing; its blur event carries the text.
                  onBlur={web ? (e) => setGrams(i, (e.nativeEvent as unknown as { text?: string }).text ?? '') : undefined}
                />
              )}
              {it.grams > 0 && <Text style={ui.muted}>g</Text>}
              <Button secondary title="✕" onPress={() => setItems(items.filter((_, j) => j !== i))} />
            </View>
          ))}
        </View>
      )}

      {(phase === 'review' || phase === 'error') && (
        <View style={ui.card}>
          <Text style={ui.h2}>Lisää käsin</Text>
          <View style={ui.row}>
            <TextInput
              style={[ui.input, { flex: 3, minWidth: 0 }]}
              placeholder="Ruoka"
              placeholderTextColor={colors.muted}
              value={manual.name}
              onChangeText={(name) => setManual({ ...manual, name })}
            />
            <TextInput
              style={[ui.input, { flex: 1, minWidth: 0 }]}
              placeholder="g"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              value={manual.grams}
              onChangeText={(grams) => setManual({ ...manual, grams })}
              accessibilityLabel="Grammat"
            />
          </View>
          <Text style={ui.muted}>Ravintosisältö per 100 g, kuten pakkauksessa:</Text>
          <View style={ui.row}>
            {(['kcal', 'proteinG', 'carbsG', 'fatG'] as const).map((k) => (
              <TextInput
                key={k}
                style={[ui.input, { flex: 1, minWidth: 0 }]}
                placeholder={{ kcal: 'kcal', proteinG: 'P g', carbsG: 'H g', fatG: 'R g' }[k]}
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                value={manual[k]}
                onChangeText={(v) => setManual({ ...manual, [k]: v })}
              />
            ))}
          </View>
          <Button secondary title="Lisää" onPress={addManual} disabled={!manual.name || !manual.kcal || !manual.grams} />
        </View>
      )}

      {items.length > 0 && (
        <View style={ui.card}>
          <Text style={ui.h2}>Milloin söit?</Text>
          <View style={ui.row}>
            <View style={{ flex: 1 }}>
              <Button secondary={yesterday} title="Tänään" onPress={() => setYesterday(false)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button secondary={!yesterday} title="Eilen" onPress={() => setYesterday(true)} />
            </View>
          </View>
          <View style={ui.row}>
            <Text style={ui.text}>klo</Text>
            <TextInput
              style={[ui.input, { flex: 1, minWidth: 0 }]}
              value={eatenTime}
              onChangeText={(v) => {
                setEatenTime(v);
                setTimeError('');
              }}
              placeholder="12:30"
              placeholderTextColor={colors.muted}
              keyboardType="numbers-and-punctuation"
              accessibilityLabel="Syöntiaika"
            />
            <Button secondary title="Nyt" onPress={setNow} />
          </View>
          {timeError !== '' && <Text style={[ui.muted, { color: colors.warn }]}>{timeError}</Text>}
        </View>
      )}

      {items.length > 0 && <Button title={saving ? 'Tallennetaan…' : 'Tallenna ateria'} onPress={save} disabled={saving} />}
    </ScrollView>
  );
}
