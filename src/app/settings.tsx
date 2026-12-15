import { useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { parseTrainingTimes } from '../data/profileRepo';
import { PermissionState } from '../health';
import { TargetSettings } from '../domain/types';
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
  bad_calendar: 'Valitse 1–10 kalenteria listasta.',
  google_reauth: 'Google-yhteys on vanhentunut. Kirjaudu Googlella uudelleen.',
  not_connected: 'Kirjaudu ensin Googlella.',
};

// Goes through the worker's redirect page so an iPhone opens the web version, not the Calendar app.
const openCalendarWeb = () => Linking.openURL(`${window.location.origin}/go/google-calendar`);
const openCalendarSettings = () => Linking.openURL(`${window.location.origin}/go/google-calendar?to=settings`);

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
  const [calendarIds, setCalendarIds] = useState<string[]>([]);
  const [allEvents, setAllEvents] = useState(false);
  const [keywords, setKeywords] = useState('');
  const [showIcal, setShowIcal] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = (c: CalendarStatus) => {
    setStatus(c);
    setAllEvents(c.allEvents);
    setKeywords(c.keywords.join(', '));
    const primary = c.calendars?.find((x) => x.primary)?.id;
    setCalendarIds((c.calendarIds ?? (c.calendarId ? [c.calendarId] : [])).map((id) => (id === 'primary' && primary ? primary : id)));
  };
  useEffect(() => {
    const load = () => getCalendar().then(apply, () => setStatus(null));
    load();
    return onReturn(load);
  }, []);

  const save = async (choice: { url: string } | { calendarIds: string[] }) => {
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
      <Button secondary title="Avaa Google-kalenteri verkossa ↗" onPress={openCalendarWeb} />
      {!status ? (
        <Text style={ui.muted}>…</Text>
      ) : status.source === 'google' ? (
        <>
          <Text style={ui.text}>Yhdistetty Google-tiliin ✓</Text>
          {status.error === 'google_reauth' ? (
            <Button title="Kirjaudu Googlella uudelleen" onPress={() => window.location.assign(googleLoginUrl())} />
          ) : (
            <>
              <Text style={ui.muted}>Mistä kalentereista treenit haetaan? Voit valita useita, myös sinulle jaettuja.</Text>
              {(status.calendars ?? []).map((c) => {
                const on = calendarIds.includes(c.id);
                return (
                  <Button
                    key={c.id}
                    secondary={!on}
                    title={`${on ? '✓ ' : ''}${c.primary ? `${c.name} (pääkalenteri)` : c.name}`}
                    onPress={() => setCalendarIds((ids) => (on ? ids.filter((i) => i !== c.id) : [...ids, c.id]))}
                  />
                );
              })}
              {filter}
              <Button
                title={busy ? 'Tallennetaan…' : 'Tallenna valinnat'}
                onPress={() => (calendarIds.length ? save({ calendarIds }) : setMsg('Valitse vähintään yksi kalenteri.'))}
                disabled={busy}
              />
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
                Avaa Google-kalenterin asetukset alla olevasta painikkeesta (puhelimessa Safarin aA › Pyydä työpöytäsivusto). Valitse vasemmalta kalenteri › Integroi kalenteri ja kopioi Salainen osoite iCal-muodossa. Älä jaa osoitetta muille.
              </Text>
              <Button secondary title="Avaa Google-kalenterin asetukset ↗" onPress={openCalendarSettings} />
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

const ADJUSTMENTS = [-20, -10, 0, 10, 20];

/** Parses an optional whole number in [min, max]; '' = automatic (undefined), anything else invalid = null. */
function optionalNumber(text: string, min: number, max: number): number | undefined | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return undefined;
  const n = Math.round(Number(t));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

/** The user's own daily targets: adjust or fix kcal, and optionally fix macros in grams. */
function TargetsCard() {
  const [mode, setMode] = useState<TargetSettings['kcalMode']>('auto');
  const [adjust, setAdjust] = useState(0);
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    (async () => {
      const t = (await (await getRepos()).profile.getProfile()).targets;
      if (!t) return;
      setMode(t.kcalMode);
      setAdjust(t.adjustPct ?? 0);
      setKcal(t.kcal !== undefined ? String(t.kcal) : '');
      setProtein(t.proteinG !== undefined ? String(t.proteinG) : '');
      setCarbs(t.carbsG !== undefined ? String(t.carbsG) : '');
      setFat(t.fatG !== undefined ? String(t.fatG) : '');
    })();
  }, []);

  const kcalN = optionalNumber(kcal, 1000, 8000);
  const proteinN = optionalNumber(protein, 0, 500);
  const carbsN = optionalNumber(carbs, 0, 1500);
  const fatN = optionalNumber(fat, 0, 400);
  const kcalOk = mode === 'auto' || typeof kcalN === 'number';
  const valid = kcalOk && proteinN !== null && carbsN !== null && fatN !== null;
  const edit = (set: (v: string) => void) => (v: string) => (set(v), setSaved(false));

  const save = async () => {
    const { profile } = await getRepos();
    const current = await profile.getProfile();
    const targets: TargetSettings = { kcalMode: mode };
    if (mode === 'fixed') targets.kcal = kcalN as number;
    else if (adjust !== 0) targets.adjustPct = adjust;
    if (typeof proteinN === 'number') targets.proteinG = proteinN;
    if (typeof carbsN === 'number') targets.carbsG = carbsN;
    if (typeof fatN === 'number') targets.fatG = fatN;
    await profile.saveProfile({ ...current, targets });
    setSaved(true);
  };

  const reset = async () => {
    const { profile } = await getRepos();
    const { targets: _t, ...rest } = await profile.getProfile();
    await profile.saveProfile(rest);
    setMode('auto');
    setAdjust(0);
    setKcal('');
    setProtein('');
    setCarbs('');
    setFat('');
    setSaved(true);
  };

  const field = (label: string, value: string, set: (v: string) => void, bad: boolean) => (
    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
      <Text style={ui.muted}>{label}</Text>
      <TextInput
        style={[ui.input, { minWidth: 0 }, bad && { borderColor: colors.warn }]}
        keyboardType="number-pad"
        placeholder="auto"
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={edit(set)}
      />
    </View>
  );

  return (
    <View style={ui.card}>
      <Text style={ui.h2}>Päivän tavoitteet</Text>
      <View style={ui.row}>
        <View style={{ flex: 1 }}>
          <Button secondary={mode !== 'auto'} title="Automaattinen" onPress={() => (setMode('auto'), setSaved(false))} />
        </View>
        <View style={{ flex: 1 }}>
          <Button secondary={mode !== 'fixed'} title="Oma kcal" onPress={() => (setMode('fixed'), setSaved(false))} />
        </View>
      </View>
      {mode === 'auto' ? (
        <>
          <Text style={ui.muted}>Polarin kulutuksesta laskettu tavoite. Voit säätää sitä, esimerkiksi −10 % kevyeen painonpudotukseen.</Text>
          <View style={ui.row}>
            {ADJUSTMENTS.map((a) => (
              <View key={a} style={{ flex: 1 }}>
                <Button secondary={adjust !== a} title={a === 0 ? '±0' : `${a > 0 ? '+' : '−'}${Math.abs(a)} %`} onPress={() => (setAdjust(a), setSaved(false))} />
              </View>
            ))}
          </View>
        </>
      ) : (
        <>
          <Text style={ui.muted}>Kiinteä päivätavoite kilokaloreina (1000–8000). Se ei muutu kulutuksen mukaan.</Text>
          <TextInput
            style={[ui.input, kcal !== '' && !kcalOk && { borderColor: colors.warn }]}
            keyboardType="number-pad"
            placeholder="esim. 2600"
            placeholderTextColor={colors.muted}
            value={kcal}
            onChangeText={edit(setKcal)}
          />
        </>
      )}
      <Text style={ui.muted}>Makrot grammoina. Jätä tyhjäksi, niin ne lasketaan automaattisesti treenin ja painon mukaan.</Text>
      <View style={ui.row}>
        {field('Proteiini g', protein, setProtein, proteinN === null)}
        {field('Hiilarit g', carbs, setCarbs, carbsN === null)}
        {field('Rasva g', fat, setFat, fatN === null)}
      </View>
      {!valid && <Text style={[ui.muted, { color: colors.warn }]}>Tarkista punaisella merkityt kentät.</Text>}
      <Button title={saved ? 'Tallennettu ✓' : 'Tallenna tavoitteet'} onPress={save} disabled={!valid} />
      <Button secondary title="Palauta automaattiset" onPress={reset} />
    </View>
  );
}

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
    // Keep the target settings saved from their own card.
    const current = await profile.getProfile();
    await profile.saveProfile({ ...current, weightKg, sport: sport.trim(), usualTrainingTimes });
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

      <TargetsCard />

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
