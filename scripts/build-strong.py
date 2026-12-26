"""Build the offline Strong index. See data/strong/README.md for inputs."""
from collections import Counter, defaultdict
import html
import json
from pathlib import Path
import re
import sys
import zipfile

DATA = Path(__file__).resolve().parents[1] / 'data'
OUT = DATA / 'strong'
BOOKS = re.findall(r"{ id: '([^']+)', code: '[A-Z0-9]{3}', name: .*?nameEn: '([^']+)'", (DATA / 'bible.ts').read_text())


def read_berean(path):
    # Stream the large sheet. M starts a reference, D identifies the whole verse.
    references, verses = {}, defaultdict(list)
    with zipfile.ZipFile(path) as source:
        strings = [html.unescape(re.sub('<[^>]+>', '', s))
                   for s in source.read('xl/sharedStrings.xml').decode().split('<si>')[1:]]
        with source.open('xl/worksheets/sheet5.xml') as sheet:
            buf = b''
            while chunk := sheet.read(1024 * 1024):
                *rows, buf = (buf + chunk).split(b'</row>')
                for row in rows:
                    cells = {k: strings[int(v)] if b't="s"' in t else v.decode()
                             for k, t, v in re.findall(rb'<c r="([DKLMS])\d+"([^>]*)><v>([^<]+)</v>', row)}
                    key = cells.get(b'D')
                    if key and b'M' in cells:
                        references[key] = cells[b'M'].strip()
                    code = cells.get(b'K') or cells.get(b'L', '')
                    if key and code.isdigit():
                        verses[key].append((int(code), cells.get(b'S', '').strip()))
    return {ref: verses[k] for k, ref in references.items()}


def read_dictionary(path):
    source = Path(path).read_text()
    return json.JSONDecoder().raw_decode(source[source.index('= {') + 2:])[0]


def save(name, obj):
    (OUT / f'{name}.json').write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n')


def french_layout(book, chapters, lsg):
    # In Segond some chapter endings are counted at the start of the next
    # chapter (or vice versa). Psalm superscriptions have their own numbers.
    layout = dict(chapters)
    if book == 'psaumes':
        for ch, rows in chapters.items():
            extra = max(v['number'] for v in lsg[ch]) - len(rows)
            layout[ch] = [[] for _ in range(extra)] + rows
    groups = {
        'exode': [7], 'levitique': [5], 'nombres': [29], '1samuel': [23],
        '2chroniques': [13], 'ecclesiaste': [4, 11], 'cantique': [6],
        'esaie': [8], 'ezechiel': [20], 'osee': [1, 11], 'jonas': [1],
        'michee': [4], 'nahum': [1], 'job': [38],
    }
    for start in groups.get(book, []):
        keys = [str(i) for i in range(start, start + (4 if book == 'job' else 2))]
        remaining = sum((chapters[ch] for ch in keys), [])
        for ch in keys:
            n = max(v['number'] for v in lsg[ch])
            layout[ch], remaining = remaining[:n], remaining[n:]
        assert not remaining
    if book == 'esaie':
        layout['64'] = chapters['64'][1:]
    if book == '1rois':
        layout['22'] = chapters['22'][:43] + chapters['22'][42:]
    return layout


def pdv_layout(book, french, base):
    """PDV follows different chapter breaks from Segond in several books."""
    layout = dict(french)
    # (chapter, new length) moves the boundary between consecutive chapters.
    changes = {
        'genese': [(31, 54)], 'exode': [(21, 37)], 'nombres': [(16, 35)],
        'deuteronome': [(12, 31), (22, 29), (28, 69)], '2samuel': [(18, 32)],
        '1rois': [(4, 20)], '2rois': [(11, 20)], '1chroniques': [(5, 41)],
        '2chroniques': [(1, 18)], 'nehemie': [(3, 38), (9, 37)],
        'jeremie': [(8, 23)], 'daniel': [(3, 33), (5, 30)], 'osee': [(13, 15)],
        'zacharie': [(1, 17)],
    }
    for ch, length in changes.get(book, []):
        first, second = str(ch), str(ch + 1)
        rows = layout[first] + layout[second]
        layout[first], layout[second] = rows[:length], rows[length:]
    if book == '1samuel':
        layout['21'] = [base['20'][-1]] + base['21']
    if book == 'job':
        layout.update({ch: base[ch] for ch in ('38', '39')})
        layout['40'] = base['40'] + base['41'][:8]
        layout['41'] = base['41'][8:]
    if book == 'nehemie':
        layout['7'] = base['7'][:67] + base['7'][68:]
    if book == 'ecclesiaste':
        layout.update({ch: base[ch] for ch in ('11', '12')})
    if book == 'joel':
        layout.update({'2': base['2'][:27], '3': base['2'][27:], '4': base['3']})
    if book == 'malachie':
        layout['3'] = base['3'] + base['4']
    return layout


def words(text):
    return set(re.findall('[a-zà-öø-ÿœ]{3,}', text.lower()))


def train(samples, entries, english):
    # Only suggest a code when a word is strongly predictive across verses.
    # In English require independent confirmation in BSB or Strong's KJV gloss.
    co, freq, df, supported = defaultdict(Counter), Counter(), Counter(), defaultdict(set)
    for text, rows in samples:
        terms = words(text)
        codes = {code for code, _ in rows}
        df.update(terms)
        freq.update(codes)
        for word in terms:
            co[word].update(codes)
        if english:
            for code, gloss in rows:
                supported[code].update(words(gloss))
    result = {}
    for word, counts in sorted(co.items()):
        ranked = sorted(((2 * n / (df[word] + freq[code]), code) for code, n in counts.items()
                         if code in entries), reverse=True)
        if not ranked:
            continue
        score, code = ranked[0]
        hits = counts[code]
        if english and word not in supported[code] and word not in words(entries[code].get('kjv_def', '')):
            continue
        if hits < (2 if english else 5) or hits / df[word] < .68 or score < .12:
            continue
        if len(ranked) == 1 or score > 1.5 * ranked[1][0]:
            result[word] = code
    return result


def build(refs, hebrew, greek):
    assert len(BOOKS) == 66 and len(refs) >= 31102
    OUT.mkdir(exist_ok=True)
    loaders = []
    by_book = defaultdict(lambda: defaultdict(list))
    for ref, row in refs.items():
        if ':' in ref:
            book, number = ref.rsplit(' ', 1)
            ch, verse = number.split(':')
            verses = by_book[book][ch]
            assert len(verses) + 1 == int(verse), ref
            verses.append(row)
    for prefix, entries, books in [('H', hebrew, BOOKS[:39]), ('G', greek, BOOKS[39:])]:
        dictionary = {int(key[1:]): entry for key, entry in entries.items() if key[1:].isdigit()}
        samples = {'fr': [], 'en': []}
        for book, name in books:
            chapters = by_book['Psalm' if name == 'Psalms' else name]
            assert chapters, name
            def corpus(suffix):
                return json.loads((DATA / f'bible-corpus{suffix}' / f'{book}.json').read_text())
            lsg = corpus('')
            french = french_layout(book, chapters, lsg)
            index = {}
            pdv = pdv_layout(book, french, chapters)
            for version, layout, text in [('nkjv', chapters, corpus('-nkjv')), ('lsg', french, lsg),
                                          ('pdv', pdv, corpus('-pdv'))]:
                lang = 'en' if version == 'nkjv' else 'fr'
                for ch, rows in layout.items():
                    for v in text.get(ch, []):
                        if 1 <= v['number'] <= len(rows):
                            samples[lang].append((v['text'], rows[v['number'] - 1]))
                    if lang == 'fr' and rows == chapters.get(ch):
                        continue
                    index[(version if lang == 'fr' else '') + ch] = [
                        [code for code, _ in row if code in dictionary] for row in rows]
            save(book, index)
            loaders.append(f"  '{book}': () => require('./{book}.json'),")
        for lang, data in samples.items():
            matches = train(data, dictionary, lang == 'en')
            print(prefix, lang, len(matches))
            save(prefix + '-' + lang, matches)
        save(prefix, {n: [entry.get('lemma', ''), entry.get('translit') or entry.get('xlit', ''),
                          (entry.get('strongs_def') or entry.get('kjv_def') or '').strip(),
                          entry.get('kjv_def', '').strip(),
                          list(dict.fromkeys(re.findall('[HG][0-9]+', entry.get('derivation', ''))))]
                      for n, entry in sorted(dictionary.items())})
    (OUT / 'books.ts').write_text('// Generated by scripts/build-strong.py for Metro.\n'
        'export const strongBooks: Record<string, () => Record<string, number[][]>> = {\n'
        + '\n'.join(loaders) + '\n};\n')


if __name__ == '__main__':
    build(read_berean(sys.argv[1]), read_dictionary(sys.argv[2]), read_dictionary(sys.argv[3]))
