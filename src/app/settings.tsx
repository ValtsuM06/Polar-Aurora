import { useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { parseTrainingTimes } from '../data/profileRepo';
import { PermissionState } from '../health';
import { ensureHealthPermission, getRepos } from '../state/services';
import { Button } from '../ui/components';
import { colors, fmtTime, ui } from '../ui/theme';
import { CalendarStatus, DeviceStatus, getCalendar, googleLoginUrl, polarLoginUrl, registerDevice, removeCalendar, saveCalendar } from '../web/api';
import { enablePush, isStandalone, PushResult } from '../web/push';

const PUSH_TEXT: Record<PushResult, string> = {
  enabled: 'Ilmoitukset käytössä ✓',
  denied: 'Ilmoitukset estetty. Salli ne: Asetukset › Ilmoitukset › Polar Aurora.',
  unsupported: 'Tämä selain ei tue ilmoituksia (iPhonessa vaaditaan iOS 16.4 tai uudempi).',
  not_installed: 'Lisää sovellus ensin Koti-valikkoon: Safari › Jaa › Lisää Koti-valikkoon, ja avaa se sieltä.',
  error: 'Ilmoitusten käyttöönotto epäonnistui. Yritä uudelleen.',
};

const CAL_ERRORS: Record<string, string> = {
  bad_url: 'Osoite ei ole Google-kalenterin salainen iCal-osoite. Sen pitää alkaa https://calendar.google.com/calendar/ical/ ja päättyä basic.ics.',
  calendar_unreachable: 'Kalenteria ei saatu luettua. Tarkista, että kopioit salaisen osoitteen (ei julkista).',
  server: 'Tallennus epäonnistui. Yritä uudelleen.',
  bad_calendar: 'Valitse kalenteri listasta.',
  google_reauth: 'Google-yhteys on vanhentunut. Kirjaudu Googlella uudelleen.',
  not_connected: 'Kirjaudu ensin Googlella.',
};

/**
 * Google and Polar sign-in open in Safari's in-app browser on top of the Home Screen app.
 * When the user taps Done and comes back, reload the status so the new connection shows.
 */
function onReturn(reload: () => void): () => void {
  const handler = () => document.visibilityState === 'visible' && reload();
  document.addEventListener('visibilitychange', handler);
  window.addEventListener('focus', handler);
  return () => {
    document.removeEventListener('visibilitychange', handler);
    window.removeEventListener('focus', handler);
  };
}

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString('fi-FI', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'Europe/Helsinki' });

/** Web: planned workouts from Google Calendar, by Google sign-in or a secret iCal address. */
function WebCalendarCard() {
  const [status, setStatus] = useState<CalendarStatus | null>(null);
  const [url, setUrl] = useState('');
  const [calendarId, setCalendarId] = useState('');
  const [allEvents, setAllEvents] = useState(false);
  const [keywords, setKeywords] = useState('');
  const [showIcal, setShowIcal] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = (c: CalendarStatus) => {
    setStatus(c);
    setAllEvents(c.allEvents);
    setKeywords(c.keywords.join(', '));
    setCalendarId(c.calendarId ?? '');
  };
  useEffect(() => {
    const load = () => getCalendar().then(apply, () => setStatus(null));
    load();
    return onReturn(load);
  }, []);

  const save = async (choice: { url: string } | { calendarId: string }) => {
    setBusy(true);
    setMsg('');
    const kws = keywords.split(',').map((k) => k.trim()).filter(Boolean);
    const r = await saveCalendar(choice, allEvents, kws).catch(() => ({ error: 'server' }));
    setBusy(false);
    if (!('connected' in r)) {
      setMsg(CAL_ERRORS[r.error] ?? CAL_ERRORS.server);
      return;
    }
    apply(r);
    setUrl('');
    setMsg('Tallennettu ✓');
  };

  const remove = async () => {
    await removeCalendar();
    setStatus(await getCalendar().catch(() => null));
    setMsg('');
  };

  const filter = (
    <>
      <View style={ui.row}>
        <View style={{ flex: 1 }}>
          <Button secondary={!allEvents} title="Kaikki ovat treenejä" onPress={() => setAllEvents(true)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button secondary={allEvents} title="Etsi sanoilla" onPress={() => setAllEvents(false)} />
        </View>
      </View>
      {allEvents ? (
        <Text style={ui.muted}>Kaikki valitun kalenterin tapahtumat lasketaan treeneiksi. Sopii, jos treeneillä on oma kalenteri.</Text>
      ) : (
        <>
          <Text style={ui.muted}>Treeneiksi lasketaan tapahtumat, joiden nimessä on jokin näistä sanoista:</Text>
          <TextInput style={ui.input} value={keywords} onChangeText={setKeywords} autoCapitalize="none" />
        </>
      )}
    </>
  );

  const upcoming = status?.connected && (
    <>
      <Text style={ui.muted}>Tulevat treenit, 7 päivää:</Text>
      {status.upcoming === null ? (
        <Text style={[ui.muted, { color: colors.warn }]}>{CAL_ERRORS[status.error ?? 'calendar_unreachable'] ?? CAL_ERRORS.calendar_unreachable}</Text>
      ) : status.upcoming.length === 0 ? (
        <Text style={ui.muted}>Ei treenejä seuraavan viikon aikana.</Text>
      ) : (
        status.upcoming.map((w) => (
          <Text key={w.start + w.title} style={ui.text}>
            {fmtDay(w.start)} {fmtTime(w.start)} · {w.title}
          </Text>
        ))
      )}
      <Text style={ui.muted}>Välipalamuistutus tulee noin 1,5 h ennen kalenterin treeniä.</Text>
    </>
  );

  return (
    <View style={ui.card}>
      <Text style={ui.h2}>Google-kalenteri</Text>
      {!status ? (
        <Text style={ui.muted}>…</Text>
      ) : status.source === 'google' ? (
        <>
          <Text style={ui.text}>Yhdistetty Google-tiliin ✓</Text>
          {status.error === 'google_reauth' ? (
            <Button title="Kirjaudu Googlella uudelleen" onPress={() => window.location.assign(googleLoginUrl())} />
          ) : (
            <>
              <Text style={ui.muted}>Missä kalenterissa treenisi ovat?</Text>
              {(status.calendars ?? []).map((c) => (
                <Button
                  key={c.id}
                  secondary={calendarId !== c.id && !(calendarId === 'primary' && c.primary)}
                  title={c.primary ? `${c.name} (pääkalenteri)` : c.name}
                  onPress={() => setCalendarId(c.id)}
                />
              ))}
              {filter}
              <Button title={busy ? 'Tallennetaan…' : 'Tallenna valinnat'} onPress={() => save({ calendarId })} disabled={busy} />
            </>
          )}
          {msg !== '' && <Text style={ui.muted}>{msg}</Text>}
          {upcoming}
          <Button secondary title="Poista kalenteriyhteys" onPress={remove} />
        </>
      ) : status.source === 'ical' ? (
        <>
          <Text style={ui.text}>Yhdistetty salaisella osoitteella ✓</Text>
          {upcoming}
          {status.googleAvailable && <Button secondary title="Vaihda Google-kirjautumiseen" onPress={() => window.location.assign(googleLoginUrl())} />}
          <Button secondary title="Poista kalenteriyhteys" onPress={remove} />
        </>
      ) : (
        <>
          <Text style={ui.muted}>Sovellus lukee tulevat treenit kalenteristasi ja muistuttaa välipalasta oikeaan aikaan. Sovellus vain lukee kalenteria, ei muuta sitä.</Text>
          {status.googleAvailable && <Button title="Kirjaudu Googlella" onPress={() => window.location.assign(googleLoginUrl())} />}
          {!showIcal ? (
            <Button secondary title="Käytä salaista iCal-osoitetta" onPress={() => setShowIcal(true)} />
          ) : (
            <>
              <Text style={ui.muted}>
                Hae osoite tietokoneella: Google Kalenteri › Asetukset › valitse kalenteri › Integroi kalenteri › Salainen osoite iCal-muodossa. Älä jaa osoitetta muille.
              </Text>
              <TextInput
                style={ui.input}
                placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                autoCorrect={false}
                value={url}
                onChangeText={setUrl}
              />
              {filter}
              <Button title={busy ? 'Tarkistetaan…' : 'Yhdistä kalenteri'} onPress={() => save({ url })} disabled={busy || url.trim() === ''} />
            </>
          )}
          {msg !== '' && <Text style={[ui.muted, { color: colors.warn }]}>{msg}</Text>}
        </>
      )}
    </View>
  );
}

/** Web: Polar account link and Web Push. Native uses Apple Health / Health Connect instead. */
function WebPolarCard() {
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [push, setPush] = useState<PushResult | null>(null);
  useEffect(() => {
    const load = () => registerDevice().then(setStatus, () => setStatus(null));
    load();
    return onReturn(load);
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
        <>
          <WebPolarCard />
          <WebCalendarCard />
        </>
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
