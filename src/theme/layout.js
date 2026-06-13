import { Platform, StatusBar } from 'react-native';

export const screenTopPadding = Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 0, 24) : 5;
