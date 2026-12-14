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

const {
  SAF_RECUEIL,
  SAF_CANTIQUES,
  SAF_CATEGORIES,
  getCantiqueByNumber,
  adjacentCantique,
  searchCantiques,
  formatCantiqueShare,
} = require('../data/cantiques.ts');
const { parseBibleReference } = require('../lib/bible-reference.ts');

test('SAF dataset exposes all 655 hymns cleanly numbered 1..655 with non-empty lyrics', () => {
  assert.equal(SAF_RECUEIL.id, 'saf');
  assert.equal(SAF_RECUEIL.code, 'SAF');
  assert.equal(SAF_RECUEIL.total, 655);
  assert.equal(SAF_CANTIQUES.length, 655);
  assert.ok(SAF_CATEGORIES.length >= 40);

  for (let i = 0; i < SAF_CANTIQUES.length; i++) {
    const hymn = SAF_CANTIQUES[i];
    assert.equal(hymn.number, i + 1);
    assert.equal(hymn.id, `saf-${i + 1}`);
    assert.ok(hymn.title.length > 0, `Empty title for #${hymn.number}`);
    assert.ok(hymn.pdfPage >= 9, `Invalid pdfPage for #${hymn.number}`);
    assert.ok(hymn.sections.length > 0, `Missing sections for #${hymn.number}`);
    for (const section of hymn.sections) {
      assert.ok(['verse', 'chorus'].includes(section.type));
      assert.ok(section.lines.length > 0, `Empty section lines in #${hymn.number}`);
    }
  }
});

test('cantique lookup and adjacent navigation respect recueil boundaries', () => {
  const first = getCantiqueByNumber(1);
  assert.equal(first?.title, "Qu'on batte des mains");
  assert.equal(adjacentCantique(1, -1), undefined);
  assert.equal(adjacentCantique(1, 1)?.number, 2);

  const c45 = getCantiqueByNumber(45);
  assert.equal(c45?.title, 'Quand le vol de la tempête');
  assert.ok(c45?.sections.some(sec => sec.type === 'chorus' && sec.lines.length === 4));

  const last = getCantiqueByNumber(655);
  assert.ok(last);
  assert.equal(adjacentCantique(655, 1), undefined);
  assert.equal(adjacentCantique(655, -1)?.number, 654);

  assert.equal(getCantiqueByNumber(0), undefined);
  assert.equal(getCantiqueByNumber(656), undefined);
  assert.equal(getCantiqueByNumber(Number.NaN), undefined);
});

test('cantique search matches numbers, titles, lyrics without accents, and categories', () => {
  assert.equal(searchCantiques('').length, 655);

  const numHits = searchCantiques('#45');
  assert.equal(numHits[0]?.number, 45);
  assert.ok(numHits.some(h => h.number === 450));

  const nHits = searchCantiques('N° 45');
  assert.equal(nHits[0]?.number, 45);

  const lyricHits = searchCantiques('bienfaits de Dieu');
  assert.ok(lyricHits.some(h => h.number === 45));

  const accentHits = searchCantiques('eternel');
  assert.ok(accentHits.length > 0);

  const noelHits = searchCantiques('', 'Noël');
  assert.ok(noelHits.length >= 10);
  assert.ok(noelHits.every(h => h.categories.includes('Noël')));

  assert.equal(searchCantiques('zzzzmotintrouvable999').length, 0);
});

test('formatCantiqueShare produces clean shareable text and bible references resolve', () => {
  const c45 = getCantiqueByNumber(45);
  const text = formatCantiqueShare(c45);
  assert.match(text, /^Cantique SAF N° 45 — Quand le vol de la tempête/);
  assert.match(text, /Couplet 1/);
  assert.match(text, /Refrain/);
  assert.match(text, /Compte les bienfaits de Dieu/);
  assert.match(text, /Koinonia/);

  const first = getCantiqueByNumber(1);
  assert.deepEqual(parseBibleReference(first.reference), { bookId: 'psaumes', chapter: 47, verse: undefined });

  const last = getCantiqueByNumber(655);
  assert.deepEqual(parseBibleReference(last.reference), { bookId: '1corinthiens', chapter: 13, verse: 7 });
});

test('BibleScreen integrates CantiquesTab without upcoming placeholder', () => {
  const src = fs.readFileSync(path.join(__dirname, '../components/BibleScreen.tsx'), 'utf8');
  assert.ok(src.includes('<CantiquesTab'), 'BibleScreen must render CantiquesTab');
  assert.ok(!src.includes('upcomingBadge'), 'upcomingBadge should be removed');
  assert.ok(!src.includes('Prochainement'), 'Prochainement placeholder should be removed');
  assert.ok(src.includes('selectedCantique !== null'), 'detailOpen should activate on cantique detail view');
});
