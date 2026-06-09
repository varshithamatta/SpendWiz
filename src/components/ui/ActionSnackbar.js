import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, spacing } from '../../theme/tokens';

export default function ActionSnackbar({ visible, message, actionLabel, onAction, bottomOffset = spacing.lg }) {
  if (!visible) return null;

  return (
    <View style={[styles.wrap, { bottom: bottomOffset }]}>
      <View style={styles.snackbar}>
        <Text style={styles.message}>{message}</Text>
        {actionLabel ? (
          <Pressable style={({ pressed }) => [styles.actionButton, pressed && styles.actionButtonPressed]} onPress={onAction}>
            <Text style={styles.actionText}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
  },
  snackbar: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  message: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  actionButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.card,
  },
  actionButtonPressed: {
    opacity: 0.85,
  },
  actionText: {
    color: colors.primary,
    fontSize: 12,
    fontFamily: 'Inter_700Bold',
  },
});
