import { Pressable, Text, View } from 'react-native';
import { colors, ui } from './theme';

export function Button({ title, onPress, secondary, disabled }: { title: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [secondary ? ui.secondary : ui.button, { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}
    >
      <Text style={secondary ? ui.text : ui.buttonText}>{title}</Text>
    </Pressable>
  );
}

export function Bar({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
  const pct = target > 0 ? Math.min(1, value / target) : 0;
  return (
    <View style={{ gap: 4 }}>
      <View style={ui.row}>
        <Text style={ui.text}>{label}</Text>
        <Text style={ui.muted}>
          {Math.round(value)} / {Math.round(target)} {unit}
        </Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.border }}>
        <View style={{ width: `${pct * 100}%`, height: 8, borderRadius: 4, backgroundColor: pct >= 1 ? colors.ok : colors.accent }} />
      </View>
    </View>
  );
}
