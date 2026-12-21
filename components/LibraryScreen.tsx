/** @jsxImportSource react */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { BookMarked, Sparkles } from 'lucide-react-native';
import { fonts, type ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';
import { AppHeader } from './AppHeader';
import { FiligraneWatermark } from './FiligraneWatermark';

type Props = {
  onBack?: () => void;
  onOpenNotifications?: () => void;
  unreadNotifCount?: number;
  navHeight?: number;
};

export function LibraryScreen({
  onBack,
  onOpenNotifications,
  unreadNotifCount,
  navHeight = 80,
}: Props) {
  const { isDark, colors: c } = useTheme();
  const { t } = useLanguage();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = width < 370;
  const gutter = compact ? 16 : 20;

  return (
    <View style={s.root}>
      <FiligraneWatermark opacity={0.15} />

      <AppHeader
        title={t('library.title')}
        subtitle={t('library.subtitle')}
        onBack={onBack}
        backAccessibilityLabel={t('home.moreMenuTitle')}
        onOpenNotifications={onOpenNotifications}
        unreadNotifCount={unreadNotifCount}
        style={{ paddingHorizontal: gutter }}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          s.scrollContent,
          { paddingHorizontal: gutter, paddingBottom: navHeight + Math.max(insets.bottom, 16) + 28 },
        ]}
      >
        <View style={[s.heroCard, s.cardShadow]}>
          <LinearGradient
            colors={['#0F3835', '#006B65']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={s.heroGradient}
          >
            <View style={s.heroHeader}>
              <View style={s.heroIconBubble}>
                <BookMarked size={28} color="white" strokeWidth={1.6} />
              </View>
              <View style={s.upcomingTag}>
                <Sparkles size={13} color={c.amber} strokeWidth={1.6} />
                <Text style={s.upcomingTagText}>{t('library.comingSoonTitle')}</Text>
              </View>
            </View>

            <Text style={s.heroTitle}>{t('library.title')}</Text>
            <Text style={s.heroSubtitle}>
              {t('library.comingSoonBody')}
            </Text>
          </LinearGradient>
        </View>

        <View style={[s.featuresCard, s.cardShadow]}>
          <Text style={s.sectionTitle}>Ce qui arrive dans votre Librairie :</Text>

          <View style={s.featureItem}>
            <View style={s.featureIconBox}>
              <Text style={s.featureBullet}>1</Text>
            </View>
            <View style={s.featureTextBox}>
              <Text style={s.featureTitle}>Ouvrages & études bibliques</Text>
              <Text style={s.featureDesc}>
                Une sélection de livres, méditations approfondies et guides pratiques classés par thèmes.
              </Text>
            </View>
          </View>

          <View style={s.featureItem}>
            <View style={s.featureIconBox}>
              <Text style={s.featureBullet}>2</Text>
            </View>
            <View style={s.featureTextBox}>
              <Text style={s.featureTitle}>Lecture hors ligne</Text>
              <Text style={s.featureDesc}>
                Téléchargez vos ressources favorites pour les consulter à tout moment sans connexion.
              </Text>
            </View>
          </View>

          <View style={s.featureItem}>
            <View style={s.featureIconBox}>
              <Text style={s.featureBullet}>3</Text>
            </View>
            <View style={s.featureTextBox}>
              <Text style={s.featureTitle}>Sélections pastorales</Text>
              <Text style={s.featureDesc}>
                Des lectures recommandées en lien direct avec les thèmes des Breakfasts quotidiens.
              </Text>
            </View>
          </View>
        </View>

        <View style={s.quoteBox}>
          <Text style={s.quoteText}>
            « Ta parole est une lampe à mes pieds, et une lumière sur mon sentier. »
          </Text>
          <Text style={s.quoteRef}>Psaume 119.105</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const createStyles = (c: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: c.canvas,
    },
    scrollContent: {
      paddingTop: 8,
    },
    cardShadow: {
      shadowColor: c.cardShadow,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0.28 : 0.06,
      shadowRadius: 8,
      elevation: 2,
    },
    heroCard: {
      borderRadius: 22,
      overflow: 'hidden',
      marginBottom: 18,
    },
    heroGradient: {
      padding: 22,
    },
    heroHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    heroIconBubble: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: 'rgba(255,255,255,0.18)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    upcomingTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: 'rgba(0,0,0,0.25)',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 20,
    },
    upcomingTagText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: c.amber,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 25,
      lineHeight: 31,
      color: 'white',
      marginBottom: 8,
    },
    heroSubtitle: {
      fontFamily: fonts.body,
      fontSize: 14,
      lineHeight: 22,
      color: '#DCECE9',
    },
    featuresCard: {
      backgroundColor: c.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.divider,
      padding: 20,
      marginBottom: 16,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: c.text,
      marginBottom: 16,
    },
    featureItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 14,
      marginBottom: 16,
    },
    featureIconBox: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: c.mint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    featureBullet: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: c.action,
    },
    featureTextBox: {
      flex: 1,
    },
    featureTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: c.text,
      marginBottom: 3,
    },
    featureDesc: {
      fontFamily: fonts.body,
      fontSize: 12.5,
      lineHeight: 18,
      color: c.muted,
    },
    quoteBox: {
      backgroundColor: isDark ? c.amberSurface : '#F3EFE6',
      borderRadius: 16,
      padding: 18,
      borderLeftWidth: 4,
      borderLeftColor: c.amber,
    },
    quoteText: {
      fontFamily: fonts.heading,
      fontSize: 13,
      lineHeight: 20,
      fontStyle: 'italic',
      color: isDark ? c.text : '#4B3F2F',
      marginBottom: 6,
    },
    quoteRef: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: isDark ? c.amber : '#8A6D3B',
      textAlign: 'right',
    },
  });
