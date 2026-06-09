import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  GoogleSignin,
  isCancelledResponse,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import { auth } from '../config/firebase';
import { useLanguage } from '../context/LanguageContext';
import BrandMark from '../components/BrandMark';

const googleSignInConfig = {
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
};

GoogleSignin.configure(googleSignInConfig);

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

export default function LoginScreen() {
  const { t } = useLanguage();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    GoogleSignin.configure(googleSignInConfig);
  }, []);

  const getSignInErrorMessage = (error) => {
    const code = error?.code;
    const message = error?.message || '';

    if (code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return t('login.playServicesUnavailable');
    }

    if (
      code === '10' ||
      message.includes('DEVELOPER_ERROR') ||
      message.includes('invalid-oauth-client-id') ||
      message.includes('invalid-cert-hash')
    ) {
      return t('login.androidConfigError');
    }

    if (code === 'auth/invalid-credential' || code === 'auth/invalid-oauth-client-id') {
      return t('login.firebaseCredentialError');
    }

    if (code === 'auth/operation-not-allowed') {
      return t('login.googleProviderDisabled');
    }

    if (code === 'auth/network-request-failed') {
      return t('login.networkError');
    }

    return message || t('login.googleError');
  };

  const handleGoogleSignIn = async () => {
    if (!process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID) {
      Alert.alert(
        t('login.oauthMissingTitle'),
        t('login.oauthMissingMessage')
      );
      return;
    }

    try {
      setSubmitting(true);
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await GoogleSignin.signIn();

      if (isCancelledResponse(response)) {
        return;
      }

      if (!isSuccessResponse(response)) {
        Alert.alert(t('login.signInFailed'), t('login.googleError'));
        return;
      }

      let idToken = response.data.idToken;
      let accessToken = null;

      try {
        const tokens = await GoogleSignin.getTokens();
        accessToken = tokens?.accessToken ?? null;
        if (!idToken) {
          idToken = tokens?.idToken ?? null;
        }
      } catch (tokenError) {
        console.log('[AuthDebug] token fetch error:', tokenError?.message);
      }

      console.log('[AuthDebug] id_token present:', Boolean(idToken));
      console.log('[AuthDebug] access_token present:', Boolean(accessToken));

      if (!idToken && !accessToken) {
        Alert.alert(t('login.signInFailed'), t('login.noGoogleCredential'));
        return;
      }

      const credential = GoogleAuthProvider.credential(idToken, accessToken);
      await signInWithCredential(auth, credential);
      console.log('[AuthDebug] Firebase signInWithCredential success');
    } catch (error) {
      if (isErrorWithCode(error)) {
        console.log('[AuthDebug] Google sign-in error code:', error.code);
        if (error.code === statusCodes.IN_PROGRESS) {
          return;
        }
        if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
          Alert.alert(t('login.signInFailed'), t('login.playServicesUnavailable'));
          return;
        }
      }
      console.log('[AuthDebug] sign-in error code:', error?.code);
      console.log('[AuthDebug] sign-in error message:', error?.message);
      Alert.alert(t('login.signInFailed'), getSignInErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topArea}>
        <BrandMark style={styles.iconCircle} />
        <Text style={styles.title}>SpendWiz</Text>
        <Text style={styles.subtitle}>{t('login.subtitle')}</Text>
      </View>

      <View style={styles.sheet}>
        <Text style={styles.sectionTitle}>{t('login.welcome')}</Text>
        <Text style={styles.sectionSubtitle}>{t('login.signInSubtitle')}</Text>

        <Pressable
          disabled={submitting}
          onPress={handleGoogleSignIn}
          style={({ pressed }) => [
            styles.button,
            pressed && !submitting && styles.buttonPressed,
            submitting && styles.buttonDisabled,
          ]}
        >
          <Ionicons name="logo-google" size={18} color={COLORS.textPrimary} />
          <Text style={styles.buttonText}>{submitting ? t('login.signingIn') : t('login.continueWithGoogle')}</Text>
        </Pressable>

        <Text style={styles.note}>
          {t('login.notePrefix')}
          <Text style={styles.noteLink}>{t('login.termsOfService')}</Text>
          {t('login.noteMiddle')}
          <Text style={styles.noteLink}>{t('login.privacyPolicy')}</Text>
          {t('login.noteSuffix')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: 5,
  },
  topArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
    paddingTop: 56,
    paddingBottom: 24,
  },
  iconCircle: {
    marginBottom: 16,
  },
  title: {
    fontSize: 30,
    color: COLORS.textPrimary,
    fontFamily: 'Inter_700Bold',
  },
  subtitle: {
    marginTop: 10,
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    fontFamily: 'Inter_500Medium',
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 36,
    borderTopRightRadius: 36,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 36,
    minHeight: 270,
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.3,
    shadowRadius: 24,
    elevation: 12,
  },
  sectionTitle: {
    color: COLORS.textPrimary,
    fontSize: 23,
    marginTop: 4,
    fontFamily: 'Inter_700Bold',
  },
  sectionSubtitle: {
    marginTop: 10,
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: 'Inter_400Regular',
  },
  button: {
    marginTop: 22,
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    columnGap: 8,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 6,
  },
  buttonPressed: {
    backgroundColor: COLORS.primaryDark,
    transform: [{ scale: 0.99 }],
  },
  buttonDisabled: {
    backgroundColor: COLORS.icon,
    shadowOpacity: 0,
    elevation: 0,
  },
  buttonText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
  },
  note: {
    marginTop: 18,
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  noteLink: {
    color: COLORS.primary,
    fontFamily: 'Inter_600SemiBold',
  },
});
