import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import * as FileSystem from 'expo-file-system';
import { loadSecuritySettings } from './security';

function validateUserId(userId) {
  const value = String(userId || '').trim();
  if (!value) throw new Error('Missing user id.');
  return value;
}

function buildPayload({ items, budgetCategories, goals, createdAt }) {
  return JSON.stringify({
    version: 1,
    createdAt: createdAt || new Date().toISOString(),
    items: Array.isArray(items) ? items : [],
    budgetCategories: Array.isArray(budgetCategories) ? budgetCategories : [],
    goals: Array.isArray(goals) ? goals : [],
  });
}

async function requireBiometricIfAvailable() {
  const settings = await loadSecuritySettings();
  if (!settings.exportGuardEnabled) return { success: true };
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  if (!enrolled) return { success: true };

  return LocalAuthentication.authenticateAsync({
    promptMessage: 'Confirm identity',
    fallbackLabel: 'Use device passcode',
  });
}

export async function runEncryptedBackup({ userId, items, budgetCategories, goals }) {
  const safeUserId = validateUserId(userId);
  const authResult = await requireBiometricIfAvailable();
  if (!authResult.success) {
    return { ok: false, reason: 'auth_failed' };
  }

  const payload = buildPayload({ items, budgetCategories, goals });
  await SecureStore.setItemAsync(`backup:${safeUserId}`, payload, {
    requireAuthentication: true,
  });

  return { ok: true };
}

export async function readEncryptedBackup(userId) {
  const safeUserId = validateUserId(userId);
  const raw = await SecureStore.getItemAsync(`backup:${safeUserId}`, { requireAuthentication: true });
  if (!raw) return null;

  try {
    return JSON.parse(raw);
  } catch (_error) {
    return null;
  }
}

export async function exportFinanceData({ userId, items, budgetCategories, goals }) {
  const safeUserId = validateUserId(userId);
  const authResult = await requireBiometricIfAvailable();
  if (!authResult.success) {
    return { ok: false, reason: 'auth_failed' };
  }

  const filename = `finance-export-${safeUserId}-${Date.now()}.json`;
  const path = `${FileSystem.documentDirectory}${filename}`;
  const payload = buildPayload({ items, budgetCategories, goals });
  await FileSystem.writeAsStringAsync(path, payload, { encoding: FileSystem.EncodingType.UTF8 });

  return { ok: true, filename };
}
