import { useCallback, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../context/LanguageContext';
import { screenTopPadding } from '../theme/layout';

export const ONBOARDING_STORAGE_KEY = 'onboarding-completed';

const COLORS = {
  primary: '#0466c8',
  primaryDark: '#0353a4',
  accent: '#023e7d',
  background: '#001233',
  surface: '#002855',
  card: '#001845',
  textPrimary: '#ffffff',
  textSecondary: '#979dac',
  textMuted: '#7d8597',
  border: '#33415c',
  icon: '#5c677d',
};

export default function OnboardingScreen({ navigation, onComplete }) {
  const { t } = useLanguage();
  const { width } = useWindowDimensions();
  const scrollX = useRef(new Animated.Value(0)).current;
  const listRef = useRef(null);
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const slides = useMemo(
    () => [
      {
        key: 'track',
        icon: 'wallet-outline',
        title: t('onboarding.trackTitle'),
        description: t('onboarding.trackDescription'),
      },
      {
        key: 'insights',
        icon: 'analytics-outline',
        title: t('onboarding.insightsTitle'),
        description: t('onboarding.insightsDescription'),
      },
      {
        key: 'goals',
        icon: 'navigate-circle-outline',
        title: t('onboarding.goalsTitle'),
        description: t('onboarding.goalsDescription'),
      },
    ],
    [t]
  );
  const currentSlide = slides[currentIndex] ?? slides[0];
  const isLastSlide = currentIndex === slides.length - 1;

  const finishOnboarding = useCallback(async () => {
    if (submitting) return;

    setSubmitting(true);
    try {
      await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
      onComplete?.();
      navigation.replace('Login');
    } finally {
      setSubmitting(false);
    }
  }, [navigation, onComplete, submitting]);

  const handleNext = useCallback(() => {
    if (isLastSlide) {
      finishOnboarding();
      return;
    }

    const nextIndex = currentIndex + 1;
    setCurrentIndex(nextIndex);
    listRef.current?.scrollToOffset({ offset: nextIndex * width, animated: true });
  }, [currentIndex, finishOnboarding, isLastSlide, width]);

  const handleSkip = useCallback(() => {
    finishOnboarding();
  }, [finishOnboarding]);

  const onMomentumScrollEnd = useCallback(
    (event) => {
      const nextIndex = Math.round(event.nativeEvent.contentOffset.x / width);
      setCurrentIndex(nextIndex);
    },
    [width]
  );

  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    const nextIndex = viewableItems[0]?.index;
    if (typeof nextIndex === 'number') {
      setCurrentIndex(nextIndex);
    }
  }).current;

  const renderItem = useCallback(
    ({ item, index }) => {
      const inputRange = [(index - 1) * width, index * width, (index + 1) * width];
      const opacity = scrollX.interpolate({
        inputRange,
        outputRange: [0.2, 1, 0.2],
        extrapolate: 'clamp',
      });
      const translateY = scrollX.interpolate({
        inputRange,
        outputRange: [28, 0, 28],
        extrapolate: 'clamp',
      });
      const scale = scrollX.interpolate({
        inputRange,
        outputRange: [0.92, 1, 0.92],
        extrapolate: 'clamp',
      });
      const iconFloat = scrollX.interpolate({
        inputRange,
        outputRange: [12, 0, 12],
        extrapolate: 'clamp',
      });

      return (
        <View style={[styles.slide, { width }]}>
          <Animated.View
            style={[
              styles.slideInner,
              {
                opacity,
                transform: [{ translateY }, { scale }],
              },
            ]}
          >
            <View style={styles.illustrationHalo} />
            <Animated.View
              style={[
                styles.iconWrap,
                {
                  transform: [{ translateY: iconFloat }],
                },
              ]}
            >
              <Ionicons name={item.icon} size={68} color={COLORS.primary} />
            </Animated.View>
          </Animated.View>
        </View>
      );
    },
    [scrollX, width]
  );

  return (
    <View style={styles.container}>
      <View style={styles.topGlow} />
      <View style={styles.bottomGlow} />

      <View style={styles.header}>
        <Pressable hitSlop={12} onPress={handleSkip}>
          <Text style={styles.skip}>{t('common.skip')}</Text>
        </Pressable>
      </View>

      <Animated.FlatList
        ref={listRef}
        data={slides}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        getItemLayout={(_, index) => ({
          length: width,
          offset: width * index,
          index,
        })}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        bounces={false}
        overScrollMode="never"
        decelerationRate="fast"
        removeClippedSubviews={false}
        onMomentumScrollEnd={onMomentumScrollEnd}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
          useNativeDriver: true,
        })}
        scrollEventThrottle={16}
      />

      <View style={styles.textBlock}>
        <Text style={styles.title}>{currentSlide.title}</Text>
        <Text style={styles.description}>{currentSlide.description}</Text>
      </View>

      <View style={styles.bottom}>
        <View style={styles.progressRow}>
          <Text style={styles.progressText}>
            {currentIndex + 1}/{slides.length}
          </Text>
          <View style={styles.dots}>
            {slides.map((item, index) => {
              const active = index === currentIndex;
              return <View key={item.key} style={[styles.dot, active && styles.dotActive]} />;
            })}
          </View>
        </View>

        <Pressable
          disabled={submitting}
          onPress={handleNext}
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.primaryButtonPressed,
            submitting && styles.primaryButtonDisabled,
          ]}
        >
          <Text style={styles.primaryButtonText}>{isLastSlide ? t('common.getStarted') : t('common.next')}</Text>
          <Ionicons
            name={isLastSlide ? 'arrow-forward-circle-outline' : 'arrow-forward'}
            size={18}
            color={COLORS.textPrimary}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: screenTopPadding,
  },
  topGlow: {
    position: 'absolute',
    top: -120,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: COLORS.primaryDark,
    opacity: 0.22,
  },
  bottomGlow: {
    position: 'absolute',
    left: -90,
    bottom: -140,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: COLORS.accent,
    opacity: 0.16,
  },
  header: {
    paddingHorizontal: 24,
    paddingTop: 68,
    paddingBottom: 12,
    alignItems: 'flex-end',
  },
  skip: {
    color: COLORS.textMuted,
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
  },
  slide: {
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  slideInner: {
    width: '100%',
    alignItems: 'center',
  },
  illustrationHalo: {
    position: 'absolute',
    top: 12,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: COLORS.accent,
    opacity: 0.18,
  },
  iconWrap: {
    width: 176,
    height: 176,
    borderRadius: 88,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 24,
    elevation: 10,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 31,
    lineHeight: 38,
    textAlign: 'center',
    fontFamily: 'Inter_700Bold',
  },
  description: {
    marginTop: 14,
    maxWidth: 300,
    color: COLORS.textSecondary,
    fontSize: 15,
    lineHeight: 24,
    textAlign: 'center',
    fontFamily: 'Inter_500Medium',
  },
  textBlock: {
    paddingHorizontal: 24,
    paddingTop: 44,
    alignItems: 'center',
  },
  bottom: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 36,
    gap: 18,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.border,
  },
  dotActive: {
    width: 24,
    backgroundColor: COLORS.primary,
  },
  primaryButton: {
    height: 54,
    borderRadius: 18,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 10,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.26,
    shadowRadius: 18,
    elevation: 8,
  },
  primaryButtonPressed: {
    backgroundColor: COLORS.primaryDark,
    transform: [{ scale: 0.99 }],
  },
  primaryButtonDisabled: {
    opacity: 0.7,
  },
  primaryButtonText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
  },
});
