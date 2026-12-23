import { BIBLE_VERSIONS, getLocalizedBibleBook, type BibleVersionId } from '../data/bible';
import { getChapterVerses } from '../data/bible-corpus';
import { getDateLocale, type AppLocale } from './i18n';

function getApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  }
  try {
    const Constants = require('expo-constants');
    const host = Constants?.expoConfig?.hostUri?.split(':')[0] ?? Constants?.default?.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
    return (typeof __DEV__ !== 'undefined' && __DEV__) ? `http://${host}:3000` : '';
  } catch {
    return '';
  }
}

export type DailyVerse = {
  date: string;
  id?: number;
  bookId: string;
  chapter: number;
  number: number;
  text: string;
  bookName: string;
  bookAbbr?: string;
  testament?: 'AT' | 'NT';
  version?: BibleVersionId;
  versionName?: string;
};

/**
 * Liste sélectionnée de passages bibliques édifiants servant de générateur
 * hors-ligne déterministe pour le verset du jour (FR: LSG 1910, EN: NKJV).
 */
export const CURATED_OFFLINE_PASSAGES: Array<{ bookId: string; chapter: number; verse: number }> = [
  { bookId: 'jean', chapter: 15, verse: 4 },
  { bookId: 'psaumes', chapter: 23, verse: 1 },
  { bookId: 'jean', chapter: 3, verse: 16 },
  { bookId: 'proverbes', chapter: 3, verse: 5 },
  { bookId: 'romains', chapter: 8, verse: 28 },
  { bookId: 'philippiens', chapter: 4, verse: 13 },
  { bookId: 'esaie', chapter: 40, verse: 31 },
  { bookId: 'jeremie', chapter: 29, verse: 11 },
  { bookId: 'matthieu', chapter: 11, verse: 28 },
  { bookId: 'psaumes', chapter: 119, verse: 105 },
  { bookId: 'josue', chapter: 1, verse: 9 },
  { bookId: 'romains', chapter: 12, verse: 2 },
  { bookId: 'galates', chapter: 5, verse: 22 },
  { bookId: 'ephesiens', chapter: 2, verse: 10 },
  { bookId: '2corinthiens', chapter: 5, verse: 17 },
  { bookId: 'hebreux', chapter: 11, verse: 1 },
  { bookId: '1pierre', chapter: 5, verse: 7 },
  { bookId: 'psaumes', chapter: 46, verse: 1 },
  { bookId: 'matthieu', chapter: 6, verse: 33 },
  { bookId: 'psaumes', chapter: 91, verse: 1 },
  { bookId: '1corinthiens', chapter: 13, verse: 4 },
  { bookId: 'jean', chapter: 14, verse: 27 },
  { bookId: 'colossiens', chapter: 3, verse: 23 },
  { bookId: 'psaumes', chapter: 27, verse: 1 },
  { bookId: 'proverbes', chapter: 4, verse: 23 },
  { bookId: 'jacques', chapter: 1, verse: 5 },
  { bookId: 'romains', chapter: 8, verse: 31 },
  { bookId: 'psaumes', chapter: 37, verse: 4 },
  { bookId: '1thessaloniciens', chapter: 5, verse: 16 },
  { bookId: 'esaie', chapter: 41, verse: 10 },
  { bookId: 'psaumes', chapter: 121, verse: 2 },
  { bookId: 'psaumes', chapter: 103, verse: 2 },
  { bookId: 'lamentations', chapter: 3, verse: 22 },
  { bookId: '2timothee', chapter: 1, verse: 7 },
  { bookId: 'psaumes', chapter: 34, verse: 8 },
  { bookId: 'jean', chapter: 8, verse: 12 },
  { bookId: 'romains', chapter: 15, verse: 13 },
  { bookId: 'psaumes', chapter: 118, verse: 24 },
  { bookId: 'apocalypse', chapter: 21, verse: 4 },
  { bookId: 'jean', chapter: 1, verse: 1 },
];

const memoryCache = new Map<string, DailyVerse>();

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

function sanitizeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function getStoredVerse(cacheKey: string): Promise<DailyVerse | null> {
  const key = sanitizeKey(`koinonia_daily_verse_${cacheKey}`);
  try {
    const ss = await getSecureStore();
    if (ss) {
      const val = await ss.getItemAsync(key);
      if (val) {
        return JSON.parse(val) as DailyVerse;
      }
    }
  } catch {
    // secure store unavailable or parse error
  }
  return null;
}

async function saveStoredVerse(cacheKey: string, verse: DailyVerse): Promise<void> {
  const key = sanitizeKey(`koinonia_daily_verse_${cacheKey}`);
  try {
    const ss = await getSecureStore();
    if (ss) {
      await ss.setItemAsync(key, JSON.stringify(verse));
    }
  } catch {
    // non-blocking
  }
}

export function hashDateString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getOfflineDailyVerse(dateStr?: string, locale: AppLocale = 'fr'): DailyVerse {
  const dateKey = dateStr || getTodayDateString();
  const version: BibleVersionId = locale === 'en' ? 'nkjv' : 'lsg';
  const index = hashDateString(dateKey) % CURATED_OFFLINE_PASSAGES.length;
  const target = CURATED_OFFLINE_PASSAGES[index];

  const verses = getChapterVerses(target.bookId, target.chapter, version);
  const found = verses.find(v => v.number === target.verse) ?? verses[0];
  const book = getLocalizedBibleBook(target.bookId, version);

  if (found && book) {
    return {
      date: dateKey,
      bookId: target.bookId,
      chapter: target.chapter,
      number: found.number,
      text: found.text,
      bookName: book.name,
      bookAbbr: book.abbr,
      testament: book.testament,
      version,
      versionName: BIBLE_VERSIONS[version].name,
    };
  }

  if (version === 'nkjv') {
    const johnBook = getLocalizedBibleBook('jean', 'nkjv');
    const john15 = getChapterVerses('jean', 15, 'nkjv');
    const john15v4 = john15.find(v => v.number === 4);
    return {
      date: dateKey,
      bookId: 'jean',
      chapter: 15,
      number: 4,
      text: john15v4?.text ?? 'Abide in Me, and I in you. As the branch cannot bear fruit of itself, unless it abides in the vine, neither can you, unless you abide in Me.',
      bookName: johnBook.name,
      bookAbbr: johnBook.abbr,
      testament: 'NT',
      version: 'nkjv',
      versionName: BIBLE_VERSIONS.nkjv.name,
    };
  }

  return {
    date: dateKey,
    bookId: 'jean',
    chapter: 15,
    number: 4,
    text: 'Demeurez en moi, et je demeurerai en vous. Comme le sarment ne peut de lui-même porter du fruit, s’il ne demeure attaché au cep, ainsi vous ne le pouvez non plus, si vous ne demeurez en moi.',
    bookName: 'Jean',
    bookAbbr: 'Jn',
    testament: 'NT',
    version: 'lsg',
    versionName: BIBLE_VERSIONS.lsg.name,
  };
}

export function formatShareDailyVerse(verse: DailyVerse, locale: AppLocale = 'fr'): string {
  const cleanText = verse.text.trim();
  const ref = `${verse.bookName} ${verse.chapter}.${verse.number}`;
  const versionName = verse.versionName ?? (verse.version ? BIBLE_VERSIONS[verse.version].name : undefined) ?? (locale === 'en' ? BIBLE_VERSIONS.nkjv.name : BIBLE_VERSIONS.lsg.name);
  if (locale === 'en') {
    return `"${cleanText}"\n${ref} (${versionName})\n\nKoinonia · Verse of the day`;
  }
  return `« ${cleanText} »\n${ref} (${versionName})\n\nKoinonia · Verset du jour`;
}

export async function fetchDailyVerse(dateStr?: string, locale: AppLocale = 'fr'): Promise<DailyVerse> {
  const dateKey = dateStr || getTodayDateString();
  const version: BibleVersionId = locale === 'en' ? 'nkjv' : 'lsg';
  const cacheKey = `${dateKey}_${version}`;
  void getDateLocale(locale);

  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey)!;
  }

  const apiUrl = getApiUrl();
  if (apiUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(`${apiUrl}/api/bible/daily?date=${dateKey}&version=${version}`, {
        signal: controller.signal,
        headers: {
          'X-Koinonia-Client': 'mobile',
        },
      });

      if (res.ok) {
        const data = (await res.json()) as DailyVerse;
        if (data && data.text && data.bookId && data.chapter && data.number) {
          const decorated: DailyVerse = {
            ...data,
            version: data.version ?? version,
            versionName: data.versionName ?? BIBLE_VERSIONS[version].name,
          };
          memoryCache.set(cacheKey, decorated);
          await saveStoredVerse(cacheKey, decorated);
          return decorated;
        }
      }
    } catch {
      // Hors-ligne ou erreur réseau : bascule sur le cache ou le fallback local
    } finally {
      clearTimeout(timer);
    }
  }

  const stored = await getStoredVerse(cacheKey);
  if (stored) {
    memoryCache.set(cacheKey, stored);
    return stored;
  }

  const fallback = getOfflineDailyVerse(dateKey, locale);
  memoryCache.set(cacheKey, fallback);
  await saveStoredVerse(cacheKey, fallback);
  return fallback;
}
