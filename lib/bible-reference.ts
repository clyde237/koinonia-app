import { BIBLE_BOOKS, getBibleBook, type BiblePassage } from '../data/bible';
import { getChapterVerses } from '../data/bible-corpus';
import type { BreakfastItem } from '../data/breakfasts';
import type { DailyVerse } from './daily-verse';

export type ParsedBibleReference = {
  bookId: string;
  chapter: number;
  verse?: number;
};

const EXTRA_BOOK_ALIASES: Record<string, string> = {
  gn: 'genese', gen: 'genese', genese: 'genese',
  ex: 'exode', exo: 'exode', exode: 'exode',
  lv: 'levitique', lev: 'levitique', levitique: 'levitique',
  nb: 'nombres', nom: 'nombres', nomb: 'nombres', num: 'nombres', nombres: 'nombres',
  dt: 'deuteronome', deu: 'deuteronome', deut: 'deuteronome', deuteronome: 'deuteronome',
  jos: 'josue', josue: 'josue',
  jg: 'juges', jug: 'juges', jdg: 'juges', juges: 'juges',
  rt: 'ruth', rut: 'ruth', ruth: 'ruth',
  '1s': '1samuel', '1sa': '1samuel', '1sam': '1samuel', '1samuel': '1samuel',
  '2s': '2samuel', '2sa': '2samuel', '2sam': '2samuel', '2samuel': '2samuel',
  '1r': '1rois', '1ro': '1rois', '1roi': '1rois', '1ki': '1rois', '1rois': '1rois',
  '2r': '2rois', '2ro': '2rois', '2roi': '2rois', '2ki': '2rois', '2rois': '2rois',
  '1ch': '1chroniques', '1chr': '1chroniques', '1chron': '1chroniques', '1chroniques': '1chroniques',
  '2ch': '2chroniques', '2chr': '2chroniques', '2chron': '2chroniques', '2chroniques': '2chroniques',
  esd: 'esdras', ezr: 'esdras', esdras: 'esdras',
  ne: 'nehemie', neh: 'nehemie', nehemie: 'nehemie',
  est: 'esther', esth: 'esther', esther: 'esther',
  jb: 'job', job: 'job',
  ps: 'psaumes', psa: 'psaumes', psaume: 'psaumes', psaumes: 'psaumes',
  pr: 'proverbes', pro: 'proverbes', prov: 'proverbes', proverbes: 'proverbes',
  ec: 'ecclesiaste', ecc: 'ecclesiaste', eccl: 'ecclesiaste', ecclesiaste: 'ecclesiaste', qoh: 'ecclesiaste',
  ct: 'cantique', cant: 'cantique', sng: 'cantique', cantique: 'cantique', cantiquedescantiques: 'cantique',
  es: 'esaie', esa: 'esaie', isa: 'esaie', esaie: 'esaie', isaie: 'esaie',
  jer: 'jeremie', jeremie: 'jeremie',
  lm: 'lamentations', lam: 'lamentations', lamentations: 'lamentations',
  ez: 'ezechiel', eze: 'ezechiel', ezk: 'ezechiel', ezechiel: 'ezechiel',
  da: 'daniel', dan: 'daniel', daniel: 'daniel',
  os: 'osee', hos: 'osee', osee: 'osee',
  jl: 'joel', jol: 'joel', joel: 'joel',
  am: 'amos', amo: 'amos', amos: 'amos',
  ab: 'abdias', oba: 'abdias', abdias: 'abdias',
  jon: 'jonas', jonas: 'jonas',
  mi: 'michee', mic: 'michee', michee: 'michee',
  na: 'nahum', nam: 'nahum', nahum: 'nahum',
  ha: 'habacuc', hab: 'habacuc', habacuc: 'habacuc',
  so: 'sophonie', soph: 'sophonie', zep: 'sophonie', sophonie: 'sophonie',
  ag: 'aggee', agg: 'aggee', hag: 'aggee', aggee: 'aggee',
  za: 'zacharie', zach: 'zacharie', zec: 'zacharie', zacharie: 'zacharie',
  ml: 'malachie', mal: 'malachie', malachie: 'malachie',
  mt: 'matthieu', mat: 'matthieu', matt: 'matthieu', matthieu: 'matthieu',
  mc: 'marc', mrk: 'marc', mar: 'marc', marc: 'marc',
  lc: 'luc', luk: 'luc', luc: 'luc',
  jn: 'jean', jhn: 'jean', jean: 'jean',
  ac: 'actes', act: 'actes', actes: 'actes', actesdesapotres: 'actes',
  rm: 'romains', rom: 'romains', romains: 'romains',
  '1co': '1corinthiens', '1cor': '1corinthiens', '1corinthiens': '1corinthiens',
  '2co': '2corinthiens', '2cor': '2corinthiens', '2corinthiens': '2corinthiens',
  ga: 'galates', gal: 'galates', galates: 'galates',
  ep: 'ephesiens', eph: 'ephesiens', ephesiens: 'ephesiens',
  ph: 'philippiens', php: 'philippiens', phil: 'philippiens', philippiens: 'philippiens',
  col: 'colossiens', colossiens: 'colossiens',
  '1th': '1thessaloniciens', '1thes': '1thessaloniciens', '1thess': '1thessaloniciens', '1thessaloniciens': '1thessaloniciens',
  '2th': '2thessaloniciens', '2thes': '2thessaloniciens', '2thess': '2thessaloniciens', '2thessaloniciens': '2thessaloniciens',
  '1tm': '1timothee', '1ti': '1timothee', '1tim': '1timothee', '1timothee': '1timothee',
  '2tm': '2timothee', '2ti': '2timothee', '2tim': '2timothee', '2timothee': '2timothee',
  tt: 'tite', tit: 'tite', tite: 'tite',
  phm: 'philemon', philem: 'philemon', philemon: 'philemon',
  heb: 'hebreux', hebr: 'hebreux', hebreux: 'hebreux',
  jc: 'jacques', jac: 'jacques', jacq: 'jacques', jas: 'jacques', jacques: 'jacques',
  '1p': '1pierre', '1pi': '1pierre', '1pe': '1pierre', '1pierre': '1pierre',
  '2p': '2pierre', '2pi': '2pierre', '2pe': '2pierre', '2pierre': '2pierre',
  '1jn': '1jean', '1jhn': '1jean', '1jean': '1jean',
  '2jn': '2jean', '2jhn': '2jean', '2jean': '2jean',
  '3jn': '3jean', '3jhn': '3jean', '3jean': '3jean',
  jd: 'jude', jud: 'jude', jude: 'jude',
  ap: 'apocalypse', apo: 'apocalypse', apoc: 'apocalypse', rev: 'apocalypse', apocalypse: 'apocalypse',
};

function normalizeBookToken(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[^a-z0-9]/g, '');
}

const BOOK_LOOKUP = (() => {
  const map = new Map<string, string>(Object.entries(EXTRA_BOOK_ALIASES));
  for (const book of BIBLE_BOOKS) {
    for (const candidate of [book.id, book.code, book.abbr, book.name]) {
      const token = normalizeBookToken(candidate);
      if (token) map.set(token, book.id);
    }
  }
  return map;
})();

function matchBookId(rawBook: string): string | undefined {
  const token = normalizeBookToken(rawBook);
  if (!token) return undefined;
  const exact = BOOK_LOOKUP.get(token);
  if (exact) return exact;
  if (token.length >= 3) {
    const prefixMatches = BIBLE_BOOKS.filter(book => normalizeBookToken(book.name).startsWith(token));
    if (prefixMatches.length === 1) return prefixMatches[0].id;
  }
  return undefined;
}

/**
 * Parses a French Bible reference such as "2 Cor 5:17", "2cor5: 10-21", or "Jean 15".
 */
export function parseBibleReference(raw: string): ParsedBibleReference | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  const match = cleaned.match(
    /^((?:[1-3]\s*)?[A-Za-zÀ-ÿœæŒÆ][A-Za-zÀ-ÿœæŒÆ.\s'-]*?)\s*(\d{1,3})(?:\s*[:.,]\s*(\d{1,3})(?:\s*[-–—]\s*(?:\d{1,3}\s*[:.,]\s*)?\d{1,3}(?:\s*[,;]\s*\d{1,3})*)?)?(?:\s*[;,.].*)?$/,
  );
  if (!match) return null;

  const bookId = matchBookId(match[1]);
  const chapter = Number.parseInt(match[2], 10);
  const verse = match[3] ? Number.parseInt(match[3], 10) : undefined;
  if (!bookId || !Number.isInteger(chapter) || chapter < 1) return null;

  const book = getBibleBook(bookId);
  if (!book || chapter > book.chaptersCount) return null;
  if (verse !== undefined && (!Number.isInteger(verse) || verse < 1)) return null;

  return { bookId, chapter, verse };
}

export function resolveOfflineBibleVerse(raw: string, dateKey: string): DailyVerse | null {
  const parsed = parseBibleReference(raw);
  if (!parsed || parsed.verse === undefined) return null;
  const book = getBibleBook(parsed.bookId);
  if (!book) return null;
  const found = getChapterVerses(parsed.bookId, parsed.chapter).find(v => v.number === parsed.verse);
  if (!found) return null;

  return {
    date: dateKey,
    bookId: book.id,
    chapter: parsed.chapter,
    number: parsed.verse,
    text: found.text,
    bookName: book.name,
    bookAbbr: book.abbr,
    testament: book.testament,
  };
}

export function resolveHomeDailyVerseDisplay(
  dailyBreakfast: BreakfastItem | undefined,
  fallbackDailyVerse: DailyVerse,
): {
  verse: DailyVerse;
  passage: BiblePassage;
  passageRefLabel?: string;
  isFromBreakfast: boolean;
} {
  if (dailyBreakfast) {
    const dateKey = dailyBreakfast.publishedOn ?? fallbackDailyVerse.date;
    const fromBreakfast = dailyBreakfast.dailyVerse?.text
      ? { ...dailyBreakfast.dailyVerse, date: dateKey }
      : dailyBreakfast.dailyVerseRef
        ? resolveOfflineBibleVerse(dailyBreakfast.dailyVerseRef, dateKey)
        : null;

    if (fromBreakfast) {
      const passageRef = dailyBreakfast.scriptureRef?.trim()
        ? parseBibleReference(dailyBreakfast.scriptureRef)
        : null;
      const passage: BiblePassage = passageRef
        ? {
            bookId: passageRef.bookId,
            chapter: passageRef.chapter,
            ...(passageRef.verse !== undefined ? { verse: passageRef.verse } : {}),
          }
        : {
            bookId: fromBreakfast.bookId,
            chapter: fromBreakfast.chapter,
            verse: fromBreakfast.number,
          };

      const isDifferentTarget = Boolean(
        passageRef && (
          passageRef.bookId !== fromBreakfast.bookId
          || passageRef.chapter !== fromBreakfast.chapter
          || passageRef.verse !== fromBreakfast.number
          || /[-–—]/.test(dailyBreakfast.scriptureRef ?? '')
        ),
      );

      return {
        verse: fromBreakfast,
        passage,
        passageRefLabel: isDifferentTarget ? dailyBreakfast.scriptureRef.trim() : undefined,
        isFromBreakfast: true,
      };
    }
  }

  return {
    verse: fallbackDailyVerse,
    passage: {
      bookId: fallbackDailyVerse.bookId,
      chapter: fallbackDailyVerse.chapter,
      verse: fallbackDailyVerse.number,
    },
    isFromBreakfast: false,
  };
}
