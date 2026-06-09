import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing } from '../../theme/tokens';

const ACTION_WIDTH = 96;
const DELETE_THRESHOLD = 84;
const MAX_SWIPE = 132;

export default function SwipeableTransactionCard({
  title,
  subtitle,
  amount,
  iconName = 'wallet-outline',
  amountColor = colors.danger,
  onPress,
  onDelete,
  showHint = false,
}) {
  const translateX = useRef(new Animated.Value(0)).current;
  const [swiping, setSwiping] = useState(false);

  useEffect(() => {
    if (!showHint) return undefined;

    const animation = Animated.sequence([
      Animated.delay(350),
      Animated.timing(translateX, {
        toValue: -44,
        duration: 260,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: 0,
        duration: 240,
        useNativeDriver: true,
      }),
    ]);

    animation.start();

    return () => animation.stop();
  }, [showHint, translateX]);

  const resetPosition = () => {
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
      friction: 9,
      tension: 80,
    }).start(() => setSwiping(false));
  };

  const triggerDelete = () => {
    Animated.timing(translateX, {
      toValue: -240,
      duration: 180,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        setSwiping(false);
        onDelete?.();
        translateX.setValue(0);
      }
    });
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) =>
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && gestureState.dx < -8,
        onPanResponderGrant: () => setSwiping(true),
        onPanResponderMove: (_, gestureState) => {
          const resisted = gestureState.dx / 1.18;
          const clamped = Math.max(-MAX_SWIPE, Math.min(0, resisted));
          translateX.setValue(clamped);
        },
        onPanResponderRelease: (_, gestureState) => {
          if (gestureState.dx <= -DELETE_THRESHOLD) {
            triggerDelete();
            return;
          }
          resetPosition();
        },
        onPanResponderTerminate: resetPosition,
      }),
    [translateX]
  );

  const trashOpacity = translateX.interpolate({
    inputRange: [-ACTION_WIDTH, -20, 0],
    outputRange: [1, 0.4, 0.15],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.wrap}>
      <View style={styles.deleteBackground}>
        <Animated.View style={[styles.deleteInner, { opacity: trashOpacity }]}>
          <Ionicons name="trash-outline" size={18} color="#ffffff" />
        </Animated.View>
      </View>

      <Animated.View style={{ transform: [{ translateX }] }} {...panResponder.panHandlers}>
        <Pressable
          style={({ pressed }) => [styles.card, pressed && !swiping && styles.cardPressed]}
          onPress={onPress}
        >
          <View style={styles.itemIcon}>
            <Ionicons name={iconName} size={18} color={colors.primary} />
          </View>
          <View style={styles.itemMain}>
            <Text style={styles.itemTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.itemSub}>{subtitle}</Text>
          </View>
          <Text style={[styles.itemAmount, { color: amountColor }]}>{amount}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
  },
  deleteBackground: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: ACTION_WIDTH,
    backgroundColor: colors.danger,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.dangerDark || colors.danger,
    overflow: 'hidden',
  },
  deleteInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardPressed: {
    transform: [{ scale: 0.99 }],
  },
  itemIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemMain: {
    flex: 1,
  },
  itemTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  itemSub: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
  },
  itemAmount: {
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
  },
});
