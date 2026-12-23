import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import fr from './locales/fr.json';
import en from './locales/en.json';

export type AppLocale = 'fr' | 'en';

export const SUPPORTED_LOCALES: readonly AppLocale[] = ['fr', 'en'];

export function normalizeLocale(value?: string | null): AppLocale {
  if (!value) return 'fr';
  return value.trim().toLowerCase().startsWith('en') ? 'en' : 'fr';
}

export function getDateLocale(locale: AppLocale): string {
  return locale === 'en' ? 'en-US' : 'fr-FR';
}

export function getActiveLocale(): AppLocale {
  return normalizeLocale(i18next.language);
}

export function formatLocalizedNumber(value: number, locale?: AppLocale): string {
  const target = getDateLocale(locale ?? getActiveLocale());
  return new Intl.NumberFormat(target).format(value);
}

export function formatLocalizedDate(
  date: Date,
  options: Intl.DateTimeFormatOptions,
  locale?: AppLocale,
): string {
  const target = getDateLocale(locale ?? getActiveLocale());
  return new Intl.DateTimeFormat(target, options).format(date);
}

export function detectSystemLocale(): AppLocale {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Localization = require('expo-localization') as {
      getLocales?: () => Array<{ languageCode?: string | null }>;
    };
    const code = Localization.getLocales?.()?.[0]?.languageCode;
    return normalizeLocale(code);
  } catch {
    return 'fr';
  }
}

export const resources = {
  fr: { translation: fr },
  en: { translation: en },
} as const;

if (!i18next.isInitialized) {
  void i18next
    .use(initReactI18next)
    .init({
      resources,
      lng: detectSystemLocale(),
      fallbackLng: 'fr',
      interpolation: {
        escapeValue: false,
      },
      react: {
        useSuspense: false,
      },
    });
}

export { i18next as i18n };
