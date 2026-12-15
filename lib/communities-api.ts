import { AuthTokenError } from './auth-errors';

async function loadAccessToken(): Promise<string> {
  const { getAccessToken } = await import('./auth-client');
  return getAccessToken();
}

function getApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  if (typeof __DEV__ === 'undefined' || !__DEV__) return '';
  const Constants = require('expo-constants').default;
  const host = Constants?.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:3000`;
}

export type CommunityPresetColor =
  | 'mint'
  | 'sand'
  | 'blue'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'teal'
  | 'slate';
export type CommunityColor = CommunityPresetColor | `#${string}`;
export type CommunityMembershipStatus = 'member' | 'pending' | 'rejected' | 'none';
export type CommunityMemberRole = 'member' | 'moderator';

export type CommunityItem = {
  id: string;
  name: string;
  description: string;
  category: string;
  color: CommunityColor;
  photoUrl?: string;
  readOnly: boolean;
  membersCount: number;
  adminName: string;
  myStatus: CommunityMembershipStatus;
  myRole: CommunityMemberRole | null;
  decisionReason?: string;
  notificationsEnabled: boolean;
  unreadCount: number;
};

export type CommunityMessageItem = {
  id: string;
  communityId: string;
  senderName: string;
  senderRole: 'admin' | 'moderator' | 'member';
  avatarInitials: string;
  body: string;
  audioUrl?: string;
  audioDurationMs?: number;
  pinnedAt?: string | null;
  createdAt: string;
  timeLabel: string;
  isMe?: boolean;
  pending?: boolean;
};

export type ModeratorCommunityMember = {
  userId: string;
  displayName: string;
  status: CommunityMembershipStatus;
  role: CommunityMemberRole;
  createdAt: string;
};

export class CommunityApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export const communityPalette: Record<CommunityPresetColor, { lightBg: string; darkBg: string; accent: string }> = {
  mint: { lightBg: '#E4EFEA', darkBg: '#1C3530', accent: '#1F6E5D' },
  sand: { lightBg: '#F4EDE1', darkBg: '#362D20', accent: '#9B6B2F' },
  blue: { lightBg: '#E4ECF7', darkBg: '#1D2D44', accent: '#2D5F9A' },
  amber: { lightBg: '#FBF0D9', darkBg: '#3B2D16', accent: '#A86E14' },
  rose: { lightBg: '#FCE8EE', darkBg: '#3D1E28', accent: '#BE185D' },
  violet: { lightBg: '#EFEAFE', darkBg: '#2D214A', accent: '#6D28D9' },
  teal: { lightBg: '#E1F5F4', darkBg: '#163837', accent: '#0F766E' },
  slate: { lightBg: '#EAEEF3', darkBg: '#222A36', accent: '#475569' },
};

const HEX_COLOR_PATTERN = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/;

export function resolveCommunityPalette(color: string | undefined): {
  lightBg: string;
  darkBg: string;
  accent: string;
} {
  if (color && color in communityPalette) {
    return communityPalette[color as CommunityPresetColor];
  }
  const match = color ? HEX_COLOR_PATTERN.exec(color) : null;
  if (match) {
    const r = parseInt(match[1], 16);
    const g = parseInt(match[2], 16);
    const b = parseInt(match[3], 16);
    return {
      lightBg: `rgba(${r}, ${g}, ${b}, 0.16)`,
      darkBg: `rgba(${r}, ${g}, ${b}, 0.28)`,
      accent: color!,
    };
  }
  return communityPalette.mint;
}

function resolveCommunityMediaUrl(value: unknown): string | undefined {
  if (!value || typeof value !== 'string') return undefined;
  const apiUrl = getApiUrl();
  if (!apiUrl) return value;
  try {
    const url = new URL(value, apiUrl);
    return url.pathname.startsWith('/api/communities/') ? apiUrl + url.pathname + url.search : value;
  } catch {
    return value;
  }
}

function decorateCommunity(item: CommunityItem): CommunityItem {
  const photoUrl = resolveCommunityMediaUrl(item.photoUrl);
  return { ...item, photoUrl };
}

const CACHE_FILE = 'koinonia-communities-cache-v1.json';
let cacheWrite = Promise.resolve();

async function readCommunitiesCache(): Promise<CommunityItem[]> {
  try {
    const fs = await import('expo-file-system/legacy');
    if (!fs.documentDirectory) return [];
    const raw = await fs.readAsStringAsync(fs.documentDirectory + CACHE_FILE);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is CommunityItem =>
        typeof item?.id === 'string' && typeof item?.name === 'string')
      .map(decorateCommunity);
  } catch {
    return [];
  }
}

function saveCommunitiesCache(items: CommunityItem[], signal?: AbortSignal): Promise<void> {
  cacheWrite = cacheWrite.then(async () => {
    try {
      const fs = await import('expo-file-system/legacy');
      if (!fs.documentDirectory || signal?.aborted) return;
      await fs.writeAsStringAsync(fs.documentDirectory + CACHE_FILE, JSON.stringify(items));
    } catch {
      // Cache non bloquant en écriture.
    }
  });
  return cacheWrite;
}

async function optionalAuthHeaders(): Promise<Record<string, string>> {
  try {
    const token = await loadAccessToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function authedRequest<T>(path: string, options: RequestInit = {}, signal?: AbortSignal): Promise<T> {
  const apiUrl = getApiUrl();
  if (!apiUrl) throw new CommunityApiError('L’adresse de l’API n’est pas configurée.', 0);
  const controller = new AbortController();
  const abortForward = () => controller.abort();
  signal?.addEventListener('abort', abortForward, { once: true });
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const token = await loadAccessToken();
    const response = await fetch(`${apiUrl}${path}`, {
      ...options,
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Koinonia-Client': 'mobile',
        ...options.headers,
      },
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new CommunityApiError(
        typeof data?.error === 'string' ? data.error : 'Opération impossible sur les communautés.',
        response.status,
      );
    }
    return data as T;
  } catch (error) {
    if (error instanceof CommunityApiError || error instanceof AuthTokenError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new CommunityApiError('Délai d’attente dépassé pour le service des communautés.', 0);
    }
    throw new CommunityApiError('Impossible de joindre le service des communautés.', 0);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abortForward);
  }
}

export async function loadCommunities(signal?: AbortSignal): Promise<CommunityItem[]> {
  const apiUrl = getApiUrl();
  if (apiUrl) {
    try {
      const headers = await optionalAuthHeaders();
      const response = await fetch(`${apiUrl}/api/communities`, {
        signal,
        cache: 'no-store',
        credentials: 'omit',
        headers,
      });
      if (!response.ok) throw new Error('Catalogue communautés indisponible.');
      const raw = await response.json();
      if (!Array.isArray(raw)) throw new Error('Réponse communautés invalide.');
      const items = raw
        .filter((item): item is CommunityItem =>
          typeof item?.id === 'string' && typeof item?.name === 'string')
        .map(decorateCommunity);
      await saveCommunitiesCache(items, signal);
      return items;
    } catch {
      // Hors ligne : on affiche uniquement les dernières communautés synchronisées (zéro donnée de démo).
    }
  }
  return readCommunitiesCache();
}

export async function requestJoinCommunity(communityId: string): Promise<'pending' | 'member'> {
  const res = await authedRequest<{ status: 'pending' | 'member' }>(
    `/api/communities/${encodeURIComponent(communityId)}/join`,
    { method: 'POST' },
  );
  return res.status;
}

export async function leaveOrCancelCommunity(communityId: string): Promise<void> {
  await authedRequest<{ removed: boolean }>(
    `/api/communities/${encodeURIComponent(communityId)}/membership`,
    { method: 'DELETE' },
  );
}

export async function toggleCommunityNotifications(communityId: string, enabled: boolean): Promise<boolean> {
  const res = await authedRequest<{ enabled: boolean }>(
    `/api/communities/${encodeURIComponent(communityId)}/notifications`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    },
  );
  return res.enabled;
}

function decorateMessage(item: CommunityMessageItem): CommunityMessageItem {
  const audioUrl = resolveCommunityMediaUrl(item.audioUrl);
  return { ...item, ...(audioUrl ? { audioUrl } : {}) };
}

export async function getCommunityAuthHeaders(): Promise<Record<string, string>> {
  const token = await loadAccessToken();
  return { Authorization: `Bearer ${token}` };
}

export function mergeCommunityMessages(
  current: CommunityMessageItem[],
  incoming: CommunityMessageItem[],
): CommunityMessageItem[] {
  const optimistic = current.filter(m => m.pending);
  if (!optimistic.length) return incoming;
  return [...incoming, ...optimistic];
}

export async function fetchCommunityMessages(communityId: string, signal?: AbortSignal): Promise<CommunityMessageItem[]> {
  const data = await authedRequest<CommunityMessageItem[]>(
    `/api/communities/${encodeURIComponent(communityId)}/messages`,
    {},
    signal,
  );
  return Array.isArray(data) ? data.map(decorateMessage) : [];
}

export async function sendCommunityMessage(communityId: string, body: string): Promise<CommunityMessageItem> {
  const res = await authedRequest<{ item: CommunityMessageItem }>(
    `/api/communities/${encodeURIComponent(communityId)}/messages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    },
  );
  return decorateMessage(res.item);
}

function normalizeUploadUri(uri: string): string {
  const trimmed = uri.trim();
  if (!trimmed) return trimmed;
  if (/^(file|content|blob|data|https?):/i.test(trimmed)) return trimmed;
  return trimmed.startsWith('/') ? `file://${trimmed}` : `file:///${trimmed}`;
}

function voiceAudioMeta(uri: string): { ext: string; mime: string } {
  const rawExt = uri.split('?')[0].split('.').pop()?.toLowerCase() || '';
  const ext = ['m4a', 'mp4', 'aac', 'mp3', 'ogg', 'webm', '3gp', 'caf'].includes(rawExt) ? rawExt : 'm4a';
  const mime = ext === 'aac'
    ? 'audio/aac'
    : ext === 'mp3'
      ? 'audio/mpeg'
      : ext === 'ogg'
        ? 'audio/ogg'
        : ext === 'webm'
          ? 'audio/webm'
          : 'audio/mp4';
  return { ext, mime };
}

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export async function sendCommunityVoiceMessage(
  communityId: string,
  uri: string,
  durationMs: number,
  caption?: string,
): Promise<CommunityMessageItem> {
  const normalizedUri = normalizeUploadUri(uri);
  if (!normalizedUri) {
    throw new CommunityApiError('Fichier audio introuvable.', 400);
  }
  const { ext, mime } = voiceAudioMeta(normalizedUri);
  const parameters: Record<string, string> = {
    durationMs: String(Math.max(0, Math.round(durationMs))),
  };
  if (caption?.trim()) parameters.caption = caption.trim();

  const path = `/api/communities/${encodeURIComponent(communityId)}/voice`;
  const fs = await import('expo-file-system/legacy').catch(() => null);
  if (fs && typeof fs.uploadAsync === 'function') {
    const apiUrl = getApiUrl();
    if (!apiUrl) throw new CommunityApiError('L’adresse de l’API n’est pas configurée.', 0);
    const token = await loadAccessToken();
    const uploadType = fs.FileSystemUploadType?.MULTIPART ?? 1;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const uploadPromise = fs.uploadAsync(`${apiUrl}${path}`, normalizedUri, {
        httpMethod: 'POST',
        uploadType,
        fieldName: 'audio',
        mimeType: mime,
        parameters,
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Koinonia-Client': 'mobile',
        },
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new CommunityApiError('Délai d’attente dépassé lors de l’envoi du message vocal.', 0));
        }, 60000);
      });
      const res = await Promise.race([uploadPromise, timeoutPromise]);
      const data = parseJsonObject(res.body);
      if (res.status < 200 || res.status >= 300) {
        throw new CommunityApiError(
          typeof data?.error === 'string' ? data.error : 'Envoi du message vocal impossible.',
          res.status,
        );
      }
      if (!data?.item) {
        throw new CommunityApiError('Réponse invalide lors de l’envoi du message vocal.', res.status);
      }
      return decorateMessage(data.item as CommunityMessageItem);
    } catch (error) {
      if (error instanceof CommunityApiError || error instanceof AuthTokenError) throw error;
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('does not exist') || msg.includes('enoent') || msg.includes('not found')) {
        throw new CommunityApiError('Fichier audio introuvable sur l’appareil.', 0);
      }
      throw new CommunityApiError('Impossible de joindre le service des communautés.', 0);
    } finally {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    }
  }

  // Repli Web : Expo Fetch requiert un véritable Blob (et refuse les objets { uri }).
  const audioResponse = await fetch(normalizedUri).catch(() => null);
  if (!audioResponse?.ok) {
    throw new CommunityApiError('Impossible de lire le fichier audio enregistré.', 0);
  }
  const blob = await audioResponse.blob();
  const form = new FormData();
  form.append('audio', blob, `vocal.${ext}`);
  form.append('durationMs', parameters.durationMs);
  if (parameters.caption) form.append('caption', parameters.caption);

  const res = await authedRequest<{ item: CommunityMessageItem }>(
    path,
    { method: 'POST', body: form },
  );
  return decorateMessage(res.item);
}

export async function deleteCommunityMessage(communityId: string, messageId: string): Promise<void> {
  await authedRequest<{ deleted: boolean }>(
    `/api/communities/${encodeURIComponent(communityId)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' },
  );
}

export async function pinCommunityMessage(
  communityId: string,
  messageId: string,
  pinned: boolean,
): Promise<CommunityMessageItem> {
  const res = await authedRequest<{ item: CommunityMessageItem }>(
    `/api/communities/${encodeURIComponent(communityId)}/messages/${encodeURIComponent(messageId)}/pin`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned }),
    },
  );
  return decorateMessage(res.item);
}

export async function fetchCommunityMembersForModerator(
  communityId: string,
  signal?: AbortSignal,
): Promise<{ readOnly: boolean; members: ModeratorCommunityMember[] }> {
  return authedRequest<{ readOnly: boolean; members: ModeratorCommunityMember[] }>(
    `/api/communities/${encodeURIComponent(communityId)}/members`,
    {},
    signal,
  );
}

export async function moderateCommunityMember(
  communityId: string,
  targetUserId: string,
  status: 'member' | 'rejected' | 'suspended',
  reason = '',
): Promise<ModeratorCommunityMember> {
  const res = await authedRequest<{ item: ModeratorCommunityMember }>(
    `/api/communities/${encodeURIComponent(communityId)}/members/${encodeURIComponent(targetUserId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, reason }),
    },
  );
  return res.item;
}

export async function setCommunityReadOnly(communityId: string, readOnly: boolean): Promise<boolean> {
  const res = await authedRequest<{ readOnly: boolean }>(
    `/api/communities/${encodeURIComponent(communityId)}/settings`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ readOnly }),
    },
  );
  return res.readOnly;
}
