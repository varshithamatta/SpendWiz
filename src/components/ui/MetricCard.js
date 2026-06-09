import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '../../theme/tokens';

export default function MetricCard({ label, value, tone = 'neutral', testID }) {
  const toneColor =
    tone === 'success' ? colors.success : tone === 'danger' ? colors.danger : tone === 'primary' ? colors.primary : colors.text;

  return (
    <View style={styles.card} testID={testID}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, { color: toneColor }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    minHeight: 84,
  },
  label: {
    color: colors.subtext,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  value: {
    marginTop: spacing.sm,
    fontSize: 22,
    fontFamily: 'Inter_700Bold',
  },
});
