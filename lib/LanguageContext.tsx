import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { detectSystemLocale, getDateLocale, i18n, normalizeLocale, type AppLocale } from './i18n';

const LOCALE_STORAGE_KEY = 'koinonia_locale_v1';
let cachedInitialLocale: AppLocale | null = null;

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

const memoryStore = new Map<string, string>();

export async function getSavedLocale(): Promise<AppLocale | null> {
  try {
    const ss = await getSecureStore();
    if (ss) {
      const val = await ss.getItemAsync(LOCALE_STORAGE_KEY);
      if (val === 'fr' || val === 'en') return val;
    }
  } catch {
    // ignore
  }
  const mem = memoryStore.get(LOCALE_STORAGE_KEY);
  if (mem === 'fr' || mem === 'en') return mem;
  return null;
}

export async function saveLocale(locale: AppLocale): Promise<void> {
  cachedInitialLocale = locale;
  memoryStore.set(LOCALE_STORAGE_KEY, locale);
  try {
    const ss = await getSecureStore();
    if (ss) {
      await ss.setItemAsync(LOCALE_STORAGE_KEY, locale);
    }
  } catch {
    // ignore
  }
}

export async function hydrateLocalePreference(): Promise<AppLocale> {
  const saved = await getSavedLocale();
  const resolved = saved ?? detectSystemLocale();
  cachedInitialLocale = resolved;
  if (i18n.language !== resolved) {
    await i18n.changeLanguage(resolved);
  }
  return resolved;
}

export type LanguageContextType = {
  locale: AppLocale;
  dateLocale: string;
  setLocale: (next: AppLocale) => void;
  toggleLocale: () => void;
};

const LanguageContext = createContext<LanguageContextType>({
  locale: 'fr',
  dateLocale: 'fr-FR',
  setLocale: () => {},
  toggleLocale: () => {},
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(() => {
    const current = cachedInitialLocale ?? (i18n.language ? normalizeLocale(i18n.language) : detectSystemLocale());
    return current;
  });

  useEffect(() => {
    let active = true;
    getSavedLocale().then((saved) => {
      if (!active || !saved) return;
      setLocaleState(saved);
      if (i18n.language !== saved) {
        void i18n.changeLanguage(saved);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const setLocale = useCallback((next: AppLocale) => {
    const normalized = normalizeLocale(next);
    setLocaleState(normalized);
    void i18n.changeLanguage(normalized);
    void saveLocale(normalized);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(locale === 'fr' ? 'en' : 'fr');
  }, [locale, setLocale]);

  const dateLocale = useMemo(() => getDateLocale(locale), [locale]);

  const value = useMemo(
    () => ({
      locale,
      dateLocale,
      setLocale,
      toggleLocale,
    }),
    [locale, dateLocale, setLocale, toggleLocale],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  const { t } = useTranslation();
  return { ...ctx, t };
}
