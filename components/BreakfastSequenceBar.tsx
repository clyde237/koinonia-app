/** @jsxImportSource react */
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Folder, ListVideo, SkipBack, SkipForward, X } from 'lucide-react-native';
import type { BreakfastItem } from '../data/breakfasts';
import type { PlaybackSequence } from '../lib/breakfast-collections';
import { resolvePlayableSequenceBreakfasts } from '../lib/breakfast-collections';
import { controls, fonts, type ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';

type Props = {
  sequence: PlaybackSequence;
  breakfasts: BreakfastItem[];
  onPrevious: () => void;
  onNext: () => void;
  onStop: () => void;
  onOpenMode?: (mode: 'queue' | 'playlist', playlistId?: string) => void;
};

export function BreakfastSequenceBar({
  sequence,
  breakfasts,
  onPrevious,
  onNext,
  onStop,
  onOpenMode,
}: Props) {
  const { isDark, colors: c } = useTheme();
  const { t, locale } = useLanguage();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const playable = useMemo(
    () => resolvePlayableSequenceBreakfasts(sequence.itemIds, breakfasts),
    [sequence.itemIds, breakfasts],
  );
  if (!playable.length) return null;

  const safeIndex = Math.max(0, Math.min(sequence.index, playable.length - 1));
  const hasPrevious = safeIndex > 0;
  const hasNext = safeIndex < playable.length - 1;
  const nextItem = hasNext ? playable[safeIndex + 1] : undefined;
  const modeLabel = sequence.kind === 'playlist'
    ? `Playlist · ${sequence.playlistName}`
    : t('breakfasts.queueTitle');

  return (
    <View style={s.bar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${modeLabel}, élément ${safeIndex + 1} sur ${playable.length}`}
        disabled={!onOpenMode}
        onPress={() => {
          if (sequence.kind === 'playlist') {
            onOpenMode?.('playlist', sequence.playlistId);
          } else {
            onOpenMode?.('queue');
          }
        }}
        style={({ pressed }) => [s.infoWrap, pressed && onOpenMode && s.pressed]}
      >
        <View style={s.badgeRow}>
          {sequence.kind === 'playlist' ? (
            <Folder size={13} color={c.action} strokeWidth={2.2} />
          ) : (
            <ListVideo size={13} color={c.action} strokeWidth={2.2} />
          )}
          <Text numberOfLines={1} style={s.modeText}>
            {modeLabel} · {safeIndex + 1}/{playable.length}
          </Text>
        </View>
        <Text numberOfLines={1} style={s.nextText}>
          {nextItem
            ? (locale === 'en' ? `Up next: ${nextItem.title}` : `À suivre : ${nextItem.title}`)
            : (locale === 'en' ? 'Last Breakfast in sequence' : 'Dernier Breakfast de la série')}
        </Text>
      </Pressable>

      <View style={s.controlsRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Breakfast précédent"
          disabled={!hasPrevious}
          onPress={onPrevious}
          style={({ pressed }) => [s.ctrlBtn, !hasPrevious && s.ctrlDisabled, pressed && hasPrevious && s.pressed]}
        >
          <SkipBack size={16} color={hasPrevious ? c.text : c.muted} strokeWidth={2} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Breakfast suivant"
          disabled={!hasNext}
          onPress={onNext}
          style={({ pressed }) => [s.ctrlBtn, !hasNext && s.ctrlDisabled, pressed && hasNext && s.pressed]}
        >
          <SkipForward size={16} color={hasNext ? c.text : c.muted} strokeWidth={2} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Arrêter la lecture enchaînée"
          onPress={onStop}
          style={({ pressed }) => [s.ctrlBtn, pressed && s.pressed]}
        >
          <X size={16} color={c.muted} strokeWidth={2} />
        </Pressable>
      </View>
    </View>
  );
}

function createStyles(c: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
    bar: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 18,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: isDark ? c.moonlightBorder : '#E6E1D6',
    },
    infoWrap: {
      flex: 1,
      gap: 2,
    },
    badgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    modeText: {
      flexShrink: 1,
      fontFamily: fonts.heading,
      fontSize: 12,
      lineHeight: 16,
      color: c.action,
    },
    nextText: {
      fontFamily: fonts.medium,
      fontSize: 12,
      lineHeight: 17,
      color: c.muted,
    },
    controlsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    ctrlBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: isDark ? c.surfaceRaised : '#F4F1EA',
      alignItems: 'center',
      justifyContent: 'center',
    },
    ctrlDisabled: {
      opacity: 0.4,
    },
    pressed: {
      opacity: controls.pressedOpacity,
    },
  });
}
