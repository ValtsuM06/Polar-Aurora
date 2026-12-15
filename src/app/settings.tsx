import { useEffect, useState } from 'react';
import { Linking, ScrollView, Text, TextInput, View } from 'react-native';
import { parseTrainingTimes } from '../data/profileRepo';
import { PermissionState } from '../health';
import { ensureHealthPermission, getRepos } from '../state/services';
import { Button } from '../ui/components';
import { colors, ui } from '../ui/theme';

const PERMISSION_TEXT: Record<PermissionState, string> = {
  granted: 'Yhdistetty',
  denied: 'Ei sallittu',
  unavailable: 'Ei käytettävissä tällä laitteella',
};

export default function SettingsScreen() {
  const [weight, setWeight] = useState('');
  const [sport, setSport] = useState('');
  const [times, setTimes] = useState('');
  const [saved, setSaved] = useState(false);
  const [perm, setPerm] = useState<PermissionState | null>(null);

  useEffect(() => {
    (async () => {
      const { profile } = await getRepos();
      const p = await profile.getProfile();
      setWeight(String(p.weightKg));
      setSport(p.sport);
      setTimes(p.usualTrainingTimes.join(', '));
      setPerm(await ensureHealthPermission());
    })();
  }, []);

  const weightKg = Number(weight.replace(',', '.'));
  const valid = weightKg >= 30 && weightKg <= 250;

  const save = async () => {
    const { profile } = await getRepos();
    const usualTrainingTimes = parseTrainingTimes(times);
    await profile.saveProfile({ weightKg, sport: sport.trim(), usualTrainingTimes });
    setTimes(usualTrainingTimes.join(', '));
    setSaved(true);
  };

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <View style={ui.card}>
        <Text style={ui.text}>Paino (kg)</Text>
        <TextInput style={ui.input} keyboardType="decimal-pad" value={weight} onChangeText={(v) => (setWeight(v), setSaved(false))} />
        {!valid && weight !== '' && <Text style={[ui.muted, { color: colors.warn }]}>Anna paino väliltä 30–250 kg.</Text>}
        <Text style={ui.text}>Päälaji</Text>
        <TextInput style={ui.input} placeholder="esim. juoksu" placeholderTextColor={colors.muted} value={sport} onChangeText={(v) => (setSport(v), setSaved(false))} />
        <Text style={ui.text}>Tavalliset treeniajat</Text>
        <TextInput style={ui.input} placeholder="esim. 7:00, 17:30" placeholderTextColor={colors.muted} value={times} onChangeText={(v) => (setTimes(v), setSaved(false))} />
        <Text style={ui.muted}>Näiden perusteella sovellus muistuttaa välipalasta ennen treeniä.</Text>
        <Button title={saved ? 'Tallennettu ✓' : 'Tallenna'} onPress={save} disabled={!valid} />
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>Polar-data</Text>
        <Text style={ui.text}>Terveystiedot: {perm ? PERMISSION_TEXT[perm] : '…'}</Text>
        <Text style={ui.muted}>
          Polar Flow -sovelluksessa: Asetukset › Yleisasetukset › Kumppanit › Apple Health / Health Connect. Kellon ilmoitukset: Polar Flow › Laitteet › Älykkäät ilmoitukset.
        </Text>
        <Button secondary title="Pyydä pääsy uudelleen" onPress={async () => setPerm(await ensureHealthPermission(true))} />
        <Button secondary title="Avaa puhelimen asetukset" onPress={() => Linking.openSettings()} />
      </View>
    </ScrollView>
  );
}
