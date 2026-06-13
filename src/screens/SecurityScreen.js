import { useEffect, useState } from 'react';
import { Alert, Pressable, SafeAreaView, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  checkBiometricAvailability,
  loadSecuritySettings,
  saveSecuritySettings,
  verifyBiometric,
} from '../services/security';
import { colors, spacing } from '../theme/tokens';
import { screenTopPadding } from '../theme/layout';
import { useLanguage } from '../context/LanguageContext';

function ToggleRow({ label, value, onValueChange, helper }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowTextWrap}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowHelper}>{helper}</Text>
      </View>
      <Switch value={value} onValueChange={onValueChange} />
    </View>
  );
}

export default function SecurityScreen({ navigation }) {
  const { t } = useLanguage();
  const [settings, setSettings] = useState({
    biometricsEnabled: true,
    sessionProtectionEnabled: true,
    exportGuardEnabled: true,
  });
  const [biometricSupported, setBiometricSupported] = useState(false);

  useEffect(() => {
    async function hydrate() {
      const [stored, supported] = await Promise.all([loadSecuritySettings(), checkBiometricAvailability()]);
      setSettings(stored);
      setBiometricSupported(supported);
    }

    hydrate().catch(() => {});
  }, []);

  const update = async (patch) => {
    const next = { ...settings, ...patch };

    if (patch.biometricsEnabled && !biometricSupported) {
      Alert.alert(t('security.biometricUnavailable'), t('security.biometricUnavailableMessage'));
      return;
    }

    if (patch.biometricsEnabled) {
      const verification = await verifyBiometric();
      if (!verification.success) {
        Alert.alert(t('security.verificationFailed'), t('security.verificationFailedMessage'));
        return;
      }
    }

    setSettings(next);
    await saveSecuritySettings(next);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>{t('security.title')}</Text>
        <View style={styles.placeholder} />
      </View>

      <View style={styles.card}>
        <ToggleRow
          label={t('security.biometricAuth')}
          value={settings.biometricsEnabled}
          onValueChange={(value) => update({ biometricsEnabled: value })}
          helper={t('security.biometricAuthHelper')}
        />
        <ToggleRow
          label={t('security.sessionProtection')}
          value={settings.sessionProtectionEnabled}
          onValueChange={(value) => update({ sessionProtectionEnabled: value })}
          helper={t('security.sessionProtectionHelper')}
        />
        <ToggleRow
          label={t('security.exportSafeguard')}
          value={settings.exportGuardEnabled}
          onValueChange={(value) => update({ exportGuardEnabled: value })}
          helper={t('security.exportSafeguardHelper')}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing.md,
    paddingTop: screenTopPadding + spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  title: {
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
  },
  placeholder: {
    width: 20,
  },
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f7',
    gap: spacing.sm,
  },
  rowTextWrap: {
    flex: 1,
    gap: spacing.xs,
  },
  rowLabel: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  rowHelper: {
    color: colors.subtext,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
});
