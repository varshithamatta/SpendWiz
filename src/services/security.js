import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';

const SETTINGS_KEY = 'security:settings';

export async function loadSecuritySettings() {
  const raw = await SecureStore.getItemAsync(SETTINGS_KEY);
  if (!raw) {
    return {
      biometricsEnabled: true,
      sessionProtectionEnabled: true,
      exportGuardEnabled: true,
    };
  }

  try {
    return JSON.parse(raw);
  } catch (_error) {
    return {
      biometricsEnabled: true,
      sessionProtectionEnabled: true,
      exportGuardEnabled: true,
    };
  }
}

export async function saveSecuritySettings(settings) {
  await SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(settings));
}

export async function checkBiometricAvailability() {
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  return hasHardware && enrolled;
}

export async function verifyBiometric() {
  return LocalAuthentication.authenticateAsync({
    promptMessage: 'Verify identity',
    fallbackLabel: 'Use device passcode',
  });
}
