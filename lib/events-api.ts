import { getDateLocale, getActiveLocale } from './i18n';

function getApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  if (typeof __DEV__ === 'undefined' || !__DEV__) return '';
  const Constants = require('expo-constants').default;
  const host = Constants?.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:3000`;
}

export type MobileEventItem = {
  id: string;
  title: string;
  description: string;
  eventDate: string;
  eventTime: string;
  location: string;
  featured: boolean;
  imageUrl?: string;
};

const CACHE_FILE = 'koinonia-published-events-v1.json';
let cacheWrite = Promise.resolve();

function resolveEventImageUrl(value: unknown): string | undefined {
  if (!value || typeof value !== 'string') return undefined;
  const apiUrl = getApiUrl();
  if (!apiUrl) return value;
  try {
    const url = new URL(value, apiUrl);
    return url.pathname.startsWith('/api/events/') ? apiUrl + url.pathname + url.search : value;
  } catch {
    return value;
  }
}

function decorateEvent(item: MobileEventItem): MobileEventItem {
  return {
    ...item,
    featured: Boolean(item.featured),
    imageUrl: resolveEventImageUrl(item.imageUrl),
  };
}

async function readEventsCache(): Promise<MobileEventItem[]> {
  try {
    const fs = await import('expo-file-system/legacy');
    if (!fs.documentDirectory) return [];
    const raw = await fs.readAsStringAsync(fs.documentDirectory + CACHE_FILE);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is MobileEventItem =>
        typeof item?.id === 'string' && typeof item?.title === 'string' && typeof item?.eventDate === 'string')
      .map(decorateEvent);
  } catch {
    return [];
  }
}

function saveEventsCache(items: MobileEventItem[], signal?: AbortSignal): Promise<void> {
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

export async function loadEvents(signal?: AbortSignal): Promise<MobileEventItem[]> {
  const apiUrl = getApiUrl();
  if (apiUrl) {
    try {
      const response = await fetch(`${apiUrl}/api/events`, {
        signal,
        cache: 'no-store',
        credentials: 'omit',
      });
      if (!response.ok) throw new Error('Événements indisponibles.');
      const raw = await response.json();
      if (!Array.isArray(raw)) throw new Error('Réponse événements invalide.');
      const items = raw
        .filter((item): item is MobileEventItem =>
          typeof item?.id === 'string' && typeof item?.title === 'string' && typeof item?.eventDate === 'string')
        .map(decorateEvent);
      await saveEventsCache(items, signal);
      return items;
    } catch {
      // Hors ligne : affiche uniquement les derniers événements synchronisés (zéro donnée de démo).
    }
  }
  return readEventsCache();
}

export function formatEventShortDate(dateIso: string): string {
  const date = new Date(`${dateIso}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateIso;
  return new Intl.DateTimeFormat(getDateLocale(getActiveLocale()), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

export function formatEventLongDate(dateIso: string): string {
  const date = new Date(`${dateIso}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateIso;
  return new Intl.DateTimeFormat(getDateLocale(getActiveLocale()), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}
