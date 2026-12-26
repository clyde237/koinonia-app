export type Testament = 'AT' | 'NT';

export type BibleVersionId = 'lsg' | 'pdv' | 'nkjv';

export const DEFAULT_BIBLE_VERSION: BibleVersionId = 'lsg';

export const BIBLE_VERSIONS: Record<BibleVersionId, { id: BibleVersionId; code: string; name: string; shortName: string }> = {
  lsg: { id: 'lsg', code: 'LSG 1910', name: 'Louis Segond 1910', shortName: 'LSG' },
  pdv: { id: 'pdv', code: 'PDV 2017', name: 'Parole de Vie 2017', shortName: 'PDV' },
  nkjv: { id: 'nkjv', code: 'NKJV', name: 'New King James Version', shortName: 'NKJV' },
};

export type BibleBook = {
  id: string;
  code: string;
  name: string;
  abbr: string;
  nameEn?: string;
  abbrEn?: string;
  testament: Testament;
  chaptersCount: number;
};

export type BibleVerse = {
  number: number;
  text: string;
};

export type BiblePassage = {
  bookId: string;
  chapter: number;
  verse?: number;
};

export const DAILY_BIBLE_PASSAGE = { bookId: 'jean', chapter: 15, verse: 4 } satisfies BiblePassage;

/** Les 66 livres du canon biblique (identifiants canoniques + métadonnées FR et EN) */
export const BIBLE_BOOKS: BibleBook[] = [
  // Ancien Testament (39 livres)
  { id: 'genese', code: 'GEN', name: 'Genèse', abbr: 'Gn', nameEn: 'Genesis', abbrEn: 'Gen', testament: 'AT', chaptersCount: 50 },
  { id: 'exode', code: 'EXO', name: 'Exode', abbr: 'Ex', nameEn: 'Exodus', abbrEn: 'Exod', testament: 'AT', chaptersCount: 40 },
  { id: 'levitique', code: 'LEV', name: 'Lévitique', abbr: 'Lv', nameEn: 'Leviticus', abbrEn: 'Lev', testament: 'AT', chaptersCount: 27 },
  { id: 'nombres', code: 'NUM', name: 'Nombres', abbr: 'Nb', nameEn: 'Numbers', abbrEn: 'Num', testament: 'AT', chaptersCount: 36 },
  { id: 'deuteronome', code: 'DEU', name: 'Deutéronome', abbr: 'Dt', nameEn: 'Deuteronomy', abbrEn: 'Deut', testament: 'AT', chaptersCount: 34 },
  { id: 'josue', code: 'JOS', name: 'Josué', abbr: 'Jos', nameEn: 'Joshua', abbrEn: 'Josh', testament: 'AT', chaptersCount: 24 },
  { id: 'juges', code: 'JDG', name: 'Juges', abbr: 'Jg', nameEn: 'Judges', abbrEn: 'Judg', testament: 'AT', chaptersCount: 21 },
  { id: 'ruth', code: 'RUT', name: 'Ruth', abbr: 'Rt', nameEn: 'Ruth', abbrEn: 'Ruth', testament: 'AT', chaptersCount: 4 },
  { id: '1samuel', code: '1SA', name: '1 Samuel', abbr: '1S', nameEn: '1 Samuel', abbrEn: '1 Sam', testament: 'AT', chaptersCount: 31 },
  { id: '2samuel', code: '2SA', name: '2 Samuel', abbr: '2S', nameEn: '2 Samuel', abbrEn: '2 Sam', testament: 'AT', chaptersCount: 24 },
  { id: '1rois', code: '1KI', name: '1 Rois', abbr: '1R', nameEn: '1 Kings', abbrEn: '1 Kgs', testament: 'AT', chaptersCount: 22 },
  { id: '2rois', code: '2KI', name: '2 Rois', abbr: '2R', nameEn: '2 Kings', abbrEn: '2 Kgs', testament: 'AT', chaptersCount: 25 },
  { id: '1chroniques', code: '1CH', name: '1 Chroniques', abbr: '1Ch', nameEn: '1 Chronicles', abbrEn: '1 Chr', testament: 'AT', chaptersCount: 29 },
  { id: '2chroniques', code: '2CH', name: '2 Chroniques', abbr: '2Ch', nameEn: '2 Chronicles', abbrEn: '2 Chr', testament: 'AT', chaptersCount: 36 },
  { id: 'esdras', code: 'EZR', name: 'Esdras', abbr: 'Esd', nameEn: 'Ezra', abbrEn: 'Ezra', testament: 'AT', chaptersCount: 10 },
  { id: 'nehemie', code: 'NEH', name: 'Néhémie', abbr: 'Né', nameEn: 'Nehemiah', abbrEn: 'Neh', testament: 'AT', chaptersCount: 13 },
  { id: 'esther', code: 'EST', name: 'Esther', abbr: 'Est', nameEn: 'Esther', abbrEn: 'Esth', testament: 'AT', chaptersCount: 10 },
  { id: 'job', code: 'JOB', name: 'Job', abbr: 'Jb', nameEn: 'Job', abbrEn: 'Job', testament: 'AT', chaptersCount: 42 },
  { id: 'psaumes', code: 'PSA', name: 'Psaumes', abbr: 'Ps', nameEn: 'Psalms', abbrEn: 'Ps', testament: 'AT', chaptersCount: 150 },
  { id: 'proverbes', code: 'PRO', name: 'Proverbes', abbr: 'Pr', nameEn: 'Proverbs', abbrEn: 'Prov', testament: 'AT', chaptersCount: 31 },
  { id: 'ecclesiaste', code: 'ECC', name: 'Ecclésiaste', abbr: 'Ec', nameEn: 'Ecclesiastes', abbrEn: 'Eccl', testament: 'AT', chaptersCount: 12 },
  { id: 'cantique', code: 'SNG', name: 'Cantique des Cantiques', abbr: 'Ct', nameEn: 'Song of Solomon', abbrEn: 'Song', testament: 'AT', chaptersCount: 8 },
  { id: 'esaie', code: 'ISA', name: 'Ésaïe', abbr: 'És', nameEn: 'Isaiah', abbrEn: 'Isa', testament: 'AT', chaptersCount: 66 },
  { id: 'jeremie', code: 'JER', name: 'Jérémie', abbr: 'Jér', nameEn: 'Jeremiah', abbrEn: 'Jer', testament: 'AT', chaptersCount: 52 },
  { id: 'lamentations', code: 'LAM', name: 'Lamentations', abbr: 'Lm', nameEn: 'Lamentations', abbrEn: 'Lam', testament: 'AT', chaptersCount: 5 },
  { id: 'ezechiel', code: 'EZK', name: 'Ézéchiel', abbr: 'Éz', nameEn: 'Ezekiel', abbrEn: 'Ezek', testament: 'AT', chaptersCount: 48 },
  { id: 'daniel', code: 'DAN', name: 'Daniel', abbr: 'Da', nameEn: 'Daniel', abbrEn: 'Dan', testament: 'AT', chaptersCount: 12 },
  { id: 'osee', code: 'HOS', name: 'Osée', abbr: 'Os', nameEn: 'Hosea', abbrEn: 'Hos', testament: 'AT', chaptersCount: 14 },
  { id: 'joel', code: 'JOL', name: 'Joël', abbr: 'Jl', nameEn: 'Joel', abbrEn: 'Joel', testament: 'AT', chaptersCount: 3 },
  { id: 'amos', code: 'AMO', name: 'Amos', abbr: 'Am', nameEn: 'Amos', abbrEn: 'Amos', testament: 'AT', chaptersCount: 9 },
  { id: 'abdias', code: 'OBA', name: 'Abdias', abbr: 'Ab', nameEn: 'Obadiah', abbrEn: 'Obad', testament: 'AT', chaptersCount: 1 },
  { id: 'jonas', code: 'JON', name: 'Jonas', abbr: 'Jon', nameEn: 'Jonah', abbrEn: 'Jonah', testament: 'AT', chaptersCount: 4 },
  { id: 'michee', code: 'MIC', name: 'Michée', abbr: 'Mi', nameEn: 'Micah', abbrEn: 'Mic', testament: 'AT', chaptersCount: 7 },
  { id: 'nahum', code: 'NAM', name: 'Nahum', abbr: 'Na', nameEn: 'Nahum', abbrEn: 'Nah', testament: 'AT', chaptersCount: 3 },
  { id: 'habacuc', code: 'HAB', name: 'Habacuc', abbr: 'Ha', nameEn: 'Habakkuk', abbrEn: 'Hab', testament: 'AT', chaptersCount: 3 },
  { id: 'sophonie', code: 'ZEP', name: 'Sophonie', abbr: 'So', nameEn: 'Zephaniah', abbrEn: 'Zeph', testament: 'AT', chaptersCount: 3 },
  { id: 'aggee', code: 'HAG', name: 'Aggée', abbr: 'Ag', nameEn: 'Haggai', abbrEn: 'Hag', testament: 'AT', chaptersCount: 2 },
  { id: 'zacharie', code: 'ZEC', name: 'Zacharie', abbr: 'Za', nameEn: 'Zechariah', abbrEn: 'Zech', testament: 'AT', chaptersCount: 14 },
  { id: 'malachie', code: 'MAL', name: 'Malachie', abbr: 'Ml', nameEn: 'Malachi', abbrEn: 'Mal', testament: 'AT', chaptersCount: 4 },

  // Nouveau Testament (27 livres)
  { id: 'matthieu', code: 'MAT', name: 'Matthieu', abbr: 'Mt', nameEn: 'Matthew', abbrEn: 'Matt', testament: 'NT', chaptersCount: 28 },
  { id: 'marc', code: 'MRK', name: 'Marc', abbr: 'Mc', nameEn: 'Mark', abbrEn: 'Mark', testament: 'NT', chaptersCount: 16 },
  { id: 'luc', code: 'LUK', name: 'Luc', abbr: 'Lc', nameEn: 'Luke', abbrEn: 'Luke', testament: 'NT', chaptersCount: 24 },
  { id: 'jean', code: 'JHN', name: 'Jean', abbr: 'Jn', nameEn: 'John', abbrEn: 'John', testament: 'NT', chaptersCount: 21 },
  { id: 'actes', code: 'ACT', name: 'Actes des Apôtres', abbr: 'Ac', nameEn: 'Acts', abbrEn: 'Acts', testament: 'NT', chaptersCount: 28 },
  { id: 'romains', code: 'ROM', name: 'Romains', abbr: 'Rm', nameEn: 'Romans', abbrEn: 'Rom', testament: 'NT', chaptersCount: 16 },
  { id: '1corinthiens', code: '1CO', name: '1 Corinthiens', abbr: '1Co', nameEn: '1 Corinthians', abbrEn: '1 Cor', testament: 'NT', chaptersCount: 16 },
  { id: '2corinthiens', code: '2CO', name: '2 Corinthiens', abbr: '2Co', nameEn: '2 Corinthians', abbrEn: '2 Cor', testament: 'NT', chaptersCount: 13 },
  { id: 'galates', code: 'GAL', name: 'Galates', abbr: 'Ga', nameEn: 'Galatians', abbrEn: 'Gal', testament: 'NT', chaptersCount: 6 },
  { id: 'ephesiens', code: 'EPH', name: 'Éphésiens', abbr: 'Ép', nameEn: 'Ephesians', abbrEn: 'Eph', testament: 'NT', chaptersCount: 6 },
  { id: 'philippiens', code: 'PHP', name: 'Philippiens', abbr: 'Ph', nameEn: 'Philippians', abbrEn: 'Phil', testament: 'NT', chaptersCount: 4 },
  { id: 'colossiens', code: 'COL', name: 'Colossiens', abbr: 'Col', nameEn: 'Colossians', abbrEn: 'Col', testament: 'NT', chaptersCount: 4 },
  { id: '1thessaloniciens', code: '1TH', name: '1 Thessaloniciens', abbr: '1Th', nameEn: '1 Thessalonians', abbrEn: '1 Thess', testament: 'NT', chaptersCount: 5 },
  { id: '2thessaloniciens', code: '2TH', name: '2 Thessaloniciens', abbr: '2Th', nameEn: '2 Thessalonians', abbrEn: '2 Thess', testament: 'NT', chaptersCount: 3 },
  { id: '1timothee', code: '1TI', name: '1 Timothée', abbr: '1Tm', nameEn: '1 Timothy', abbrEn: '1 Tim', testament: 'NT', chaptersCount: 6 },
  { id: '2timothee', code: '2TI', name: '2 Timothée', abbr: '2Tm', nameEn: '2 Timothy', abbrEn: '2 Tim', testament: 'NT', chaptersCount: 4 },
  { id: 'tite', code: 'TIT', name: 'Tite', abbr: 'Tt', nameEn: 'Titus', abbrEn: 'Titus', testament: 'NT', chaptersCount: 3 },
  { id: 'philemon', code: 'PHM', name: 'Philémon', abbr: 'Phm', nameEn: 'Philemon', abbrEn: 'Phlm', testament: 'NT', chaptersCount: 1 },
  { id: 'hebreux', code: 'HEB', name: 'Hébreux', abbr: 'Hé', nameEn: 'Hebrews', abbrEn: 'Heb', testament: 'NT', chaptersCount: 13 },
  { id: 'jacques', code: 'JAS', name: 'Jacques', abbr: 'Jc', nameEn: 'James', abbrEn: 'Jas', testament: 'NT', chaptersCount: 5 },
  { id: '1pierre', code: '1PE', name: '1 Pierre', abbr: '1P', nameEn: '1 Peter', abbrEn: '1 Pet', testament: 'NT', chaptersCount: 5 },
  { id: '2pierre', code: '2PE', name: '2 Pierre', abbr: '2P', nameEn: '2 Peter', abbrEn: '2 Pet', testament: 'NT', chaptersCount: 3 },
  { id: '1jean', code: '1JN', name: '1 Jean', abbr: '1Jn', nameEn: '1 John', abbrEn: '1 John', testament: 'NT', chaptersCount: 5 },
  { id: '2jean', code: '2JN', name: '2 Jean', abbr: '2Jn', nameEn: '2 John', abbrEn: '2 John', testament: 'NT', chaptersCount: 1 },
  { id: '3jean', code: '3JN', name: '3 Jean', abbr: '3Jn', nameEn: '3 John', abbrEn: '3 John', testament: 'NT', chaptersCount: 1 },
  { id: 'jude', code: 'JUD', name: 'Jude', abbr: 'Jude', nameEn: 'Jude', abbrEn: 'Jude', testament: 'NT', chaptersCount: 1 },
  { id: 'apocalypse', code: 'REV', name: 'Apocalypse', abbr: 'Ap', nameEn: 'Revelation', abbrEn: 'Rev', testament: 'NT', chaptersCount: 22 },
];

export function normalizeBibleText(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe');
}

export function getBibleBook(id: string) {
  return BIBLE_BOOKS.find(book => book.id === id);
}

export function getLocalizedBibleBook(
  bookOrId: BibleBook | string,
  localeOrVersion?: 'fr' | 'en' | BibleVersionId,
): BibleBook {
  const book = typeof bookOrId === 'string' ? getBibleBook(bookOrId) ?? BIBLE_BOOKS[0] : bookOrId;
  const isEnglish = localeOrVersion === 'en' || localeOrVersion === 'nkjv';
  if (localeOrVersion === 'pdv' && book.id === 'joel') return { ...book, chaptersCount: 4 };
  if (localeOrVersion === 'pdv' && book.id === 'malachie') return { ...book, chaptersCount: 3 };
  if (!isEnglish) return book;
  return {
    ...book,
    name: book.nameEn ?? book.name,
    abbr: book.abbrEn ?? book.abbr,
  };
}

export function getLocalizedBibleBooks(localeOrVersion?: 'fr' | 'en' | BibleVersionId): BibleBook[] {
  return BIBLE_BOOKS.map(book => getLocalizedBibleBook(book, localeOrVersion));
}

export function adjacentChapter(passage: BiblePassage, direction: -1 | 1, version = DEFAULT_BIBLE_VERSION): BiblePassage | undefined {
  const index = BIBLE_BOOKS.findIndex(book => book.id === passage.bookId);
  if (index === -1) return;
  const book = getLocalizedBibleBook(BIBLE_BOOKS[index], version);
  const chapter = passage.chapter + direction;
  if (chapter >= 1 && chapter <= book.chaptersCount) return { bookId: book.id, chapter };
  const adjacentBook = BIBLE_BOOKS[index + direction];
  if (adjacentBook) {
    return { bookId: adjacentBook.id, chapter: direction === 1 ? 1 : getLocalizedBibleBook(adjacentBook, version).chaptersCount };
  }
}

export function parseBibleReference(input: string, version = DEFAULT_BIBLE_VERSION): BiblePassage | undefined {
  const match = /^(.+?\p{L}|\p{L})\.?\s*(\d{1,3})(?:\s*[:.,]\s*(\d{1,3}))?$/u.exec(input.trim());
  if (!match) return;
  const bookName = normalizeBibleText(match[1]).replace(/\s+/g, '');
  const book = BIBLE_BOOKS.find(entry =>
    [entry.id, entry.code, entry.name, entry.abbr, entry.nameEn, entry.abbrEn, entry.id === 'psaumes' ? 'psalm' : undefined]
      .filter((v): v is string => Boolean(v))
      .some(name => normalizeBibleText(name).replace(/\s+/g, '') === bookName),
  );
  if (!book) return;

  const chapter = Number(match[2]);
  const verse = match[3] === undefined ? undefined : Number(match[3]);
  if (book.chaptersCount === 1 && chapter > 1 && verse === undefined) {
    return { bookId: book.id, chapter: 1, verse: chapter };
  }
  if (chapter >= 1 && chapter <= getLocalizedBibleBook(book, version).chaptersCount && verse !== 0) {
    return { bookId: book.id, chapter, verse };
  }
}

export function formatBibleReference(
  book: BibleBook,
  chapter: number,
  numbers: readonly number[],
  localeOrVersion?: 'fr' | 'en' | BibleVersionId,
) {
  const spans: { start: number; end: number }[] = [];
  for (const number of numbers) {
    const last = spans.at(-1);
    if (last && last.end + 1 === number) last.end = number;
    else spans.push({ start: number, end: number });
  }
  const verses = spans.map(({ start, end }) => start === end ? `${start}` : `${start}–${end}`).join(', ');
  const localizedName = getLocalizedBibleBook(book, localeOrVersion).name;
  return `${localizedName} ${chapter}${verses ? `:${verses}` : ''}`;
}

export { getChapterVerses, searchOfflineBible, type OfflineSearchHit } from './bible-corpus';
