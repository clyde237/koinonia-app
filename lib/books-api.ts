export type BookCategory = {
  id: string;
  name: string;
  slug: string;
};

export type BookAccessType = 'free' | 'paid';

export type MobileBookItem = {
  id: string;
  title: string;
  author: string;
  description: string;
  accessType: BookAccessType;
  priceFcfa: number;
  unlocked: boolean;
  canReadAudio: boolean;
  canDownload: boolean;
  hasPdf: boolean;
  hasCover: boolean;
  coverUrl?: string;
  pageCount: number;
  categories: BookCategory[];
  createdAt: string;
  updatedAt: string;
  downloadedUri?: string;
};

export type MobileBookContent = {
  bookId: string;
  unlocked: boolean;
  canReadAudio: boolean;
  canDownload: boolean;
  pageCount: number;
  previewOnly: boolean;
  pages: string[];
};

const CATALOG_CACHE_FILE = 'koinonia-library-catalog-v1.json';

function getApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  if (typeof __DEV__ === 'undefined' || !__DEV__) return '';
  const Constants = require('expo-constants').default;
  const host = Constants?.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:3000`;
}

async function optionalAccessToken(): Promise<string | undefined> {
  try {
    const { getAccessToken } = await import('./auth-client');
    const token = await getAccessToken();
    return token || undefined;
  } catch {
    return undefined;
  }
}

export function resolveBookCoverUrl(value: unknown): string | undefined {
  if (!value || typeof value !== 'string') return undefined;
  const apiUrl = getApiUrl();
  if (!apiUrl) return value;
  try {
    const url = new URL(value, apiUrl);
    return url.pathname.startsWith('/api/library/') ? apiUrl + url.pathname + url.search : value;
  } catch {
    return value;
  }
}

export function bookDownloadApiUrl(bookId: string): string {
  const apiUrl = getApiUrl();
  if (!apiUrl) throw new Error('Adresse du service indisponible.');
  return `${apiUrl}/api/library/books/${encodeURIComponent(bookId)}/download`;
}

/** La lecture audio vocale est réservée exclusivement aux livres payants déjà débloqués. */
export function canUseAudioMode(book: Pick<MobileBookItem, 'accessType' | 'unlocked' | 'pageCount'>): boolean {
  return book.accessType === 'paid' && book.unlocked && book.pageCount > 0;
}

/** Le téléchargement hors ligne est disponible uniquement pour les livres gratuits ou payés. */
export function canDownloadBook(book: Pick<MobileBookItem, 'hasPdf' | 'unlocked'>): boolean {
  return Boolean(book.hasPdf && book.unlocked);
}

export function filterBooksCatalogue(
  books: MobileBookItem[],
  options: {
    search?: string;
    accessFilter?: 'all' | 'free' | 'paid' | 'downloaded';
    categorySlug?: string;
  },
): MobileBookItem[] {
  const q = (options.search ?? '').trim().toLowerCase();
  const accessFilter = options.accessFilter ?? 'all';
  const categorySlug = options.categorySlug || '';

  return books.filter(book => {
    if (accessFilter === 'free' && book.accessType !== 'free') return false;
    if (accessFilter === 'paid' && book.accessType !== 'paid') return false;
    if (accessFilter === 'downloaded' && !book.downloadedUri) return false;
    if (categorySlug && !book.categories.some(c => c.slug === categorySlug)) return false;
    if (!q) return true;
    const hay = [
      book.title,
      book.author,
      book.description,
      ...book.categories.map(c => c.name),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

function decorateBook(item: MobileBookItem): MobileBookItem {
  return {
    ...item,
    canReadAudio: canUseAudioMode(item),
    canDownload: canDownloadBook(item),
    coverUrl: resolveBookCoverUrl(item.coverUrl),
  };
}

async function readJsonCache<T>(filename: string): Promise<T | null> {
  try {
    const fs = await import('expo-file-system/legacy');
    if (!fs.documentDirectory) return null;
    const raw = await fs.readAsStringAsync(fs.documentDirectory + filename);
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeJsonCache(filename: string, payload: unknown): Promise<void> {
  try {
    const fs = await import('expo-file-system/legacy');
    if (!fs.documentDirectory) return;
    await fs.writeAsStringAsync(fs.documentDirectory + filename, JSON.stringify(payload));
  } catch {
    // Le cache hors ligne ne bloque jamais l'affichage.
  }
}

async function attachLocalDownloadUris(books: MobileBookItem[]): Promise<MobileBookItem[]> {
  try {
    const { getDownloadedBookUri } = await import('./book-device-downloads');
    return Promise.all(
      books.map(async book => {
        if (!book.unlocked) return { ...book, downloadedUri: undefined };
        const uri = await getDownloadedBookUri(book.id);
        return { ...book, downloadedUri: uri };
      }),
    );
  } catch {
    return books;
  }
}

export async function loadBooksCatalogue(signal?: AbortSignal): Promise<MobileBookItem[]> {
  const apiUrl = getApiUrl();
  if (apiUrl) {
    try {
      const token = await optionalAccessToken();
      const response = await fetch(`${apiUrl}/api/library/books`, {
        signal,
        cache: 'no-store',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!response.ok) throw new Error('Catalogue indisponible.');
      const raw = await response.json();
      if (!Array.isArray(raw)) throw new Error('Catalogue invalide.');
      const items = (raw as MobileBookItem[]).map(decorateBook);
      await writeJsonCache(CATALOG_CACHE_FILE, items);
      return attachLocalDownloadUris(items);
    } catch {
      // Bascule sur les livres déjà synchronisés en mémoire locale.
    }
  }
  const cached = (await readJsonCache<MobileBookItem[]>(CATALOG_CACHE_FILE)) ?? [];
  return attachLocalDownloadUris(cached.map(decorateBook));
}

export async function loadBookContent(
  bookId: string,
  signal?: AbortSignal,
): Promise<MobileBookContent | null> {
  const cacheFile = `koinonia-library-content-${encodeURIComponent(bookId)}.json`;
  const apiUrl = getApiUrl();
  if (apiUrl) {
    try {
      const token = await optionalAccessToken();
      const response = await fetch(`${apiUrl}/api/library/books/${encodeURIComponent(bookId)}/content`, {
        signal,
        cache: 'no-store',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (response.ok) {
        const data = (await response.json()) as MobileBookContent;
        await writeJsonCache(cacheFile, data);
        return data;
      }
    } catch {
      // En mode hors ligne, utilise le contenu déjà mis en cache.
    }
  }
  return readJsonCache<MobileBookContent>(cacheFile);
}
