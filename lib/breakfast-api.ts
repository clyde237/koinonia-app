import type { BreakfastItem } from '../data/breakfasts';

function getApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  if (typeof __DEV__ === 'undefined' || !__DEV__) return '';
  const Constants = require('expo-constants').default;
  const host = Constants?.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:3000`;
}

export type Catalogue = { daily?: BreakfastItem; items: BreakfastItem[] };
type CatalogueItem = Omit<BreakfastItem, 'image' | 'readingImage'>;
type RawCatalogueCache = { daily?: CatalogueItem; items: CatalogueItem[] };
export type DownloadFormat = 'video' | 'audio' | 'pdf';
export const breakfastLoadingLabel = 'Chargement du Breakfast…';

const CACHE_FILE = 'koinonia-published-breakfasts-v2.json';

const formats = {
  video: { extension: 'mp4', mimeType: 'video/mp4', url: 'videoUrl' },
  audio: { extension: 'mp3', mimeType: 'audio/mpeg', url: 'audioUrl' },
  pdf: { extension: 'pdf', mimeType: 'application/pdf', url: 'pdfUrl' },
} as const;

export const emptyBreakfastCatalogue: Catalogue = {
  daily: undefined,
  items: [],
};

function resolveMediaUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const apiUrl = getApiUrl();
  if (!apiUrl) return value;
  const url = new URL(value, apiUrl);
  // Les médias de cette API suivent la même adresse réseau que le catalogue.
  return url.pathname.startsWith('/api/breakfasts/') ? apiUrl + url.pathname + url.search : value;
}

function decorateItem(item: CatalogueItem): BreakfastItem {
  const thumbnailUrl = resolveMediaUrl(item.thumbnailUrl);
  const coverUrl = resolveMediaUrl(item.coverUrl);
  const imageUrl = item.format === 'text' ? coverUrl : thumbnailUrl;
  const image = imageUrl ? { uri: imageUrl } : undefined;
  const readingUrl = coverUrl ?? thumbnailUrl;
  const readingImage = readingUrl ? { uri: readingUrl } : undefined;
  return {
    ...item,
    tags: Array.isArray(item.tags) ? item.tags : [],
    image,
    readingImage,
    thumbnailUrl,
    coverUrl,
    videoUrl: resolveMediaUrl(item.videoUrl),
    audioUrl: resolveMediaUrl(item.audioUrl),
    pdfUrl: resolveMediaUrl(item.pdfUrl),
  };
}

export function compareBreakfastItemsNewestFirst(a: BreakfastItem, b: BreakfastItem): number {
  const dateDiff = (b.publishedOn ?? '').localeCompare(a.publishedOn ?? '');
  if (dateDiff !== 0) return dateDiff;

  const timeA = a.publishTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.publishTime) ? a.publishTime : '06:00';
  const timeB = b.publishTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.publishTime) ? b.publishTime : '06:00';
  if (timeA !== timeB) return timeB.localeCompare(timeA);

  const stampA = Date.parse(a.updatedAt ?? '');
  const stampB = Date.parse(b.updatedAt ?? '');
  const safeA = Number.isFinite(stampA) ? stampA : 0;
  const safeB = Number.isFinite(stampB) ? stampB : 0;
  return safeB - safeA;
}

export function getBreakfastArchive(items: BreakfastItem[], featuredId?: string): BreakfastItem[] {
  return featuredId ? items.filter(item => item.id !== featuredId) : items;
}

export function resolveActiveVideoBreakfast(
  items: BreakfastItem[],
  dailyBreakfast?: BreakfastItem,
  watchingId?: string,
): BreakfastItem | undefined {
  if (watchingId) {
    const selected = items.find(item => item.id === watchingId && hasBreakfastVideo(item));
    if (selected) return selected;
  }
  if (hasBreakfastVideo(dailyBreakfast)) return dailyBreakfast;
  return items.find(hasBreakfastVideo) ?? dailyBreakfast;
}

export function hasBreakfastVideo(item: BreakfastItem | undefined): boolean {
  return !!(item && (item.videoUrl || item.localVideoUri));
}

export function formatBreakfastShare(item: BreakfastItem): string {
  const reference = item.scriptureRef?.trim();
  const header = reference
    ? `*Mon breakfast🥐 de ce matin⏰ ${reference}*`
    : '*Mon breakfast🥐 de ce matin⏰*';
  const body = item.summary?.trim() || item.text?.trim() || item.title?.trim() || '';
  return body ? `${header}\n\n${body}` : header;
}

async function readCatalogueCache(): Promise<Catalogue> {
  try {
    const fs = await import('expo-file-system/legacy');
    if (!fs.documentDirectory) return emptyBreakfastCatalogue;
    const raw = await fs.readAsStringAsync(fs.documentDirectory + CACHE_FILE);
    const parsed = JSON.parse(raw) as RawCatalogueCache;
    if (!parsed || !Array.isArray(parsed.items)) return emptyBreakfastCatalogue;
    const items = parsed.items
      .filter(item => typeof item?.id === 'string' && typeof item?.title === 'string')
      .map(decorateItem)
      .sort(compareBreakfastItemsNewestFirst);
    const cachedDaily = items.find(item => item.id === parsed.daily?.id);
    const daily = cachedDaily && (!items[0] || compareBreakfastItemsNewestFirst(cachedDaily, items[0]) <= 0)
      ? cachedDaily
      : items[0];
    return { daily, items };
  } catch {
    return emptyBreakfastCatalogue;
  }
}

let catalogueCacheWrite = Promise.resolve();

function saveCatalogueCache(cache: RawCatalogueCache, signal: AbortSignal): Promise<void> {
  catalogueCacheWrite = catalogueCacheWrite.then(async () => {
    try {
      const fs = await import('expo-file-system/legacy');
      if (!fs.documentDirectory || signal.aborted) return;
      await fs.writeAsStringAsync(fs.documentDirectory + CACHE_FILE, JSON.stringify(cache));
    } catch {
      // Le catalogue reste disponible même si le cache n’est pas accessible.
    }
  });
  return catalogueCacheWrite;
}

async function withDownloads(catalogue: Catalogue): Promise<Catalogue> {
  const items = await Promise.all(catalogue.items.map(async item => ({
    ...item,
    localVideoUri: await getDownloadedBreakfastUri(item.id, 'video'),
  })));
  return { daily: items.find(item => item.id === catalogue.daily?.id) ?? items[0], items };
}

// Plafond inférieur au max 32 bits de setTimeout (~24,8 jours) pour supporter les programmations sur 1 mois+.
const MAX_REFRESH_TIMER_MS = 6 * 60 * 60 * 1000;
let nextScheduledAtMs: number | undefined;

export function getNextBreakfastRefreshDelayMs(now = Date.now()): number | undefined {
  if (nextScheduledAtMs === undefined) return undefined;
  return Math.min(Math.max(nextScheduledAtMs - now + 1000, 1000), MAX_REFRESH_TIMER_MS);
}

export async function loadBreakfastCatalogue(signal: AbortSignal): Promise<Catalogue> {
  const apiUrl = getApiUrl();
  if (apiUrl) {
    try {
      const [listRes, todayRes] = await Promise.all([
        fetch(`${apiUrl}/api/breakfasts`, { signal, cache: 'no-store' }),
        fetch(`${apiUrl}/api/breakfasts/today`, { signal, cache: 'no-store' }).catch(() => undefined),
      ]);
      if (!listRes.ok) throw new Error('Le catalogue est indisponible.');
      const nextHeader = typeof listRes.headers?.get === 'function'
        ? listRes.headers.get('x-next-breakfast-at')
        : null;
      const parsedNext = nextHeader ? Date.parse(nextHeader) : NaN;
      nextScheduledAtMs = Number.isFinite(parsedNext) && parsedNext > Date.now()
        ? parsedNext
        : undefined;
      const rawItems = await listRes.json();
      if (!Array.isArray(rawItems)) throw new Error('Le catalogue reçu est invalide.');
      const items = rawItems.filter((item): item is CatalogueItem =>
        typeof item?.id === 'string' && typeof item?.title === 'string');
      const today = todayRes?.ok ? await todayRes.json().catch(() => undefined) : undefined;
      const catalogue = items
        .map(decorateItem)
        .sort(compareBreakfastItemsNewestFirst);
      const dailyCandidate = catalogue.find(item => item.id === today?.id);
      const dailyItem = dailyCandidate && (!catalogue[0] || compareBreakfastItemsNewestFirst(dailyCandidate, catalogue[0]) <= 0)
        ? dailyCandidate
        : catalogue[0];
      const rawDaily = items.find(item => item.id === dailyItem?.id) ?? items[0];
      await saveCatalogueCache({ daily: rawDaily, items }, signal);
      return withDownloads({ daily: dailyItem, items: catalogue });
    } catch {
      // En l’absence de réseau, seules les dernières publications synchronisées sont visibles.
    }
  }
  return withDownloads(await readCatalogueCache());
}

function filename(id: string, type: DownloadFormat) {
  return `koinonia-${encodeURIComponent(id)}-${type}.${formats[type].extension}`;
}

export async function getDownloadedBreakfastUri(id: string, type: DownloadFormat): Promise<string | undefined> {
  try {
    const fs = await import('expo-file-system/legacy');
    if (!fs.documentDirectory) return undefined;
    const uri = fs.documentDirectory + filename(id, type);
    const info = await fs.getInfoAsync(uri);
    return info.exists && !info.isDirectory && info.size > 0 ? uri : undefined;
  } catch {
    return undefined;
  }
}

const downloads = new Map<string, Promise<string>>();

export function downloadBreakfast(item: BreakfastItem, type: DownloadFormat): Promise<string> {
  const key = filename(item.id, type);
  const existing = downloads.get(key);
  if (existing) return existing;
  const task = saveBreakfast(item, type, key).finally(() => downloads.delete(key));
  downloads.set(key, task);
  return task;
}

async function saveBreakfast(item: BreakfastItem, type: DownloadFormat, name: string): Promise<string> {
  const existingUri = await getDownloadedBreakfastUri(item.id, type);
  if (existingUri) return existingUri;
  const apiUrl = getApiUrl();
  if (!apiUrl || !item[formats[type].url]) throw new Error('Ce format est indisponible pour ce Breakfast.');

  const fs = await import('expo-file-system/legacy');
  if (!fs.documentDirectory) throw new Error('Le stockage est indisponible sur cet appareil.');
  const uri = fs.documentDirectory + name;
  const temporaryUri = uri + '.part';
  const downloadUrl = `${apiUrl}/api/breakfasts/${encodeURIComponent(item.id)}/download/${type}`;

  try {
    const response = await fs.downloadAsync(downloadUrl, temporaryUri);
    const headers = new Headers(response.headers);
    const contentType = headers.get('content-type')?.split(';')[0].trim();
    const expectedLength = Number(headers.get('content-length'));
    const file = await fs.getInfoAsync(temporaryUri);
    if (response.status !== 200 || contentType !== formats[type].mimeType ||
        !file.exists || file.isDirectory || file.size === 0 || (expectedLength > 0 && file.size !== expectedLength)) {
      throw new Error('Fichier indisponible ou incomplet.');
    }
    await fs.moveAsync({ from: temporaryUri, to: uri });
    return uri;
  } catch {
    throw new Error('Téléchargement interrompu. Vérifiez votre connexion et réessayez.');
  } finally {
    await fs.deleteAsync(temporaryUri, { idempotent: true }).catch(() => {});
  }
}
