import { StyleSheet } from 'react-native';

export const colors = {
  bg: '#0E1116',
  card: '#181C23',
  text: '#F2F4F7',
  muted: '#98A2B3',
  accent: '#E5002B', // Polar-tyylinen punainen korostus
  ok: '#3CCB7F',
  warn: '#F5B83D',
  border: '#2A303A',
};

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 16, gap: 6, borderWidth: 1, borderColor: colors.border },
  h1: { color: colors.text, fontSize: 28, fontWeight: '700' },
  h2: { color: colors.text, fontSize: 18, fontWeight: '600' },
  text: { color: colors.text, fontSize: 16 },
  muted: { color: colors.muted, fontSize: 14 },
  big: { color: colors.text, fontSize: 32, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  button: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  secondary: { backgroundColor: colors.card, borderRadius: 12, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  input: { backgroundColor: '#0B0D11', color: colors.text, borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 10, fontSize: 16 },
});

export const fmtKcal = (n: number) => `${Math.round(n).toLocaleString('fi-FI')} kcal`;
export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Helsinki' });
export const fmtMin = (min: number) => `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`;
