/** @jsxImportSource react */
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, Download, FileText, Film, Headphones, X } from 'lucide-react-native';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';
import { controls, fonts } from '../lib/theme';
import type { DownloadFormat } from '../lib/breakfast-api';
import { saveBreakfastToDevice } from '../lib/breakfast-device-downloads';
import type { BreakfastItem } from '../data/breakfasts';

export type DownloadRequest = {
  item: BreakfastItem;
  mode: 'watch' | 'read' | 'all';
};

const options = [
  { format: 'video', label: 'Vidéo', extension: 'MP4', field: 'videoUrl', icon: Film },
  { format: 'audio', label: 'Audio', extension: 'MP3', field: 'audioUrl', icon: Headphones },
  { format: 'pdf', label: 'Document', extension: 'PDF', field: 'pdfUrl', icon: FileText },
] as const;

export function DownloadModal({ request: { item, mode }, onClose }: {
  request: DownloadRequest;
  onClose: () => void;
}) {
  const { colors: c, isDark } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<DownloadFormat>();
  const [saved, setSaved] = useState<DownloadFormat[]>([]);
  const [error, setError] = useState('');
  const shownOptions = options.filter(({ format }) => {
    if (item.format === 'video') return format === 'video' || (format === 'audio' && !!item.audioUrl);
    return mode === 'all' || (mode === 'read' ? format === 'pdf' : format !== 'pdf');
  });

  const select = async (format: DownloadFormat) => {
    setBusy(format);
    setError('');
    try {
      if (await saveBreakfastToDevice(item, format)) {
        setSaved(formats => [...formats, format]);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Le téléchargement a échoué.');
    } finally {
      setBusy(undefined);
    }
  };

  const close = () => { if (!busy) onClose(); };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <View style={s.root}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={close} disabled={!!busy} style={s.scrim} />
        <View accessibilityViewIsModal style={[s.sheet, { backgroundColor: isDark ? c.surfaceRaised : c.canvas, paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={[s.handle, { backgroundColor: c.divider }]} />
          <View style={s.header}>
            <View style={s.grow}>
              <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>{t('breakfasts.download')}</Text>
              <Text style={[s.subtitle, { color: c.muted }]}>{item.title}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} disabled={!!busy} onPress={close} style={[s.close, { backgroundColor: c.surface, borderColor: c.divider }]}>
              <X size={22} color={c.text} strokeWidth={1.8} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={s.body}>
            <Text style={[s.subtitle, { color: c.muted }]}>
              Choisissez un emplacement au premier enregistrement. Vos fichiers seront dans Koinonia et les vidéos aussi dans la galerie.
            </Text>
            {shownOptions.map(({ format, label, extension, field, icon: Icon }) => {
              const downloaded = saved.includes(format);
              const available = !!item[field] || (format === 'video' && !!item.localVideoUri) || downloaded;
              const downloading = busy === format;
              const disabled = !!busy || !available || downloaded;
              return (
                <Pressable
                  key={format}
                  accessibilityRole="button"
                  accessibilityState={{ disabled, busy: downloading }}
                  disabled={disabled}
                  onPress={() => { void select(format); }}
                  style={({ pressed }) => [s.option, { backgroundColor: c.surface, borderColor: c.divider }, pressed && s.pressed]}
                >
                  <View style={[s.optionIcon, { backgroundColor: c.mint }]}>
                    <Icon size={22} color={c.action} strokeWidth={1.8} />
                  </View>
                  <View style={s.grow}>
                    <Text style={[s.optionTitle, { color: c.text }]}>{label} · {extension}</Text>
                    <Text accessibilityLiveRegion="polite" style={[s.subtitle, { color: c.muted }]}>
                      {downloaded ? (format === 'video' ? 'Enregistré dans Koinonia et dans la galerie' : 'Enregistré dans Koinonia')
                        : downloading ? 'Enregistrement en cours…' : available ? 'Télécharger le fichier' : 'Indisponible'}
                    </Text>
                  </View>
                  {downloading ? <ActivityIndicator color={c.action} /> : downloaded ? <Check size={21} color={c.action} /> : available ? <Download size={21} color={c.action} /> : null}
                </Pressable>
              );
            })}
            {!!error && <Text accessibilityRole="alert" style={[s.error, { color: c.text }]}>{error}</Text>}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(5,9,16,0.65)' },
  sheet: { width: '100%', maxWidth: 600, maxHeight: '90%', alignSelf: 'center', borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: 'hidden' },
  handle: { width: 36, height: 4, borderRadius: 4, alignSelf: 'center', marginTop: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 24, paddingRight: 16, paddingVertical: 12 },
  grow: { flex: 1 },
  title: { fontFamily: fonts.heading, fontSize: 18, lineHeight: 25 },
  subtitle: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, marginTop: 2 },
  close: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 24, paddingBottom: 12, gap: 10 },
  option: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 16, borderWidth: 1 },
  optionIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  optionTitle: { fontFamily: fonts.heading, fontSize: 14, lineHeight: 20 },
  pressed: { opacity: controls.pressedOpacity },
  error: { fontFamily: fonts.medium, paddingVertical: 8, fontSize: 13, lineHeight: 19 },
});
