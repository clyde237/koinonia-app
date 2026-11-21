import { allBreakfasts, dailyFeaturedBreakfast, type BreakfastItem } from '../data/breakfasts';

function getApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  if (typeof __DEV__ === 'undefined' || !__DEV__) return '';
  const Constants = require('expo-constants').default;
  const host = Constants?.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:3000`;
}

type Catalogue = { daily: BreakfastItem; items: BreakfastItem[] };
type CatalogueItem = Omit<BreakfastItem, 'image'>;
export type DownloadFormat = 'video' | 'audio' | 'pdf';

const formats = {
  video: { extension: 'mp4', mimeType: 'video/mp4', url: 'videoUrl' },
  audio: { extension: 'mp3', mimeType: 'audio/mpeg', url: 'audioUrl' },
  pdf: { extension: 'pdf', mimeType: 'application/pdf', url: 'pdfUrl' },
} as const;

export const offlineBreakfastCatalogue: Catalogue = {
  daily: dailyFeaturedBreakfast,
  items: allBreakfasts,
};

function decorateItem(item: CatalogueItem): BreakfastItem {
  const image = allBreakfasts.find(local => local.id === item.id)?.image ?? dailyFeaturedBreakfast.image;
  return { ...item, image };
}

export function hasBreakfastVideo(item: BreakfastItem): boolean {
  return !!(item.videoUrl || item.localVideoUri);
}

export function formatBreakfastShare(item: BreakfastItem): string {
  return [`« ${item.title} »`, item.scriptureRef, item.summary, 'Koinonia · Méditation matinale quotidienne']
    .filter(Boolean).join('\n\n');
}

async function getSavedVideoBreakfasts(): Promise<BreakfastItem[]> {
  try {
    const fs = await import('expo-file-system/legacy');
    const directory = fs.documentDirectory;
    if (!directory) return [];
    const entries = await fs.readDirectoryAsync(directory);
    const items = await Promise.all(entries
      .filter(name => name.startsWith('koinonia-') && name.endsWith('-video.mp4.json'))
      .map(async name => {
        try {
          const item = JSON.parse(await fs.readAsStringAsync(directory + name)) as CatalogueItem;
          if (item.format !== 'video' || typeof item.id !== 'string' || name !== filename(item.id, 'video') + '.json') {
            return undefined;
          }
          const localVideoUri = await getDownloadedBreakfastUri(item.id, 'video');
          return localVideoUri ? { ...decorateItem(item), localVideoUri } : undefined;
        } catch {
          return undefined;
        }
      }));
    return items.filter(item => item !== undefined);
  } catch {
    return [];
  }
}

export async function loadBreakfastCatalogue(signal: AbortSignal): Promise<Catalogue> {
  const apiUrl = getApiUrl();
  let catalogue = offlineBreakfastCatalogue;
  if (apiUrl) {
    const request = async <T>(endpoint: string): Promise<T> => {
      const response = await fetch(`${apiUrl}/api/breakfasts${endpoint}`, { signal });
      if (!response.ok) throw new Error('Le catalogue est indisponible.');
      return response.json();
    };
    try {
      const [daily, items] = await Promise.all([request<CatalogueItem>('/today'), request<CatalogueItem[]>('')]);
      const remoteItems = new Map(items.map(item => [item.id, decorateItem(item)]));
      const featured = decorateItem(daily);
      remoteItems.set(featured.id, featured);
      catalogue = {
        daily: featured,
        items: [...remoteItems.values(), ...allBreakfasts.filter(item => !remoteItems.has(item.id))],
      };
    } catch {
      // Les méditations intégrées restent lisibles en cas de réseau indisponible.
    }
  }
  const savedVideos = await getSavedVideoBreakfasts();
  const withLocalVideo = async (item: BreakfastItem) => ({
    ...item,
    localVideoUri: await getDownloadedBreakfastUri(item.id, 'video'),
  });
  const items = await Promise.all(catalogue.items.map(withLocalVideo));
  const featured = items.find(item => item.id === catalogue.daily.id) ?? catalogue.daily;
  const knownIds = new Set(items.map(item => item.id));
  const offlineVideos = savedVideos.filter(item => !knownIds.has(item.id));
  return { daily: featured, items: [...offlineVideos, ...items] };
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
    if (type === 'video' && item.format === 'video') {
      const { image, localVideoUri, videoUrl, audioUrl, pdfUrl, ...metadata } = item;
      await fs.writeAsStringAsync(uri + '.json', JSON.stringify(metadata));
    }
    await fs.moveAsync({ from: temporaryUri, to: uri });
    return uri;
  } catch {
    throw new Error('Téléchargement interrompu. Vérifiez votre connexion et réessayez.');
  } finally {
    await fs.deleteAsync(temporaryUri, { idempotent: true }).catch(() => {});
  }
}
