import { normalizeBibleText } from './bible';

export type CantiqueSectionType = 'verse' | 'chorus';

export type CantiqueSection = {
  type: CantiqueSectionType;
  number: number | null;
  label: string;
  lines: string[];
};

export type Cantique = {
  id: string;
  number: number;
  title: string;
  authors: string[];
  reference: string | null;
  categories: string[];
  pdfPage: number;
  sections: CantiqueSection[];
};

export type CantiqueCategory = {
  name: string;
  count: number;
};

export type CantiqueRecueil = {
  id: string;
  code: string;
  title: string;
  total: number;
  sourcePdf: string;
  categories: CantiqueCategory[];
};

type RawSafPayload = {
  recueil: CantiqueRecueil;
  cantiques: Cantique[];
};

type IndexedCantique = {
  item: Cantique;
  titleNorm: string;
  metaNorm: string;
  lyricsNorm: string;
};

const safData = require('./cantiques/saf.json') as RawSafPayload;

export const SAF_RECUEIL: CantiqueRecueil = safData.recueil;
export const SAF_CANTIQUES: Cantique[] = safData.cantiques;
export const SAF_CATEGORIES: CantiqueCategory[] = safData.recueil.categories;

const BY_NUMBER = new Map<number, Cantique>(
  SAF_CANTIQUES.map(cantique => [cantique.number, cantique]),
);

const SEARCH_INDEX: IndexedCantique[] = SAF_CANTIQUES.map(item => ({
  item,
  titleNorm: normalizeCantiqueText(item.title),
  metaNorm: normalizeCantiqueText(
    [...item.authors, item.reference ?? '', ...item.categories].join(' '),
  ),
  lyricsNorm: normalizeCantiqueText(
    item.sections.flatMap(sec => sec.lines).join(' '),
  ),
}));

/** Normalise une chaîne française (minuscules, sans accents, œ -> oe). */
export function normalizeCantiqueText(value: string): string {
  return normalizeBibleText(value).replace(/[’‘`]/g, "'").trim();
}

/** Retrouve un cantique SAF par son numéro (1 à 655). */
export function getCantiqueByNumber(number: number): Cantique | undefined {
  if (!Number.isInteger(number)) return undefined;
  return BY_NUMBER.get(number);
}

/** Retourne le cantique précédent ou suivant dans le recueil. */
export function adjacentCantique(number: number, direction: -1 | 1): Cantique | undefined {
  return BY_NUMBER.get(number + direction);
}

/**
 * Recherche des cantiques SAF par numéro ("45", "#45", "n° 45"), titre,
 * auteurs/référence ou paroles, avec filtre thématique optionnel.
 */
export function searchCantiques(query: string, category?: string | null): Cantique[] {
  const activeCategory = category?.trim() || null;
  const trimmed = query.trim();

  const matchesCategory = (item: Cantique) =>
    !activeCategory || item.categories.includes(activeCategory);

  if (!trimmed) {
    return activeCategory ? SAF_CANTIQUES.filter(matchesCategory) : SAF_CANTIQUES;
  }

  // Détection d'une recherche purement numérique (#45, N°45, 45)
  const numericMatch = /^(?:n[°o.]?|#)?\s*(\d+)$/i.exec(trimmed);
  if (numericMatch) {
    const rawNum = numericMatch[1];
    const exactNum = Number.parseInt(rawNum, 10);
    const exactResults: Cantique[] = [];
    const prefixResults: Cantique[] = [];

    for (const { item } of SEARCH_INDEX) {
      if (!matchesCategory(item)) continue;
      if (item.number === exactNum) {
        exactResults.push(item);
      } else if (String(item.number).startsWith(rawNum)) {
        prefixResults.push(item);
      }
    }
    return [...exactResults, ...prefixResults];
  }

  const normalizedQuery = normalizeCantiqueText(trimmed);
  const terms = normalizedQuery.split(/\s+/).filter(Boolean);
  if (!terms.length) {
    return activeCategory ? SAF_CANTIQUES.filter(matchesCategory) : SAF_CANTIQUES;
  }

  const titleHits: Cantique[] = [];
  const metaHits: Cantique[] = [];
  const lyricHits: Cantique[] = [];

  for (const entry of SEARCH_INDEX) {
    if (!matchesCategory(entry.item)) continue;

    if (terms.every(term => entry.titleNorm.includes(term))) {
      titleHits.push(entry.item);
    } else if (terms.every(term => entry.titleNorm.includes(term) || entry.metaNorm.includes(term))) {
      metaHits.push(entry.item);
    } else if (
      terms.every(
        term =>
          entry.titleNorm.includes(term) ||
          entry.metaNorm.includes(term) ||
          entry.lyricsNorm.includes(term),
      )
    ) {
      lyricHits.push(entry.item);
    }
  }

  return [...titleHits, ...metaHits, ...lyricHits];
}

/** Met en forme le texte complet d'un cantique pour le partage ou la copie. */
export function formatCantiqueShare(cantique: Cantique): string {
  const headerLines = [`Cantique SAF N° ${cantique.number} — ${cantique.title}`];
  const metaParts: string[] = [];
  if (cantique.authors.length) metaParts.push(cantique.authors.join(', '));
  if (cantique.reference) metaParts.push(`Réf. ${cantique.reference}`);
  if (metaParts.length) headerLines.push(metaParts.join(' · '));

  const body = cantique.sections
    .map(section => `${section.label}\n${section.lines.join('\n')}`)
    .join('\n\n');

  return `${headerLines.join('\n')}\n\n${body}\n\n— Koinonia · Sur les ailes de la foi`;
}
