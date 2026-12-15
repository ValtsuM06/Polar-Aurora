import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, Text, View } from 'react-native';
import { Button } from '../ui/components';
import { colors, fmtTime, ui } from '../ui/theme';
import { CalendarEvent, getCalendarEvents, setCalendarChoice } from '../web/api';

type Show = 'all' | 'workouts' | 'hidden';

const ERRORS: Record<string, string> = {
  google_reauth: 'Google-yhteys on vanhentunut. Kirjaudu uudelleen asetuksista.',
  calendar_unreachable: 'Kalenteria ei saatu luettua. Yritä hetken päästä uudelleen.',
  server: 'Kalenterin haku epäonnistui. Yritä uudelleen.',
};

const key = (title: string) => title.trim().toLowerCase().replace(/\s+/g, ' ');
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('fi-FI', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'Europe/Helsinki' });

/** The user's calendar: pick which events are workouts. Hidden events give no suggestions or notifications. */
export default function CalendarScreen() {
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState('');
  const [show, setShow] = useState<Show>('all');

  const load = useCallback(async () => {
    setError('');
    const r = await getCalendarEvents(14).catch(() => ({ error: 'server' }));
    if ('error' in r) {
      setError(ERRORS[r.error] ?? ERRORS.server);
      setEvents([]);
      return;
    }
    setConnected(r.connected);
    setEvents(r.events);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const toggle = async (e: CalendarEvent) => {
    const workout = !e.workout;
    const k = key(e.title);
    const before = events;
    setEvents((evs) => evs?.map((x) => (key(x.title) === k ? { ...x, workout } : x)) ?? evs);
    if (!(await setCalendarChoice(e.title, workout).catch(() => false))) {
      setEvents(before);
      setError('Valinnan tallennus epäonnistui. Yritä uudelleen.');
    }
  };

  if (Platform.OS !== 'web') {
    return (
      <View style={[ui.screen, ui.content]}>
        <Text style={ui.muted}>Kalenteri on käytettävissä verkkosovelluksessa.</Text>
      </View>
    );
  }
  if (!events) {
    return (
      <View style={[ui.screen, { justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (!connected) {
    return (
      <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
        <View style={ui.card}>
          <Text style={ui.text}>Kalenteria ei ole vielä liitetty.</Text>
          <Button title="Liitä kalenteri asetuksista" onPress={() => router.push('/settings')} />
        </View>
      </ScrollView>
    );
  }

  const visible = events.filter((e) => show === 'all' || (show === 'workouts' ? e.workout : !e.workout));
  const days = new Map<string, CalendarEvent[]>();
  for (const e of visible) days.set(dayLabel(e.start), [...(days.get(dayLabel(e.start)) ?? []), e]);

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <View style={ui.row}>
        {(
          [
            ['all', 'Kaikki'],
            ['workouts', 'Treenit'],
            ['hidden', 'Piilotetut'],
          ] as const
        ).map(([v, label]) => (
          <View key={v} style={{ flex: 1 }}>
            <Button secondary={show !== v} title={label} onPress={() => setShow(v)} />
          </View>
        ))}
      </View>
      <Text style={ui.muted}>
        Paina tapahtumaa vaihtaaksesi sen treeniksi tai piilotetuksi. Valinta koskee kaikkia samannimisiä tapahtumia. Piilotetuista ei tule ehdotuksia eikä ilmoituksia.
      </Text>
      {error !== '' && <Text style={[ui.muted, { color: colors.warn }]}>{error}</Text>}
      {visible.length === 0 && !error && (
        <Text style={ui.muted}>{show === 'hidden' ? 'Ei piilotettuja tapahtumia.' : show === 'workouts' ? 'Ei treenejä seuraavan 2 viikon aikana.' : 'Ei tapahtumia seuraavan 2 viikon aikana.'}</Text>
      )}
      {[...days.entries()].map(([day, list]) => (
        <View key={day} style={ui.card}>
          <Text style={ui.h2}>{day}</Text>
          {list.map((e) => (
            <View key={e.start + e.title} style={[ui.row, { alignItems: 'center', paddingVertical: 4 }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[ui.text, !e.workout && { color: colors.muted }]}>{e.title || '(nimetön)'}</Text>
                <Text style={ui.muted}>
                  {fmtTime(e.start)}–{fmtTime(e.end)}
                </Text>
              </View>
              <View style={{ width: 130 }}>
                <Button secondary={!e.workout} title={e.workout ? 'Treeni ✓' : 'Piilotettu'} onPress={() => toggle(e)} />
              </View>
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}
