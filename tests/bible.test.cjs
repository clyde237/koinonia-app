const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (loadedModule, file) => {
  loadedModule._compile(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText,
    file
  );
};

const bible = require('../data/bible.ts');
const { getChapterVerses, searchOfflineBible } = require('../data/bible-corpus.ts');
const library = require('../lib/bible-library.ts');

test('all 66 books and 1189 chapters are completely present with 31170 verses', () => {
  assert.equal(bible.BIBLE_BOOKS.length, 66);

  let chaptersCount = 0;
  let versesCount = 0;

  for (const book of bible.BIBLE_BOOKS) {
    for (let c = 1; c <= book.chaptersCount; c++) {
      const verses = getChapterVerses(book.id, c);
      assert.ok(verses.length > 0, `Missing verses for ${book.name} ${c}`);
      assert.equal(verses[0].number, 1);
      assert.equal(verses.at(-1).number, verses.length);
      chaptersCount++;
      versesCount += verses.length;
    }
  }

  assert.equal(chaptersCount, 1189);
  assert.equal(versesCount, 31170);

  // Check landmark passages
  const gen1 = getChapterVerses('genese', 1);
  assert.equal(gen1[0].text, 'Au commencement, Dieu créa les cieux et la terre.');

  const jean15 = getChapterVerses('jean', 15);
  assert.equal(jean15.length, 27);
  assert.match(jean15[4].text, /Je suis le cep, vous êtes les sarments/);

  const ps119 = getChapterVerses('psaumes', 119);
  assert.equal(ps119.length, 176);

  const apoc22 = getChapterVerses('apocalypse', 22);
  assert.equal(apoc22.length, 21);
  assert.equal(apoc22.at(-1).text, 'Que la grâce du Seigneur Jésus soit avec tous!');
});

test('references and navigation respect canonical book boundaries', () => {
  assert.deepEqual(bible.parseBibleReference('Ésaïe 40:31'), { bookId: 'esaie', chapter: 40, verse: 31 });
  assert.deepEqual(bible.parseBibleReference('1 Co 13.4'), { bookId: '1corinthiens', chapter: 13, verse: 4 });
  assert.deepEqual(bible.parseBibleReference('Jn.3:16'), { bookId: 'jean', chapter: 3, verse: 16 });
  assert.deepEqual(bible.parseBibleReference('Jude 3'), { bookId: 'jude', chapter: 1, verse: 3 });
  assert.equal(bible.parseBibleReference('Jean 22:1'), undefined);
  assert.equal(bible.parseBibleReference('Jean 3:0'), undefined);

  assert.equal(bible.adjacentChapter({ bookId: 'genese', chapter: 1 }, -1), undefined);
  assert.equal(bible.adjacentChapter({ bookId: 'apocalypse', chapter: 22 }, 1), undefined);
  assert.deepEqual(bible.adjacentChapter({ bookId: 'genese', chapter: 50 }, 1), { bookId: 'exode', chapter: 1 });
  assert.deepEqual(bible.adjacentChapter({ bookId: 'exode', chapter: 1 }, -1), { bookId: 'genese', chapter: 50 });

  assert.equal(bible.formatBibleReference(bible.getBibleBook('jean'), 15, [2, 3, 5, 7, 8]), 'Jean 15:2–3, 5, 7–8');
});

test('offline search finds key scripture without errors', () => {
  const hits = searchOfflineBible('cep sarments');
  assert.ok(hits.length > 0);
  const foundJn15 = hits.some(h => h.bookId === 'jean' && h.chapter === 15 && h.number === 5);
  assert.ok(foundJn15, 'Should find Jean 15:5');

  const empty = searchOfflineBible('unmotinexistantxyz987');
  assert.equal(empty.length, 0);
});

test('reading position, highlights and font size can be saved and reloaded', async () => {
  await library.saveBiblePosition('reader-test', { bookId: 'romains', chapter: 8 });
  const pos = await library.loadBiblePosition('reader-test');
  assert.deepEqual(pos, { bookId: 'romains', chapter: 8 });

  await library.saveBibleFontSize('reader-test', 'large');
  const size = await library.loadBibleFontSize('reader-test');
  assert.equal(size, 'large');

  await library.saveBibleHighlights('reader-test', 'romains', 8, new Set([28, 31]));
  const highlights = await library.loadBibleHighlights('reader-test', 'romains', 8);
  assert.deepEqual([...highlights], [28, 31]);

  await library.saveBibleHighlights('reader-test', 'romains', 8, new Set());
  const cleared = await library.loadBibleHighlights('reader-test', 'romains', 8);
  assert.equal(cleared.size, 0);
});

test('PDV 2017 Bible corpus loads all 66 books cleanly and supports version switching and search', async () => {
  for (const book of bible.BIBLE_BOOKS) {
    const firstChapter = getChapterVerses(book.id, 1, 'pdv');
    assert.ok(firstChapter.length > 0, `Missing PDV 2017 chapter 1 for ${book.name}`);
    for (const verse of firstChapter) {
      assert.ok(!/<[^>]+>/.test(verse.text), `Unexpected HTML tag in PDV ${book.id} 1:${verse.number}`);
    }
  }

  const lsgGen1 = getChapterVerses('genese', 1, 'lsg');
  const pdvGen1 = getChapterVerses('genese', 1, 'pdv');
  assert.equal(lsgGen1[0].text, 'Au commencement, Dieu créa les cieux et la terre.');
  assert.equal(pdvGen1[0].text, 'Au commencement, Dieu crée le ciel et la terre.');

  const pdvHits = searchOfflineBible('commencement', { version: 'pdv', bookId: 'genese', limit: 5 });
  assert.ok(pdvHits.some(h => h.bookId === 'genese' && h.chapter === 1 && h.number === 1));

  assert.equal(await library.loadBibleVersion('reader-pdv-default'), 'lsg');
  await library.saveBibleVersion('reader-pdv-test', 'pdv');
  assert.equal(await library.loadBibleVersion('reader-pdv-test'), 'pdv');
});

test('NKJV English corpus validates all 66 books, 1189 chapters, 31102 verses, localized names, references, and FR/EN switching', async () => {
  let chapters = 0;
  let verses = 0;
  for (const book of bible.BIBLE_BOOKS) {
    assert.ok(book.nameEn, `Missing English name for ${book.id}`);
    assert.ok(book.abbrEn, `Missing English abbr for ${book.id}`);
    for (let c = 1; c <= book.chaptersCount; c++) {
      const list = getChapterVerses(book.id, c, 'nkjv');
      assert.ok(list.length > 0, `Missing NKJV verses for ${book.nameEn} ${c}`);
      assert.equal(list[0].number, 1);
      for (const item of list) {
        assert.ok(typeof item.text === 'string' && item.text.trim().length > 0);
        assert.ok(!/\uFFFD/.test(item.text));
      }
      chapters++;
      verses += list.length;
    }
  }
  assert.equal(chapters, 1189);
  assert.equal(verses, 31102);

  // Conservation du passage par identifiant lors du basculement FR <-> EN
  const frJohn15 = getChapterVerses('jean', 15, 'lsg');
  const enJohn15 = getChapterVerses('jean', 15, 'nkjv');
  assert.match(frJohn15[4].text, /Je suis le cep/);
  assert.match(enJohn15[4].text, /I am the vine, you are the branches/i);

  // Noms de livres localisés, parsing d'abréviations anglaises et recherche hors ligne
  assert.equal(bible.getLocalizedBibleBook('genese', 'en').name, 'Genesis');
  assert.equal(bible.getLocalizedBibleBook('apocalypse', 'nkjv').name, 'Revelation');
  assert.deepEqual(bible.parseBibleReference('John 15:4'), { bookId: 'jean', chapter: 15, verse: 4 });
  assert.deepEqual(bible.parseBibleReference('Psalm 23:1'), { bookId: 'psaumes', chapter: 23, verse: 1 });
  assert.equal(
    bible.formatBibleReference(bible.getBibleBook('jean'), 15, [4, 5], 'nkjv'),
    'John 15:4–5',
  );

  const hits = searchOfflineBible('vine branches', { version: 'nkjv', bookId: 'jean', limit: 5 });
  assert.ok(hits.some(h => h.bookId === 'jean' && h.bookName === 'John' && h.chapter === 15 && h.number === 5));

  // Bascule FR -> EN -> FR : préférence française préservée
  await library.saveBibleVersion('reader-switch', 'pdv');
  assert.equal(await library.loadPreferredFrenchBibleVersion('reader-switch'), 'pdv');
  await library.saveBibleVersion('reader-switch', 'nkjv');
  assert.equal(await library.loadBibleVersion('reader-switch'), 'nkjv');
  assert.equal(await library.loadPreferredFrenchBibleVersion('reader-switch'), 'pdv');
});

const { strongChapter, strongEntry } = require('../lib/bible-strong.ts');

function annotated(bookId, chapter, verse, version) {
  const verses = getChapterVerses(bookId, chapter, version);
  const source = verses.find(v => v.number === verse).text;
  const result = strongChapter(bible.getBibleBook(bookId), chapter, version, verses).get(verse);
  if (result) assert.equal(result.parts.map(p => p.text).join(''), source);
  return result;
}

test('Strong G5552 follows both gold references in Revelation 8:3 in each edition', () => {
  for (const version of Object.keys(bible.BIBLE_VERSIONS)) {
    const verse = annotated('apocalypse', 8, 3, version);
    const word = version === 'nkjv' ? 'golden' : 'or';
    assert.deepEqual(verse.parts.filter(p => p.code === 'G5552').map(p => p.text), [word, word]);
    assert.equal(verse.codes.filter(code => code === 'G5552').length, 1);
    assert.ok(!annotated('apocalypse', 8, 4, version).codes.includes('G5552'));
  }
  const gold = strongEntry('G5552');
  assert.equal(gold.lemma, 'χρύσεος');
  assert.equal(gold.transliteration, 'chrýseos');
  assert.match(gold.french, /d’or/);
  assert.match(gold.definition, /gold/);
  assert.equal(strongEntry(gold.roots[0]).code, 'G5557');
  assert.notEqual(strongEntry('H5552').lemma, gold.lemma);
  assert.equal(strongEntry('G9999'), undefined);
  assert.equal(strongEntry('5552'), undefined);
});

test('Strong follows verse numbers and edition-specific boundaries, including superscriptions', () => {
  for (const version of Object.keys(bible.BIBLE_VERSIONS)) {
    const genesis = annotated('genese', 1, 1, version);
    assert.deepEqual(genesis.parts.filter(p => p.code).map(p => p.code), ['H7225', 'H430', 'H1254', 'H8064', 'H776']);
    assert.ok(annotated('jean', 1, 1, version).parts.some(p => p.code === 'G3056'));
  }
  assert.equal(annotated('psaumes', 3, 1, 'lsg'), undefined);
  assert.deepEqual(annotated('psaumes', 3, 2, 'pdv').codes, annotated('psaumes', 3, 1, 'nkjv').codes);
  assert.deepEqual(annotated('joel', 4, 1, 'pdv').codes, annotated('joel', 3, 1, 'nkjv').codes);
  assert.deepEqual(annotated('jean', 1, 21, 'pdv').codes, annotated('jean', 1, 21, 'nkjv').codes);
  assert.equal(annotated('jean', 5, 4, 'lsg'), undefined);
});

test('Strong never changes source text, invents an occurrence or links to a missing entry', () => {
  const checked = new Set();
  for (const version of Object.keys(bible.BIBLE_VERSIONS)) {
    for (const book of bible.getLocalizedBibleBooks(version)) {
      for (let ch = 1; ch <= book.chaptersCount; ch++) {
        const verses = getChapterVerses(book.id, ch, version);
        const result = strongChapter(book, ch, version, verses);
        assert.ok(result.size > 0, book.id + ' ' + ch + ' ' + version);
        for (const v of verses) {
          const row = result.get(v.number);
          if (!row) continue;
          assert.equal(row.parts.map(p => p.text).join(''), v.text);
          for (const p of row.parts) if (p.code) assert.ok(row.codes.includes(p.code));
          for (const code of row.codes) checked.add(code);
        }
      }
    }
  }
  assert.ok(checked.size > 12000);
  for (const code of checked) {
    const entry = strongEntry(code);
    assert.ok(entry?.lemma && entry.definition, code);
  }
});

test('PDV readers can reach Joel 4 and skip the absent Malachi 4', async () => {
  const joel = { bookId: 'joel', chapter: 4 };
  assert.deepEqual(bible.parseBibleReference('Joël 4', 'pdv'), { ...joel, verse: undefined });
  assert.deepEqual(bible.adjacentChapter({ bookId: 'joel', chapter: 3 }, 1, 'pdv'), joel);
  assert.equal(bible.parseBibleReference('Malachie 4', 'pdv'), undefined);
  assert.deepEqual(bible.adjacentChapter({ bookId: 'malachie', chapter: 3 }, 1, 'pdv'), { bookId: 'matthieu', chapter: 1 });
  assert.equal(bible.parseBibleReference('Malachie 4', 'lsg').chapter, 4);
  await library.saveBiblePosition('pdv-reader', joel);
  assert.deepEqual(await library.loadBiblePosition('pdv-reader'), joel);
});
