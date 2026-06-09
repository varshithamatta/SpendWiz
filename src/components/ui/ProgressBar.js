import { Animated, StyleSheet, View } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import { colors } from '../../theme/tokens';

export default function ProgressBar({ progress = 0, color = colors.primary, height = 8 }) {
  const safeProgress = Math.max(0, Math.min(1, Number(progress || 0)));
  const [trackWidth, setTrackWidth] = useState(0);
  const animatedProgress = useRef(new Animated.Value(safeProgress)).current;

  useEffect(() => {
    Animated.timing(animatedProgress, {
      toValue: safeProgress,
      duration: 420,
      useNativeDriver: false,
    }).start();
  }, [animatedProgress, safeProgress]);

  const width = trackWidth
    ? animatedProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, trackWidth],
      })
    : 0;

  return (
    <View
      style={[styles.track, { height, borderRadius: height / 2 }]}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      <Animated.View style={[styles.fill, { width, backgroundColor: color, borderRadius: height / 2 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
  },
});
