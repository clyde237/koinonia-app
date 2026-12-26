import type { BibleBook, BibleVerse, BibleVersionId } from '../data/bible';
import { strongBooks } from '../data/strong/books';

type Entry = [lemma: string, transliteration: string, definition: string, translation: string, roots: string[]];
type WordIndex = Record<string, number>;
export type StrongPart = { text: string; code?: string };
export type StrongVerse = { parts: StrongPart[]; codes: string[] };

const french: Record<string, string> = {
  H1: 'Père, ancêtre.', H430: 'Dieu. Selon le contexte, des dieux ou des êtres divins.',
  H7225: 'Commencement, première partie, origine.', H1254: 'Créer, donner l’existence.',
  H8064: 'Ciel, cieux.', H776: 'Terre, pays, sol.', H216: 'Lumière, clarté.',
  H7307: 'Souffle, vent ou esprit.', H3068: 'Nom propre du Dieu d’Israël, souvent rendu par « l’Éternel ».',
  H7965: 'Paix, bien-être, intégrité.', H7462: 'Faire paître, conduire un troupeau.',
  H2091: 'Or, métal précieux.', H1697: 'Parole, chose ou affaire.',
  G5552: 'Fait d’or, en or, doré.', G5557: 'Or, métal précieux.',
  G32: 'Messager, ange.', G2379: 'Autel sur lequel on présente une offrande.',
  G3031: 'Encensoir, récipient pour brûler des parfums.', G2368: 'Encens, parfum que l’on brûle.',
  G4335: 'Prière, demande adressée à Dieu.', G40: 'Saint, consacré, mis à part.',
  G2362: 'Trône, siège royal.', G2316: 'Dieu, divinité.', G3056: 'Parole, discours, raison.',
  G746: 'Début, origine, principe.', G25: 'Aimer, témoigner de l’amour.', G26: 'Amour, affection, bienveillance.',
  G4102: 'Foi, confiance, fidélité.', G4100: 'Croire, mettre sa confiance en quelqu’un.',
  G2889: 'Monde, univers, humanité selon le contexte.', G5207: 'Fils, descendant.',
  G3439: 'Unique en son genre, enfant unique.', G1325: 'Donner, accorder, offrir.',
  G2222: 'Vie.', G166: 'Éternel, qui dure pour toujours.', G622: 'Perdre, détruire ou périr.',
  G2424: 'Jésus, forme grecque du nom Josué.', G5547: 'Christ, Messie, celui qui a reçu l’onction.',
  G2962: 'Seigneur, maître.', G4151: 'Esprit, souffle, vent.', G5485: 'Grâce, faveur, bienveillance.',
  G3962: 'Père, ancêtre.', G5457: 'Lumière, clarté.', G2588: 'Cœur, siège des pensées et des sentiments.',
};

export function strongEntry(code: string) {
  if (!/^[HG][1-9][0-9]{0,3}$/.test(code)) return;
  const entries: Record<string, Entry> = code[0] === 'H' ? require('../data/strong/H.json') : require('../data/strong/G.json');
  const entry = entries[code.slice(1)];
  if (!entry) return;
  const [lemma, transliteration, definition, translation, roots] = entry;
  return { code, lemma, transliteration, definition: definition || translation, translation,
    french: french[code], roots: roots.filter(root => root !== code) };
}

// Explicit equivalents complement the conservative corpus index. Each candidate
// must also occur in the original verse, once for each displayed occurrence.
const equivalents: Record<string, WordIndex> = {
  Hfr: { commencement: 7225, créa: 1254, crée: 1254, créé: 1254, cieux: 8064, ciel: 8064,
    terre: 776, dieu: 430, éternel: 3068, berger: 7462, paix: 7965, lumière: 216, or: 2091 },
  Hen: { beginning: 7225, created: 1254, heavens: 8064, heaven: 8064, earth: 776, god: 430, shepherd: 7462 },
  Gfr: { or: 5552, encensoir: 3031, 'brûle-parfum': 3031, parfums: 2368, prières: 4335, saints: 40,
    autel: 2379, trône: 2362, ange: 32, commencement: 746, parole: 3056, dieu: 2316, aimé: 25,
    amour: 26, monde: 2889, donné: 1325, fils: 5207, unique: 3439, croit: 4100, croient: 4100,
    vie: 2222, éternelle: 166, périsse: 622, foi: 4102, grâce: 5485, jésus: 2424, christ: 5547 },
  Gen: { golden: 5552, gold: 5557, censer: 3031, altar: 2379, prayers: 4335, incense: 2368,
    angel: 32, word: 3056, beginning: 746, god: 2316, loved: 25, love: 26, gave: 1325,
    world: 2889, son: 5207, believes: 4100, perish: 622, everlasting: 166, life: 2222 },
};

function annotate(text: string, numbers: number[], prefix: string, lang: string, index: WordIndex): StrongVerse {
  const remaining = numbers.slice();
  const parts: StrongPart[] = [];
  let start = 0;
  const known = equivalents[prefix + lang];
  for (const match of text.matchAll(/brûle-parfum|[a-zà-öø-ÿœ]+/gi)) {
    const word = match[0].toLowerCase();
    const end = match.index + match[0].length;
    let code = known[word] ?? index[word];
    if (lang === 'fr' && word === 'or') {
      if (!/(?:d['’]|l['’]|\ben |\bun )$/i.test(text.slice(0, match.index))) continue;
      if (prefix === 'G' && !numbers.includes(5552)) code = 5557;
    }
    const at = remaining.indexOf(code);
    if (at < 0) continue;
    remaining.splice(at, 1);
    if (match.index > start) parts.push({ text: text.slice(start, match.index) });
    parts.push({ text: match[0], code: prefix + code });
    start = end;
  }
  if (start < text.length) parts.push({ text: text.slice(start) });
  return { parts, codes: [...new Set(numbers)].map(n => prefix + n) };
}

export function strongChapter(book: BibleBook, chapter: number, version: BibleVersionId, verses: BibleVerse[]) {
  const result = new Map<number, StrongVerse>();
  const data = strongBooks[book.id]?.();
  const english = version === 'nkjv';
  const rows = data?.[version + chapter] || data?.[chapter];
  if (!rows) return result;
  const hebrew = book.testament === 'AT';
  const index: WordIndex = hebrew
    ? english ? require('../data/strong/H-en.json') : require('../data/strong/H-fr.json')
    : english ? require('../data/strong/G-en.json') : require('../data/strong/G-fr.json');
  for (const verse of verses) {
    const numbers = rows[verse.number - 1];
    if (numbers?.length) result.set(verse.number, annotate(verse.text, numbers, hebrew ? 'H' : 'G', english ? 'en' : 'fr', index));
  }
  return result;
}
