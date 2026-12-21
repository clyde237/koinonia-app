/** @jsxImportSource react */
import React, { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Clipboard,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Music,
  Search,
  Share2,
  X,
} from 'lucide-react-native';
import { type BiblePassage } from '../data/bible';
import {
  SAF_CATEGORIES,
  SAF_RECUEIL,
  adjacentCantique,
  formatCantiqueShare,
  searchCantiques,
  type Cantique,
} from '../data/cantiques';
import { parseBibleReference } from '../lib/bible-reference';
import { useKeyboardVisible } from '../lib/keyboard';
import { controls, fonts, type ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';
import { KeyboardAvoidingContainer } from './KeyboardAvoidingContainer';

type Props = {
  selectedCantique: Cantique | null;
  onSelectCantique: (cantique: Cantique | null) => void;
  onOpenBiblePassage?: (passage: BiblePassage) => void;
  gutter: number;
  compact: boolean;
  navHeight: number;
  bottomInset: number;
  fontMetrics: { text: number; line: number };
};

export function CantiquesTab({
  selectedCantique,
  onSelectCantique,
  onOpenBiblePassage,
  gutter,
  compact,
  navHeight,
  bottomInset,
  fontMetrics,
}: Props) {
  const { isDark, colors: c } = useTheme();
  const { t } = useLanguage();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const keyboardVisible = useKeyboardVisible();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const detailScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const listRef = useRef<ComponentRef<typeof FlatList<Cantique>>>(null);
  const searchOffsetY = useRef(0);

  useEffect(() => {
    return () => clearTimeout(noticeTimerRef.current);
  }, []);

  useEffect(() => {
    if (selectedCantique) {
      detailScrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [selectedCantique?.number]);

  const results = useMemo(
    () => searchCantiques(query, selectedCategory),
    [query, selectedCategory],
  );

  const showToast = (message: string) => {
    setCopyNotice(message);
    clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setCopyNotice(null), 2200);
  };

  const handleCopy = (cantique: Cantique) => {
    Clipboard.setString(formatCantiqueShare(cantique));
    showToast(`Cantique N° ${cantique.number} copié`);
  };

  const handleShare = async (cantique: Cantique) => {
    const message = formatCantiqueShare(cantique);
    try {
      await Share.share({
        title: `SAF N° ${cantique.number} — ${cantique.title}`,
        message,
      });
    } catch {
      Clipboard.setString(message);
      showToast('Paroles copiées dans le presse-papiers');
    }
  };

  if (selectedCantique) {
    const prevCantique = adjacentCantique(selectedCantique.number, -1);
    const nextCantique = adjacentCantique(selectedCantique.number, 1);
    const parsedRef = selectedCantique.reference
      ? parseBibleReference(selectedCantique.reference)
      : null;

    return (
      <View style={s.flex1}>
        {/* Barre d'actions lecture */}
        <View style={[s.detailTopBar, { paddingHorizontal: gutter }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retour à la liste des cantiques"
            onPress={() => onSelectCantique(null)}
            style={({ pressed }) => [s.backBtn, pressed && s.pressed]}
          >
            <ArrowLeft size={18} color={c.action} strokeWidth={1.8} />
            <Text style={s.backBtnLabel}>Cantiques</Text>
          </Pressable>

          <View style={s.detailActionsRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Copier le cantique ${selectedCantique.number}`}
              onPress={() => handleCopy(selectedCantique)}
              style={({ pressed }) => [s.iconActionBtn, pressed && s.pressed]}
            >
              <Copy size={17} color={c.text} strokeWidth={1.6} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Partager le cantique ${selectedCantique.number}`}
              onPress={() => handleShare(selectedCantique)}
              style={({ pressed }) => [s.iconActionBtn, s.iconActionBtnPrimary, pressed && s.pressed]}
            >
              <Share2 size={17} color={isDark ? c.onHeroAction : 'white'} strokeWidth={1.7} />
            </Pressable>
          </View>
        </View>

        {copyNotice && (
          <View style={[s.toastAlert, { marginHorizontal: gutter }]}>
            <Check size={15} color="white" strokeWidth={2.2} />
            <Text style={s.toastAlertText}>{copyNotice}</Text>
          </View>
        )}

        <ScrollView
          ref={detailScrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: gutter,
            paddingTop: 6,
            paddingBottom: Math.max(bottomInset, 20) + 32,
          }}
        >
          {/* Carte d'en-tête du cantique */}
          <View style={[s.detailHeaderCard, s.cardShadow]}>
            <View style={s.detailEyebrowRow}>
              <View style={s.numBadgeLarge}>
                <Text style={s.numBadgeLargeText}>SAF · N° {selectedCantique.number}</Text>
              </View>
              {selectedCantique.reference && (
                <Pressable
                  accessibilityRole={parsedRef && onOpenBiblePassage ? 'button' : 'text'}
                  disabled={!parsedRef || !onOpenBiblePassage}
                  onPress={() => {
                    if (parsedRef && onOpenBiblePassage) {
                      onOpenBiblePassage({
                        bookId: parsedRef.bookId,
                        chapter: parsedRef.chapter,
                        verse: parsedRef.verse,
                      });
                    }
                  }}
                  style={({ pressed }) => [
                    s.refBadge,
                    parsedRef && onOpenBiblePassage ? s.refBadgeClickable : null,
                    pressed && parsedRef ? s.pressed : null,
                  ]}
                >
                  <BookOpen size={13} color={c.action} strokeWidth={1.7} />
                  <Text style={s.refBadgeText}>{selectedCantique.reference}</Text>
                </Pressable>
              )}
            </View>

            <Text style={s.detailTitle}>{selectedCantique.title}</Text>

            {selectedCantique.authors.length > 0 && (
              <Text style={s.detailAuthors}>
                {selectedCantique.authors.join(' · ')}
              </Text>
            )}

            {selectedCantique.categories.length > 0 && (
              <View style={s.categoryWrap}>
                {selectedCantique.categories.map(cat => (
                  <Pressable
                    key={cat}
                    accessibilityRole="button"
                    accessibilityLabel={`Filtrer par le thème ${cat}`}
                    onPress={() => {
                      setSelectedCategory(cat);
                      setQuery('');
                      onSelectCantique(null);
                    }}
                    style={({ pressed }) => [s.catTagPill, pressed && s.pressed]}
                  >
                    <Text style={s.catTagText}>{cat}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>

          {/* Paroles (Couplets & Refrains) */}
          <View style={s.sectionsStack}>
            {selectedCantique.sections.map((section, idx) => {
              const isChorus = section.type === 'chorus';
              return (
                <View
                  key={`${section.label}-${idx}`}
                  style={isChorus ? s.chorusCard : s.verseBlock}
                >
                  <Text style={isChorus ? s.chorusLabel : s.verseLabel}>
                    {section.label}
                  </Text>
                  {section.lines.map((line, lineIdx) => (
                    <Text
                      key={lineIdx}
                      selectable
                      style={[
                        isChorus ? s.chorusLine : s.verseLine,
                        {
                          fontSize: fontMetrics.text,
                          lineHeight: fontMetrics.line,
                        },
                      ]}
                    >
                      {line}
                    </Text>
                  ))}
                </View>
              );
            })}
          </View>

          {/* Navigation Précédent / Suivant */}
          <View style={s.navFooter}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                prevCantique ? `Cantique précédent, numéro ${prevCantique.number}` : 'Pas de cantique précédent'
              }
              disabled={!prevCantique}
              onPress={() => prevCantique && onSelectCantique(prevCantique)}
              style={({ pressed }) => [
                s.navBtn,
                !prevCantique && s.navBtnDisabled,
                pressed && prevCantique && s.pressed,
              ]}
            >
              <ChevronLeft size={18} color={prevCantique ? c.text : c.muted} strokeWidth={1.6} />
              <Text style={[s.navBtnText, !prevCantique && s.navBtnTextDisabled]} numberOfLines={1}>
                {prevCantique ? `N° ${prevCantique.number}` : 'Début'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                nextCantique ? `Cantique suivant, numéro ${nextCantique.number}` : 'Fin du recueil'
              }
              disabled={!nextCantique}
              onPress={() => nextCantique && onSelectCantique(nextCantique)}
              style={({ pressed }) => [
                s.navBtn,
                s.navBtnPrimary,
                !nextCantique && s.navBtnDisabled,
                pressed && nextCantique && s.pressed,
              ]}
            >
              <Text
                style={[
                  s.navBtnText,
                  nextCantique ? s.navBtnTextPrimary : s.navBtnTextDisabled,
                ]}
                numberOfLines={1}
              >
                {nextCantique ? `N° ${nextCantique.number}` : 'Fin'}
              </Text>
              <ChevronRight
                size={18}
                color={nextCantique ? (isDark ? c.onHeroAction : 'white') : c.muted}
                strokeWidth={1.6}
              />
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }

  const scrollToSearch = () => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({
        offset: Math.max(0, searchOffsetY.current - 6),
        animated: true,
      });
    });
  };

  const listHeader = (
    <View style={s.listHeaderWrap}>
      <View style={[s.heroCard, s.cardShadow]}>
        <LinearGradient
          colors={['#0F3835', '#006B65']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[s.heroGradient, compact && s.heroGradientCompact]}
        >
          <View style={s.heroTopRow}>
            <View style={s.heroIconCircle}>
              <Music size={20} color="white" strokeWidth={1.6} />
            </View>
            <View style={s.heroPill}>
              <Text style={s.heroPillText}>
                {t('hymns.badge', { count: SAF_RECUEIL.total })}
              </Text>
            </View>
          </View>
          <Text style={s.heroTitle}>{t('hymns.title')}</Text>
          <Text style={s.heroSubtitle}>
            {t('hymns.subtitle')}
          </Text>
        </LinearGradient>
      </View>

      {/* Barre de recherche (scrollable avec la page, amenée en haut au focus) */}
      <View
        style={s.searchBox}
        onLayout={event => {
          searchOffsetY.current = event.nativeEvent.layout.y;
        }}
      >
        <Search size={18} color={c.muted} strokeWidth={1.7} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onFocus={scrollToSearch}
          placeholder={t('hymns.searchPlaceholder')}
          placeholderTextColor={c.muted}
          returnKeyType="search"
          autoCorrect={false}
          style={s.searchInput}
          accessibilityLabel={t('hymns.searchPlaceholder')}
        />
        {query.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Effacer la recherche"
            onPress={() => setQuery('')}
            style={({ pressed }) => [s.clearSearchBtn, pressed && s.pressed]}
          >
            <X size={16} color={c.muted} strokeWidth={2} />
          </Pressable>
        )}
      </View>

      {/* Filtres thématiques */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.chipsRow}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: selectedCategory === null }}
          onPress={() => setSelectedCategory(null)}
          style={({ pressed }) => [
            s.chip,
            selectedCategory === null && s.chipActive,
            pressed && s.pressed,
          ]}
        >
          <Text style={[s.chipText, selectedCategory === null && s.chipTextActive]}>
            Tous ({SAF_RECUEIL.total})
          </Text>
        </Pressable>

        {SAF_CATEGORIES.map(cat => {
          const active = selectedCategory === cat.name;
          return (
            <Pressable
              key={cat.name}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setSelectedCategory(active ? null : cat.name)}
              style={({ pressed }) => [
                s.chip,
                active && s.chipActive,
                pressed && s.pressed,
              ]}
            >
              <Text style={[s.chipText, active && s.chipTextActive]}>
                {cat.name} ({cat.count})
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Compteur de résultats */}
      <View style={s.resultsMetaRow}>
        <Text style={s.resultsCountText}>
          {results.length === 1 ? '1 cantique' : `${results.length} cantiques`}
          {selectedCategory ? ` · ${selectedCategory}` : ''}
        </Text>
        {(query.trim().length > 0 || selectedCategory !== null) && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setQuery('');
              setSelectedCategory(null);
            }}
            style={({ pressed }) => [s.resetLinkBtn, pressed && s.pressed]}
          >
            <Text style={s.resetLinkText}>Réinitialiser</Text>
          </Pressable>
        )}
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingContainer style={s.flex1} onKeyboardShow={scrollToSearch}>
      <FlatList
        ref={listRef}
        data={results}
        keyExtractor={item => item.id}
        ListHeaderComponent={listHeader}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={12}
        maxToRenderPerBatch={14}
        windowSize={9}
        removeClippedSubviews={Platform.OS === 'android'}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingTop: 4,
          paddingBottom: keyboardVisible ? 20 : navHeight + Math.max(bottomInset, 16) + 28,
        }}
        renderItem={({ item }) => {
          const previewLine = item.sections[0]?.lines[0] ?? '';
          const hasChorus = item.sections.some(sec => sec.type === 'chorus');
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Cantique numéro ${item.number}, ${item.title}`}
              onPress={() => onSelectCantique(item)}
              style={({ pressed }) => [s.songCard, s.cardShadow, pressed && s.songCardPressed]}
            >
              <View style={s.songNumPill}>
                <Text style={s.songNumText}>{item.number}</Text>
              </View>

              <View style={s.songInfo}>
                <Text style={s.songTitle} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={s.songPreview} numberOfLines={1}>
                  {previewLine}
                </Text>
                <View style={s.songMetaRow}>
                  {hasChorus && (
                    <View style={s.metaBadge}>
                      <Text style={s.metaBadgeText}>Refrain</Text>
                    </View>
                  )}
                  {item.reference && (
                    <Text style={s.metaInlineText} numberOfLines={1}>
                      {item.reference}
                    </Text>
                  )}
                </View>
              </View>

              <ChevronRight size={18} color={c.muted} strokeWidth={1.6} />
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={[s.emptyBox, keyboardVisible && { minHeight: 280 }]}>
            <Music size={30} color={c.muted} strokeWidth={1.5} />
            <Text style={s.emptyTitle}>Aucun cantique trouvé</Text>
            <Text style={s.emptySub}>
              Essayez un numéro entre 1 et 655, un mot du titre ou une parole.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setQuery('');
                setSelectedCategory(null);
              }}
              style={({ pressed }) => [s.emptyResetBtn, pressed && s.pressed]}
            >
              <Text style={s.emptyResetBtnText}>Afficher tous les cantiques</Text>
            </Pressable>
          </View>
        }
      />
    </KeyboardAvoidingContainer>
  );
}

const createStyles = (c: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    flex1: {
      flex: 1,
    },
    pressed: {
      opacity: 0.72,
    },
    cardShadow: {
      shadowColor: c.cardShadow,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0.28 : 0.06,
      shadowRadius: 8,
      elevation: 2,
    },
    listHeaderWrap: {
      marginBottom: 10,
    },
    heroCard: {
      borderRadius: 20,
      overflow: 'hidden',
      marginBottom: 14,
    },
    heroGradient: {
      padding: 18,
    },
    heroGradientCompact: {
      padding: 15,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    heroIconCircle: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: 'rgba(255,255,255,0.18)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroPill: {
      backgroundColor: 'rgba(0,0,0,0.24)',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 16,
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: c.amber,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 21,
      lineHeight: 26,
      color: 'white',
      marginBottom: 4,
    },
    heroSubtitle: {
      fontFamily: fonts.body,
      fontSize: 12.5,
      lineHeight: 18,
      color: '#DCECE9',
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.inputBg,
      borderWidth: 1,
      borderColor: c.divider,
      borderRadius: 14,
      paddingHorizontal: 12,
      minHeight: 46,
      gap: 8,
      marginBottom: 10,
    },
    searchInput: {
      flex: 1,
      fontFamily: fonts.body,
      fontSize: 14,
      color: c.text,
      paddingVertical: 8,
    },
    clearSearchBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipsRow: {
      gap: 8,
      paddingVertical: 2,
      marginBottom: 10,
    },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 18,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.divider,
      minHeight: 34,
      justifyContent: 'center',
    },
    chipActive: {
      backgroundColor: c.action,
      borderColor: c.action,
    },
    chipText: {
      fontFamily: fonts.heading,
      fontSize: 12,
      color: c.muted,
    },
    chipTextActive: {
      color: isDark ? c.onHeroAction : 'white',
    },
    resultsMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 2,
      marginBottom: 2,
    },
    resultsCountText: {
      fontFamily: fonts.heading,
      fontSize: 12,
      color: c.muted,
    },
    resetLinkBtn: {
      paddingVertical: 4,
      paddingHorizontal: 6,
    },
    resetLinkText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: c.action,
    },
    songCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.divider,
      paddingHorizontal: 12,
      paddingVertical: 11,
      marginBottom: 9,
      gap: 12,
      minHeight: 68,
    },
    songCardPressed: {
      backgroundColor: isDark ? c.surfaceRaised : c.mint,
    },
    songNumPill: {
      minWidth: 46,
      height: 40,
      borderRadius: 12,
      backgroundColor: c.mint,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
    },
    songNumText: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: c.action,
    },
    songInfo: {
      flex: 1,
      gap: 2,
    },
    songTitle: {
      fontFamily: fonts.bold,
      fontSize: 14.5,
      lineHeight: 19,
      color: c.text,
    },
    songPreview: {
      fontFamily: fonts.body,
      fontSize: 12.5,
      color: c.muted,
    },
    songMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 2,
    },
    metaBadge: {
      backgroundColor: c.amberSurface,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
    },
    metaBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: c.amberText,
    },
    metaInlineText: {
      fontFamily: fonts.heading,
      fontSize: 11,
      color: c.action,
      flexShrink: 1,
    },
    emptyBox: {
      alignItems: 'center',
      paddingVertical: 40,
      paddingHorizontal: 24,
      gap: 8,
    },
    emptyTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: c.text,
      marginTop: 4,
    },
    emptySub: {
      fontFamily: fonts.body,
      fontSize: 13,
      color: c.muted,
      textAlign: 'center',
    },
    emptyResetBtn: {
      marginTop: 8,
      backgroundColor: c.action,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 14,
      minHeight: controls.touchSize,
      justifyContent: 'center',
    },
    emptyResetBtnText: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: isDark ? c.onHeroAction : 'white',
    },

    /* Vue Détail Lecture */
    detailTopBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: 8,
    },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: controls.touchSize,
      paddingRight: 10,
    },
    backBtnLabel: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: c.action,
    },
    detailActionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    iconActionBtn: {
      width: controls.touchSize,
      height: controls.touchSize,
      borderRadius: controls.touchSize / 2,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.divider,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconActionBtnPrimary: {
      backgroundColor: c.action,
      borderColor: c.action,
    },
    toastAlert: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: '#0F3835',
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 9,
      marginBottom: 8,
    },
    toastAlertText: {
      fontFamily: fonts.heading,
      fontSize: 12.5,
      color: 'white',
    },
    detailHeaderCard: {
      backgroundColor: c.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.divider,
      padding: 18,
      marginBottom: 18,
    },
    detailEyebrowRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
      marginBottom: 10,
    },
    numBadgeLarge: {
      backgroundColor: c.mint,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 10,
    },
    numBadgeLargeText: {
      fontFamily: fonts.bold,
      fontSize: 11.5,
      color: c.action,
    },
    refBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: c.canvas,
      borderWidth: 1,
      borderColor: c.divider,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 10,
    },
    refBadgeClickable: {
      borderColor: c.action,
    },
    refBadgeText: {
      fontFamily: fonts.heading,
      fontSize: 11.5,
      color: c.action,
    },
    detailTitle: {
      fontFamily: fonts.bold,
      fontSize: 22,
      lineHeight: 28,
      color: c.text,
      marginBottom: 6,
    },
    detailAuthors: {
      fontFamily: fonts.body,
      fontSize: 13,
      fontStyle: 'italic',
      color: c.muted,
    },
    categoryWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 10,
    },
    catTagPill: {
      backgroundColor: c.amberSurface,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 12,
    },
    catTagText: {
      fontFamily: fonts.heading,
      fontSize: 11,
      color: c.amberText,
    },
    sectionsStack: {
      gap: 16,
      marginBottom: 24,
    },
    verseBlock: {
      paddingHorizontal: 4,
      gap: 3,
    },
    verseLabel: {
      fontFamily: fonts.bold,
      fontSize: 11.5,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: c.action,
      marginBottom: 4,
    },
    verseLine: {
      fontFamily: fonts.body,
      color: c.text,
    },
    chorusCard: {
      backgroundColor: isDark ? c.surfaceRaised : c.mint,
      borderLeftWidth: 4,
      borderLeftColor: c.amber,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 3,
    },
    chorusLabel: {
      fontFamily: fonts.bold,
      fontSize: 11.5,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: isDark ? c.amber : c.amberText,
      marginBottom: 4,
    },
    chorusLine: {
      fontFamily: fonts.body,
      fontStyle: 'italic',
      color: c.text,
    },
    navFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingTop: 8,
    },
    navBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: controls.touchSize,
      borderRadius: 14,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.divider,
      paddingHorizontal: 14,
    },
    navBtnPrimary: {
      backgroundColor: c.action,
      borderColor: c.action,
    },
    navBtnDisabled: {
      opacity: 0.45,
    },
    navBtnText: {
      fontFamily: fonts.bold,
      fontSize: 13.5,
      color: c.text,
    },
    navBtnTextPrimary: {
      color: isDark ? c.onHeroAction : 'white',
    },
    navBtnTextDisabled: {
      color: c.muted,
    },
  });
