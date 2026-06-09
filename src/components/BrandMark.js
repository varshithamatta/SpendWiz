import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const BRAND_COLORS = {
  primary: '#0466c8',
  surface: '#002855',
  border: '#33415c',
};

export default function BrandMark({
  size = 86,
  iconSize = 34,
  iconColor = BRAND_COLORS.primary,
  backgroundColor = BRAND_COLORS.surface,
  borderColor = BRAND_COLORS.border,
  style,
}) {
  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor,
          borderColor,
        },
        style,
      ]}
    >
      <Ionicons name="wallet-outline" size={iconSize} color={iconColor} />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
