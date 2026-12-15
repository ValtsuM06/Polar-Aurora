import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { addMonths, monthGrid, MONTHS_FI, WEEKDAYS_FI } from '../domain/monthGrid';
import { toLocalDate } from '../domain/time';
import { CalendarEvent, getCalendarEvents, setCalendarChoice } from '../web/api';
import { Button } from './components';
import { colors, fmtTime, ui } from './theme';

const key = (title: string) => title.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Month calendar for the home screen (web). Days show a red dot for workouts and a grey dot for
 * other events; tapping a day lists its events with a Workout/Hidden toggle.
 */
export function MonthCalendar({ onChange, onNotConnected }: { onChange?: () => void; onNotConnected?: () => void }) {
  const today = toLocalDate(new Date().toISOString());
  const [ym, setYm] = useState(() => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }));
  const [selected, setSelected] = useState(today);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState('');

  const grid = monthGrid(ym.year, ym.month);

  useEffect(() => {
    let current = true;
    const g = monthGrid(ym.year, ym.month);
    getCalendarEvents({ from: g[0], to: g[41] })
      .catch(() => ({ error: 'server' }))
      .then((r) => {
        if (!current) return; // the user already moved to another month
        if ('error' in r) {
          setError(r.error === 'google_reauth' ? 'Google-yhteys on vanhentunut. Kirjaudu uudelleen asetuksista.' : 'Kalenteria ei saatu luettua.');
          setEvents([]);
          return;
        }
        setError('');
        setConnected(r.connected);
        setEvents(r.events);
      });
    return () => {
      current = false;
    };
  }, [ym]);

  if (!connected) {
    return (
      <View style={ui.card}>
        <Text style={ui.h2}>Kalenteri</Text>
        <Text style={ui.muted}>Liitä Google-kalenteri, niin näet treenisi tässä.</Text>
        {onNotConnected && <Button secondary title="Liitä kalenteri" onPress={onNotConnected} />}
      </View>
    );
  }

  const byDay = new Map<string, CalendarEvent[]>();
  for (const e of events ?? []) {
    const d = toLocalDate(e.start);
    byDay.set(d, [...(byDay.get(d) ?? []), e]);
  }
  const dayEvents = byDay.get(selected) ?? [];

  const toggle = async (e: CalendarEvent) => {
    const workout = !e.workout;
    const k = key(e.title);
    const before = events;
    setEvents((evs) => evs?.map((x) => (key(x.title) === k ? { ...x, workout } : x)) ?? evs);
    if (await setCalendarChoice(e.title, workout).catch(() => false)) onChange?.();
    else {
      setEvents(before);
      setError('Valinnan tallennus epäonnistui.');
    }
  };

  const showMonth = (next: { year: number; month: number }) => {
    setEvents(null);
    setYm(next);
  };
  const go = (delta: number) => showMonth(addMonths(ym.year, ym.month, delta));
  const selectedLabel = new Date(`${selected}T12:00:00Z`).toLocaleDateString('fi-FI', { weekday: 'long', day: 'numeric', month: 'numeric' });

  return (
    <View style={ui.card}>
      <View style={ui.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Edellinen kuukausi" onPress={() => go(-1)} style={{ padding: 8 }}>
          <Text style={ui.h2}>‹</Text>
        </Pressable>
        <Pressable onPress={() => (showMonth({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }), setSelected(today))}>
          <Text style={ui.h2}>
            {MONTHS_FI[ym.month - 1].replace(/^./, (c) => c.toUpperCase())} {ym.year}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Seuraava kuukausi" onPress={() => go(1)} style={{ padding: 8 }}>
          <Text style={ui.h2}>›</Text>
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row' }}>
        {WEEKDAYS_FI.map((w) => (
          <Text key={w} style={[ui.muted, { flex: 1, textAlign: 'center', fontSize: 12 }]}>
            {w}
          </Text>
        ))}
      </View>
      {[0, 1, 2, 3, 4, 5].map((week) => (
        <View key={week} style={{ flexDirection: 'row' }}>
          {grid.slice(week * 7, week * 7 + 7).map((d) => {
            const inMonth = Number(d.slice(5, 7)) === ym.month;
            const evs = byDay.get(d) ?? [];
            const hasWorkout = evs.some((e) => e.workout);
            const hasOther = evs.some((e) => !e.workout);
            const isSel = d === selected;
            const isToday = d === today;
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityLabel={`${d}${hasWorkout ? ', treeni' : ''}`}
                onPress={() => setSelected(d)}
                style={{
                  flex: 1,
                  aspectRatio: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 10,
                  margin: 1,
                  backgroundColor: isSel ? colors.accent : 'transparent',
                  borderWidth: isToday && !isSel ? 1 : 0,
                  borderColor: colors.accent,
                }}
              >
                <Text style={{ color: isSel ? '#fff' : inMonth ? colors.text : colors.border, fontSize: 15, fontWeight: isToday ? '700' : '400' }}>
                  {Number(d.slice(8))}
                </Text>
                <View style={{ flexDirection: 'row', gap: 3, height: 6, marginTop: 2 }}>
                  {hasWorkout && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: isSel ? '#fff' : colors.accent }} />}
                  {hasOther && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.muted }} />}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}

      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }} />
        <Text style={[ui.muted, { fontSize: 12 }]}>treeni</Text>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.muted }} />
        <Text style={[ui.muted, { fontSize: 12 }]}>muu (piilotettu, ei ilmoituksia)</Text>
      </View>

      <Text style={[ui.text, { fontWeight: '600', marginTop: 6 }]}>{selectedLabel.replace(/^./, (c) => c.toUpperCase())}</Text>
      {error !== '' && <Text style={[ui.muted, { color: colors.warn }]}>{error}</Text>}
      {events === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : dayEvents.length === 0 ? (
        <Text style={ui.muted}>Ei tapahtumia.</Text>
      ) : (
        dayEvents.map((e) => (
          <View key={e.start + e.title} style={[ui.row, { paddingVertical: 2 }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[ui.text, !e.workout && { color: colors.muted }]}>{e.title || '(nimetön)'}</Text>
              <Text style={ui.muted}>
                {fmtTime(e.start)}–{fmtTime(e.end)}
              </Text>
            </View>
            <View style={{ width: 120 }}>
              <Button secondary={!e.workout} title={e.workout ? 'Treeni ✓' : 'Piilotettu'} onPress={() => toggle(e)} />
            </View>
          </View>
        ))
      )}
    </View>
  );
}
