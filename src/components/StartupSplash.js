import { useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Animated, Dimensions, Easing, StyleSheet, Text, View } from 'react-native';
import BrandMark from './BrandMark';

const COLORS = {
  primary: '#0466c8',
  primaryDark: '#0353a4',
  accent: '#023e7d',
  surface: '#002855',
  background: '#001233',
  card: '#001845',
  textPrimary: '#ffffff',
  textSecondary: '#979dac',
  textMuted: '#7d8597',
  border: '#33415c',
  icon: '#5c677d',
};

const { width, height } = Dimensions.get('window');
const EXPAND_DURATION_MS = 950;
const BASE_CIRCLE_SIZE = 324;
const FINAL_SCALE = Math.ceil(Math.sqrt(width ** 2 + height ** 2) / BASE_CIRCLE_SIZE) + 2;
export default function StartupSplash({ duration = 6000, onFinish }) {
  const pulse = useRef(new Animated.Value(1)).current;
  const expand = useRef(new Animated.Value(1)).current;
  const contentOpacity = useRef(new Animated.Value(1)).current;
  const contentTranslateY = useRef(new Animated.Value(0)).current;
  const introOpacity = useRef(new Animated.Value(0)).current;
  const introScale = useRef(new Animated.Value(0.96)).current;
  const logoScale = useRef(new Animated.Value(0.94)).current;

  const holdDuration = useMemo(() => Math.max(0, duration - EXPAND_DURATION_MS), [duration]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(introOpacity, {
        toValue: 1,
        duration: 380,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(introScale, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.back(1.15)),
        useNativeDriver: true,
      }),
      Animated.timing(logoScale, {
        toValue: 1,
        duration: 460,
        easing: Easing.out(Easing.back(1.1)),
        useNativeDriver: true,
      }),
    ]).start();

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.035,
          duration: 760,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 760,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    pulseLoop.start();

    const holdTimer = setTimeout(() => {
      pulseLoop.stop();
      Animated.parallel([
        Animated.timing(contentOpacity, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(contentTranslateY, {
          toValue: -18,
          duration: 320,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(expand, {
          toValue: FINAL_SCALE,
          duration: EXPAND_DURATION_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          onFinish?.();
        }
      });
    }, holdDuration);

    return () => {
      clearTimeout(holdTimer);
      pulseLoop.stop();
    };
  }, [contentOpacity, contentTranslateY, expand, holdDuration, introOpacity, introScale, logoScale, onFinish, pulse]);

  return (
    <View style={styles.container}>
      <View style={styles.topTint} />
      <View style={styles.bottomTint} />
      <Animated.View
        style={[
          styles.glow,
          {
            transform: [{ scale: pulse }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.revealCircle,
          {
            transform: [{ scale: expand }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.content,
          {
            opacity: Animated.multiply(contentOpacity, introOpacity),
            transform: [{ translateY: contentTranslateY }, { scale: introScale }],
          },
        ]}
      >
        <Animated.View
          style={[
            styles.logoCircle,
            {
              transform: [{ scale: Animated.multiply(pulse, logoScale) }],
            },
          ]}
        >
          <BrandMark size={104} iconSize={42} />
        </Animated.View>
        <Text style={styles.title}>SpendWiz</Text>
        <Text style={styles.subtitle}>Your money, in focus.</Text>

        <View style={styles.card}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.cardText}>Loading your workspace</Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    overflow: 'hidden',
  },
  topTint: {
    position: 'absolute',
    top: -120,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: COLORS.primaryDark,
    opacity: 0.2,
  },
  bottomTint: {
    position: 'absolute',
    right: -70,
    bottom: -160,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: COLORS.surface,
    opacity: 0.18,
  },
  glow: {
    position: 'absolute',
    width: BASE_CIRCLE_SIZE,
    height: BASE_CIRCLE_SIZE,
    borderRadius: BASE_CIRCLE_SIZE / 2,
    backgroundColor: COLORS.accent,
    opacity: 0.16,
  },
  revealCircle: {
    position: 'absolute',
    width: BASE_CIRCLE_SIZE,
    height: BASE_CIRCLE_SIZE,
    borderRadius: BASE_CIRCLE_SIZE / 2,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.32,
    shadowRadius: 28,
    elevation: 10,
  },
  content: {
    alignItems: 'center',
    zIndex: 1,
  },
  logoCircle: {
    marginBottom: 18,
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 7,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 34,
    fontFamily: 'Inter_700Bold',
  },
  subtitle: {
    marginTop: 8,
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 280,
    fontFamily: 'Inter_600SemiBold',
    opacity: 0.96,
  },
  card: {
    marginTop: 28,
    minWidth: 224,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingVertical: 14,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  cardText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
});
