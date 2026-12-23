/** @jsxImportSource react */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Bell,
  ChevronRight,
  Languages,
  Moon,
  Palette,
  Smartphone,
  Sun,
} from 'lucide-react-native';
import { computeAvatarMenuPlacement, type AnchorRect } from '../lib/avatar-menu-layout';
import { formatLocalizedNumber, type AppLocale } from '../lib/i18n';
import { useLanguage } from '../lib/LanguageContext';
import { fonts, type ThemeColors } from '../lib/theme';
import { useTheme, type ThemeMode } from '../lib/ThemeContext';

export type AvatarMenuPopoverProps = {
  visible: boolean;
  anchor: AnchorRect | null;
  unreadNotifCount: number;
  onClose: () => void;
  onOpenNotifications?: () => void;
};

export function AvatarMenuPopover({
  visible,
  anchor,
  unreadNotifCount,
  onClose,
  onOpenNotifications,
}: AvatarMenuPopoverProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors: c, isDark, mode, setMode } = useTheme();
  const { locale, setLocale, t } = useLanguage();
  const s = useMemo(() => createMenuStyles(c, isDark), [c, isDark]);

  const [mounted, setMounted] = useState(visible);
  const [reduceMotion, setReduceMotion] = useState(false);
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (active) setReduceMotion(enabled);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reduceMotion) {
        progress.setValue(1);
        return;
      }
      progress.setValue(0);
      Animated.timing(progress, {
        toValue: 1,
        duration: 160,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      return;
    }

    if (!mounted) return;
    if (reduceMotion) {
      progress.setValue(0);
      setMounted(false);
      return;
    }
    Animated.timing(progress, {
      toValue: 0,
      duration: 120,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setMounted(false);
    });
  }, [visible, mounted, reduceMotion, progress]);

  if (!mounted) return null;

  const fallbackAnchor: AnchorRect = anchor ?? {
    x: Math.max(16, windowWidth - 68),
    y: Math.max(16, insets.top + 10),
    width: 48,
    height: 48,
  };

  const placement = computeAvatarMenuPlacement({
    anchor: fallbackAnchor,
    windowWidth,
    windowHeight,
    insets,
  });

  const activeTextColor = isDark ? c.onHeroAction : c.onHero;
  const unreadFormatted = formatLocalizedNumber(Math.max(0, unreadNotifCount), locale);

  const animatedStyle = {
    opacity: progress,
    transform: [
      {
        translateY: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [placement.transformOriginY === 'top' ? -8 : 8, 0],
        }),
      },
      {
        scale: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0.96, 1],
        }),
      },
    ],
  };

  const languageOptions: Array<{ code: AppLocale; label: string; a11y: string }> = [
    { code: 'fr', label: t('common.languageShortFr'), a11y: t('common.french') },
    { code: 'en', label: t('common.languageShortEn'), a11y: t('common.english') },
  ];

  const themeOptions: Array<{
    value: ThemeMode;
    label: string;
    Icon: typeof Sun;
  }> = [
    { value: 'light', label: t('headerMenu.themeLight'), Icon: Sun },
    { value: 'dark', label: t('headerMenu.themeDark'), Icon: Moon },
    { value: 'system', label: t('headerMenu.themeSystem'), Icon: Smartphone },
  ];

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={s.modalRoot} pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('headerMenu.closeMenu')}
          onPress={onClose}
          style={s.backdrop}
        />

        <Animated.View
          accessibilityViewIsModal
          accessibilityLabel={t('headerMenu.menuTitle')}
          style={[
            s.menuCard,
            {
              top: placement.top,
              left: placement.left,
              width: placement.width,
              maxHeight: placement.maxHeight,
            },
            animatedStyle,
          ]}
        >
          {/* 1. Notifications */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              unreadNotifCount > 0
                ? t('headerMenu.notificationsWithCount', { count: unreadNotifCount })
                : t('headerMenu.notifications')
            }
            disabled={!onOpenNotifications}
            onPress={() => {
              onClose();
              onOpenNotifications?.();
            }}
            style={({ pressed }) => [
              s.notifRow,
              !onOpenNotifications && s.disabledRow,
              pressed && s.pressed,
            ]}
          >
            <View style={s.rowIconWrap}>
              <Bell size={18} color={c.action} strokeWidth={1.9} />
            </View>
            <Text style={s.rowLabel} numberOfLines={1}>
              {t('headerMenu.notifications')}
            </Text>
            {unreadNotifCount > 0 && (
              <View style={s.countBadge}>
                <Text style={s.countBadgeText}>{unreadFormatted}</Text>
              </View>
            )}
            <ChevronRight size={17} color={c.muted} strokeWidth={1.8} />
          </Pressable>

          <View style={s.divider} />

          {/* 2. Langue : toggle segmenté FR | EN */}
          <View style={s.sectionBlock}>
            <View style={s.sectionHeader}>
              <Languages size={17} color={c.action} strokeWidth={1.9} />
              <Text style={s.sectionTitle}>{t('headerMenu.language')}</Text>
            </View>
            <View accessibilityRole="radiogroup" accessibilityLabel={t('headerMenu.language')} style={s.segmentedRow}>
              {languageOptions.map(option => {
                const selected = locale === option.code;
                return (
                  <Pressable
                    key={option.code}
                    accessibilityRole="button"
                    accessibilityLabel={option.a11y}
                    accessibilityState={{ selected }}
                    onPress={() => setLocale(option.code)}
                    style={({ pressed }) => [
                      s.segmentBtn,
                      selected && s.segmentBtnActive,
                      pressed && s.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        s.segmentText,
                        selected && { color: activeTextColor },
                      ]}
                      numberOfLines={1}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={s.divider} />

          {/* 3. Thème : sélecteur Clair | Sombre | Système */}
          <View style={s.sectionBlock}>
            <View style={s.sectionHeader}>
              <Palette size={17} color={c.action} strokeWidth={1.9} />
              <Text style={s.sectionTitle}>{t('headerMenu.theme')}</Text>
            </View>
            <View accessibilityRole="radiogroup" accessibilityLabel={t('headerMenu.theme')} style={s.segmentedRow}>
              {themeOptions.map(({ value, label, Icon }) => {
                const selected = mode === value;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected }}
                    onPress={() => setMode(value)}
                    style={({ pressed }) => [
                      s.segmentBtn,
                      s.themeSegmentBtn,
                      selected && s.segmentBtnActive,
                      pressed && s.pressed,
                    ]}
                  >
                    <Icon
                      size={14}
                      color={selected ? activeTextColor : c.muted}
                      strokeWidth={1.9}
                    />
                    <Text
                      style={[
                        s.segmentText,
                        s.themeSegmentText,
                        selected && { color: activeTextColor },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function createMenuStyles(c: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
    modalRoot: {
      flex: 1,
    },
    backdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: isDark ? 'rgba(5, 9, 16, 0.45)' : 'rgba(15, 23, 42, 0.16)',
    },
    menuCard: {
      position: 'absolute',
      borderRadius: 18,
      backgroundColor: isDark ? c.surfaceRaised : c.surface,
      borderWidth: 1,
      borderColor: isDark ? c.moonlightBorder : c.divider,
      paddingVertical: 6,
      shadowColor: c.cardShadow,
      shadowOpacity: isDark ? 0.36 : 0.14,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
      elevation: 10,
      overflow: 'hidden',
    },
    notifRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    disabledRow: {
      opacity: 0.5,
    },
    rowIconWrap: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: c.badgeBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowLabel: {
      flex: 1,
      fontFamily: fonts.heading,
      fontSize: 13.5,
      color: c.text,
    },
    countBadge: {
      minWidth: 24,
      height: 22,
      paddingHorizontal: 7,
      borderRadius: 999,
      backgroundColor: c.amberSurface,
      borderWidth: 1,
      borderColor: c.amber,
      alignItems: 'center',
      justifyContent: 'center',
    },
    countBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: c.amberText,
    },
    divider: {
      height: 1,
      backgroundColor: c.divider,
      marginHorizontal: 12,
    },
    sectionBlock: {
      paddingHorizontal: 14,
      paddingVertical: 11,
      gap: 8,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    sectionTitle: {
      fontFamily: fonts.heading,
      fontSize: 12.5,
      color: c.muted,
    },
    segmentedRow: {
      flexDirection: 'row',
      gap: 6,
      padding: 4,
      borderRadius: 12,
      backgroundColor: isDark ? c.surface : c.canvas,
      borderWidth: 1,
      borderColor: c.divider,
    },
    segmentBtn: {
      flex: 1,
      minHeight: 38,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
    },
    themeSegmentBtn: {
      flexDirection: 'row',
      gap: 4,
      paddingHorizontal: 4,
    },
    segmentBtnActive: {
      backgroundColor: c.action,
    },
    segmentText: {
      fontFamily: fonts.heading,
      fontSize: 12.5,
      color: c.text,
    },
    themeSegmentText: {
      fontSize: 11.5,
    },
    pressed: {
      opacity: 0.82,
    },
  });
}
