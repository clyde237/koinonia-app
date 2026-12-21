/** @jsxImportSource react */
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Globe } from 'lucide-react-native';
import { controls, fonts, type ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';
import type { AppLocale } from '../lib/i18n';

export type LanguageToggleProps = {
  value?: AppLocale;
  onChange?: (locale: AppLocale) => void;
  compact?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export const LanguageToggle = memo(function LanguageToggle({
  value,
  onChange,
  compact = false,
  disabled = false,
  style,
}: LanguageToggleProps) {
  const { colors: c, isDark } = useTheme();
  const { locale, setLocale, t } = useLanguage();
  const activeLocale = value ?? locale;
  const s = useMemo(() => createStyles(c, isDark, compact), [c, isDark, compact]);

  const handleSelect = (next: AppLocale) => {
    if (disabled || next === activeLocale) return;
    setLocale(next);
    onChange?.(next);
  };

  const options: Array<{ code: AppLocale; label: string; accessibilityLabel: string }> = [
    { code: 'fr', label: compact ? t('common.languageShortFr') : t('common.french'), accessibilityLabel: t('common.french') },
    { code: 'en', label: compact ? t('common.languageShortEn') : t('common.english'), accessibilityLabel: t('common.english') },
  ];

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('common.language')}
      style={[s.container, disabled && s.disabled, style]}
    >
      {!compact && <Globe size={16} color={c.muted} strokeWidth={1.75} style={s.icon} />}
      {options.map((opt) => {
        const selected = activeLocale === opt.code;
        return (
          <Pressable
            key={opt.code}
            accessibilityRole="radio"
            accessibilityLabel={opt.accessibilityLabel}
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            onPress={() => handleSelect(opt.code)}
            style={({ pressed }) => [
              s.option,
              selected && s.optionActive,
              pressed && !disabled && s.pressed,
            ]}
          >
            <Text style={[s.optionText, selected && s.optionTextActive]}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
});

function createStyles(c: ThemeColors, isDark: boolean, compact: boolean) {
  return StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: isDark ? c.moonlightBorder : c.divider,
      borderRadius: 999,
      padding: 3,
      gap: 2,
    },
    disabled: {
      opacity: 0.6,
    },
    icon: {
      marginLeft: 8,
      marginRight: 4,
    },
    option: {
      minHeight: compact ? 32 : 36,
      minWidth: compact ? 36 : 84,
      paddingHorizontal: compact ? 10 : 14,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
    },
    optionActive: {
      backgroundColor: c.action,
    },
    optionText: {
      fontFamily: fonts.heading,
      fontSize: compact ? 12 : 13,
      color: c.muted,
      includeFontPadding: false,
    },
    optionTextActive: {
      fontFamily: fonts.bold,
      color: c.onHeroAction,
    },
    pressed: {
      opacity: controls.pressedOpacity,
    },
  });
}
