/** @jsxImportSource react */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BookOpen, Download, Play, Share2 } from 'lucide-react-native';
import { fonts } from '../lib/theme';
import { useLanguage } from '../lib/LanguageContext';

type Actions = {
  onWatch?: () => void;
  onRead?: () => void;
  onShare: () => void;
  onDownload: () => void;
};

export function BreakfastCardActions({ onWatch, onRead, onShare, onDownload }: Actions) {
  const { t } = useLanguage();
  return (
    <View style={s.actions}>
      {(onWatch || onRead) && (
        <View style={s.primaryRow}>
          {onWatch && (
            <Pressable accessibilityRole="button" onPress={onWatch} style={({ pressed }) => [s.labelButton, s.primary, pressed && s.pressed]}>
              <Play size={19} color="#0B2929" fill="#0B2929" />
              <Text style={[s.label, s.primaryText]}>{t('breakfasts.playVideo')}</Text>
            </Pressable>
          )}
          {onRead && (
            <Pressable accessibilityRole="button" onPress={onRead} style={({ pressed }) => [s.labelButton, !onWatch && s.primary, pressed && s.pressed]}>
              <BookOpen size={19} color={onWatch ? 'white' : '#0B2929'} />
              <Text style={[s.label, !onWatch && s.primaryText]}>{t('breakfasts.readText')}</Text>
            </Pressable>
          )}
        </View>
      )}
      <View style={s.utilityRow}>
        <BreakfastIconAction label={t('breakfasts.share')} icon={Share2} onPress={onShare} />
        <BreakfastIconAction label={t('breakfasts.download')} icon={Download} onPress={onDownload} />
      </View>
    </View>
  );
}

export function BreakfastIconAction({ icon: Icon, label, onPress }: {
  icon: typeof Share2; label: string; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.iconButton, pressed && s.pressed]}>
      <Icon size={21} color="white" strokeWidth={1.75} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  actions: { gap: 10 },
  primaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  utilityRow: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  labelButton: {
    flexGrow: 1, maxWidth: '100%', minHeight: 50, paddingHorizontal: 12, paddingVertical: 10, gap: 8,
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', borderRadius: 14,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.48)', backgroundColor: 'rgba(255,255,255,0.13)',
  },
  primary: { backgroundColor: '#54DDD0', borderColor: '#54DDD0' },
  label: { flexShrink: 1, color: 'white', fontFamily: fonts.heading, fontSize: 15 },
  primaryText: { color: '#0B2929' },
  iconButton: {
    width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(9,21,30,0.66)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.36)',
  },
  pressed: { opacity: 0.78 },
});
