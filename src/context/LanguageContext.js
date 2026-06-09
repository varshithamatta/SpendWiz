import { useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { STORAGE_KEY, supportedLanguages } from '../i18n';

export function LanguageProvider({ children }) {
  return children;
}

export function useLanguage() {
  const { t, i18n } = useTranslation();

  return useMemo(
    () => ({
      language: i18n.language,
      setLanguage: async (nextLanguage) => {
        if (!supportedLanguages.includes(nextLanguage)) return;
        await i18n.changeLanguage(nextLanguage);
        await AsyncStorage.setItem(STORAGE_KEY, nextLanguage);
      },
      t,
    }),
    [i18n, t]
  );
}
