/** @jsxImportSource react */
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { strongEntry } from '../lib/bible-strong';
import { useLanguage } from '../lib/LanguageContext';
import { useTheme } from '../lib/ThemeContext';
import { fonts } from '../lib/theme';

export type StrongSelection = {
  reference: string;
  codes: string[];
  code?: string;
  word?: string;
};

export function StrongSheet({ selection, close }: { selection: StrongSelection; close: () => void }) {
  const { colors: c } = useTheme();
  const { locale } = useLanguage();
  const fr = locale === 'fr';
  const insets = useSafeAreaInsets();
  const [history, setHistory] = useState<string[]>(selection.code ? [selection.code] : []);
  const current = history.at(-1);
  const entry = current && strongEntry(current);
  const back = () => history.length ? setHistory(history.slice(0, -1)) : close();
  const text = { color: c.text, fontFamily: fonts.body, fontSize: 16, lineHeight: 25 };
  const label = { color: c.muted, fontFamily: fonts.medium, fontSize: 13 };
  const link = { color: c.action, fontFamily: fonts.bold };
  const closeLabel = fr ? 'Fermer' : 'Close';

  function row(code: string) {
    const item = strongEntry(code);
    if (!item) return null;
    return (
      <Pressable key={code} accessibilityRole="button" onPress={() => setHistory([...history, code])}
        style={[s.row, { borderColor: c.divider }]}>
        <Text style={[link, { minWidth: 57 }]}>{code}</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontSize: 19 }}>{item.lemma} · {item.transliteration}</Text>
          <Text style={label} numberOfLines={2}>{(fr && item.french) || item.translation || item.definition}</Text>
        </View>
        <ChevronRight color={c.action} size={18} />
      </Pressable>
    );
  }

  return (
    <Modal transparent animationType="fade" visible onRequestClose={back} statusBarTranslucent>
      <View style={s.overlay}>
        <Pressable accessibilityLabel={closeLabel} accessibilityRole="button" style={StyleSheet.absoluteFill} onPress={close} />
        <View accessibilityViewIsModal style={[s.sheet, { backgroundColor: c.surface, paddingBottom: Math.max(20, insets.bottom) }]}>
          <View style={s.header}>
            {entry ? (
              <Pressable accessibilityLabel={fr ? 'Retour' : 'Back'} accessibilityRole="button" style={s.button} onPress={back}>
                <ChevronLeft color={c.action} />
              </Pressable>
            ) : null}
            <Text style={[link, { flex: 1 }]}>S#  ·  {selection.reference}</Text>
            <Pressable accessibilityLabel={closeLabel} accessibilityRole="button" style={s.button} onPress={close}>
              <X color={c.text} size={22} />
            </Pressable>
          </View>
          <ScrollView key={current ?? 'list'} contentContainerStyle={s.body}>
            {entry ? (
              <>
                <Text style={label}>
                  {entry.code}  ·  {entry.code.startsWith('G') ? (fr ? 'Grec' : 'Greek') : (fr ? 'Hébreu / araméen' : 'Hebrew / Aramaic')}
                  {current === selection.code && selection.word ? '  ·  ' + selection.word : ''}
                </Text>
                <Text style={{ color: c.text, fontSize: 34, textAlign: 'left' }}>{entry.lemma}</Text>
                <Text style={[link, { fontSize: 19 }]}>{entry.transliteration}</Text>
                {fr && entry.french ? <Text style={text}>{entry.french}</Text> : null}
                <Text style={label}>{fr ? 'Définition de Strong (anglais)' : 'Strong’s definition'}</Text>
                <Text style={text}>{entry.definition}</Text>
                {entry.translation && entry.translation !== entry.definition ? (
                  <>
                    <Text style={label}>{fr ? 'Traductions dans la KJV' : 'KJV translations'}</Text>
                    <Text style={text}>{entry.translation}</Text>
                  </>
                ) : null}
                {entry.roots.some(strongEntry) ? (
                  <>
                    <Text style={label}>{fr ? 'Origine du mot' : 'Word origin'}</Text>
                    {entry.roots.map(row)}
                  </>
                ) : null}
              </>
            ) : (
              <>
                <Text style={label}>{fr ? 'Mots du verset de référence (BSB)' : 'Words in the reference verse (BSB)'}</Text>
                {selection.codes.map(row)}
              </>
            )}
            <Text style={[label, { fontSize: 12 }]}>Berean Standard Bible · Strong’s Concordance · © Open Scriptures 2009–2010 (CC BY-SA) · {fr ? 'Données adaptées' : 'Adapted data'}</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.48)' },
  sheet: { maxHeight: '82%', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20 },
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  button: { height: 44, width: 44, justifyContent: 'center', alignItems: 'center' },
  body: { gap: 10, paddingBottom: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth },
});
