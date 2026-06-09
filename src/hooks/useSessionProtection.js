import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { loadSecuritySettings } from '../services/security';

const SESSION_TIMEOUT_MS = 5 * 60 * 1000;

export function useSessionProtection() {
  const lastBackgroundAt = useRef(null);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextState) => {
      if (nextState === 'background') {
        lastBackgroundAt.current = Date.now();
        return;
      }

      if (nextState === 'active' && lastBackgroundAt.current) {
        const elapsed = Date.now() - lastBackgroundAt.current;
        if (elapsed >= SESSION_TIMEOUT_MS) {
          const settings = await loadSecuritySettings();
          if (!settings.sessionProtectionEnabled) return;
          const enrolled = await LocalAuthentication.isEnrolledAsync();
          if (enrolled) {
            await LocalAuthentication.authenticateAsync({
              promptMessage: 'Unlock session',
              fallbackLabel: 'Use device passcode',
            });
          }
        }
      }
    });

    return () => subscription.remove();
  }, []);
}
