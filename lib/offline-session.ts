import type { AccountProfile } from './account-api';

const OFFLINE_SESSION_KEY = 'koinonia_offline_session_v1';
const memoryFallback = new Map<string, string>();

let secureStoreModule: typeof import('expo-secure-store') | null | undefined;

async function getSecureStore() {
  if (secureStoreModule === undefined) {
    try {
      secureStoreModule = await import('expo-secure-store');
    } catch {
      secureStoreModule = null;
    }
  }
  return secureStoreModule;
}

export type OfflineSessionUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
};

export type OfflineSessionSnapshot = {
  user: OfflineSessionUser;
  profile: AccountProfile;
  savedAt: string;
};

async function readRaw(key: string): Promise<string | null> {
  try {
    const ss = await getSecureStore();
    if (ss) {
      const value = await ss.getItemAsync(key);
      if (value !== null) return value;
    }
    return memoryFallback.get(key) ?? null;
  } catch {
    return memoryFallback.get(key) ?? null;
  }
}

async function writeRaw(key: string, value: string): Promise<void> {
  memoryFallback.set(key, value);
  try {
    const ss = await getSecureStore();
    if (ss) {
      await ss.setItemAsync(key, value);
    }
  } catch {
    // Le repli mémoire reste disponible pour la session courante.
  }
}

async function deleteRaw(key: string): Promise<void> {
  memoryFallback.delete(key);
  try {
    const ss = await getSecureStore();
    if (ss) {
      await ss.deleteItemAsync(key);
    }
  } catch {
    // Le repli mémoire est déjà effacé.
  }
}

export async function saveOfflineSession(snapshot: OfflineSessionSnapshot): Promise<void> {
  if (!snapshot.user.id) return;
  await writeRaw(OFFLINE_SESSION_KEY, JSON.stringify(snapshot));
}

export async function loadOfflineSession(): Promise<OfflineSessionSnapshot | null> {
  const raw = await readRaw(OFFLINE_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OfflineSessionSnapshot>;
    if (!parsed?.user?.id || !parsed?.profile) return null;
    return parsed as OfflineSessionSnapshot;
  } catch {
    return null;
  }
}

export async function clearOfflineSession(): Promise<void> {
  await deleteRaw(OFFLINE_SESSION_KEY);
}

/**
 * Distingue une session réellement révoquée/expirée (401) d'une simple coupure
 * réseau ou d'une indisponibilité temporaire du serveur (503 / offline).
 */
export function isUnauthorizedSessionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { status?: unknown; code?: unknown; message?: unknown };
  if (candidate.status === 401) return true;
  if (candidate.code === 'UNAUTHORIZED' || candidate.code === 'INVALID_SESSION') return true;
  if (typeof candidate.message === 'string') {
    const lower = candidate.message.toLowerCase();
    return lower.includes('session a expiré') || lower.includes('reconnectez-vous');
  }
  return false;
}
