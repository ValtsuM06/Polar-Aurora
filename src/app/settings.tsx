import { useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { parseTrainingTimes } from '../data/profileRepo';
import { PermissionState } from '../health';
import { ensureHealthPermission, getRepos } from '../state/services';
import { Button } from '../ui/components';
import { colors, ui } from '../ui/theme';
import { DeviceStatus, polarLoginUrl, registerDevice } from '../web/api';
import { enablePush, isStandalone, PushResult } from '../web/push';

const PUSH_TEXT: Record<PushResult, string> = {
  enabled: 'Ilmoitukset käytössä ✓',
  denied: 'Ilmoitukset estetty. Salli ne: Asetukset › Ilmoitukset › Polar Aurora.',
  unsupported: 'Tämä selain ei tue ilmoituksia (iPhonessa vaaditaan iOS 16.4 tai uudempi).',
  not_installed: 'Lisää sovellus ensin Koti-valikkoon: Safari › Jaa › Lisää Koti-valikkoon, ja avaa se sieltä.',
  error: 'Ilmoitusten käyttöönotto epäonnistui. Yritä uudelleen.',
};

/** Web: Polar account link and Web Push. Native uses Apple Health / Health Connect instead. */
function WebPolarCard() {
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [push, setPush] = useState<PushResult | null>(null);
  useEffect(() => {
    registerDevice().then(setStatus, () => setStatus(null));
  }, []);
  return (
    <>
      <View style={ui.card}>
        <Text style={ui.h2}>Polar-tili</Text>
        <Text style={ui.text}>{status ? (status.polarConnected ? 'Yhdistetty ✓' : 'Ei yhdistetty') : '…'}</Text>
        <Text style={ui.muted}>Sovellus lukee Polar Flow’sta kulutuksen, unen, Nightly Rechargen ja treenit.</Text>
        <Button
          secondary={!!status?.polarConnected}
          title={status?.polarConnected ? 'Yhdistä uudelleen' : 'Yhdistä Polar'}
          onPress={() => window.location.assign(polarLoginUrl())}
        />
      </View>
      <View style={ui.card}>
        <Text style={ui.h2}>Ilmoitukset</Text>
        <Text style={ui.text}>
          {push ? PUSH_TEXT[push] : status?.pushEnabled ? 'Ilmoitukset käytössä ✓' : 'Ei käytössä'}
        </Text>
        <Text style={ui.muted}>
          Ehdotukset tulevat puhelimen ilmoituksina, ja Polar-kello näyttää ne, kun Polar Flow › Laitteet › Älykkäät ilmoitukset on päällä.
        </Text>
        {!isStandalone() && <Text style={[ui.muted, { color: colors.warn }]}>{PUSH_TEXT.not_installed}</Text>}
        <Button title="Ota ilmoitukset käyttöön" onPress={async () => setPush(await enablePush())} />
      </View>
    </>
  );
}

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
      if (Platform.OS !== 'web') setPerm(await ensureHealthPermission());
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

      {Platform.OS === 'web' ? (
        <WebPolarCard />
      ) : (
      <View style={ui.card}>
        <Text style={ui.h2}>Polar-data</Text>
        <Text style={ui.text}>Terveystiedot: {perm ? PERMISSION_TEXT[perm] : '…'}</Text>
        <Text style={ui.muted}>
          Polar Flow -sovelluksessa: Asetukset › Yleisasetukset › Kumppanit › Apple Health / Health Connect. Kellon ilmoitukset: Polar Flow › Laitteet › Älykkäät ilmoitukset.
        </Text>
        <Button secondary title="Pyydä pääsy uudelleen" onPress={async () => setPerm(await ensureHealthPermission(true))} />
        <Button secondary title="Avaa puhelimen asetukset" onPress={() => Linking.openSettings()} />
      </View>
      )}
    </ScrollView>
  );
}
