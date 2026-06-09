import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';
import { translations } from './translations';
import { extendedTranslations } from './extendedTranslations';

const STORAGE_KEY = 'app-language';
const supportedLanguages = ['en', 'hi', 'te', 'ta', 'kn'];

function deepMerge(base, extra) {
  const output = { ...base };

  Object.entries(extra || {}).forEach(([key, value]) => {
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      base?.[key] &&
      typeof base[key] === 'object' &&
      !Array.isArray(base[key])
    ) {
      output[key] = deepMerge(base[key], value);
      return;
    }

    output[key] = value;
  });

  return output;
}

const mergedTranslations = Object.fromEntries(
  Array.from(new Set([...Object.keys(translations), ...Object.keys(extendedTranslations)])).map((language) => [
    language,
    deepMerge(translations[language] || {}, extendedTranslations[language] || {}),
  ])
);

function resolveDeviceLanguage() {
  const locale = getLocales?.()?.[0]?.languageCode || 'en';
  return supportedLanguages.includes(locale) ? locale : 'en';
}

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    compatibilityJSON: 'v4',
    resources: Object.fromEntries(
      Object.entries(mergedTranslations).map(([language, translation]) => [language, { translation }])
    ),
    lng: resolveDeviceLanguage(),
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });

  AsyncStorage.getItem(STORAGE_KEY)
    .then((storedLanguage) => {
      if (storedLanguage && supportedLanguages.includes(storedLanguage) && i18n.language !== storedLanguage) {
        i18n.changeLanguage(storedLanguage);
      }
    })
    .catch(() => {});
}

export { STORAGE_KEY, supportedLanguages };
export default i18n;
