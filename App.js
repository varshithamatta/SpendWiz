import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { setCustomText, setCustomTextInput } from 'react-native-global-props';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/context/AuthContext';
import StartupSplash from './src/components/StartupSplash';
import { LanguageProvider } from './src/context/LanguageContext';
import AppNavigator from './src/navigation/AppNavigator';
import { useSessionProtection } from './src/hooks/useSessionProtection';
import './src/i18n';

const SPLASH_DURATION_MS = 6000;

export default function App() {
  useSessionProtection();
  const [showStartupSplash, setShowStartupSplash] = useState(true);

  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (!fontsLoaded) return;
    setCustomText({ style: { fontFamily: 'Inter_400Regular' } });
    setCustomTextInput({ style: { fontFamily: 'Inter_400Regular' } });
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <AuthProvider>
          <View style={styles.container}>
            <NavigationContainer>
              <StatusBar style={showStartupSplash ? 'light' : 'dark'} />
              <AppNavigator />
            </NavigationContainer>
            {showStartupSplash ? (
              <StartupSplash duration={SPLASH_DURATION_MS} onFinish={() => setShowStartupSplash(false)} />
            ) : null}
          </View>
        </AuthProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
