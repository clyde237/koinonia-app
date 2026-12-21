import { StyleSheet, Text } from 'react-native';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';
import { fonts } from '../lib/theme';

export function BetaBadge() {
  const { colors } = useTheme();
  const { t } = useLanguage();
  return (
    <Text
      accessibilityLabel={t('common.beta')}
      numberOfLines={1}
      style={[styles.badge, { backgroundColor: colors.badgeBg, color: colors.badgeText }]}
    >
      {t('common.beta')}
    </Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexShrink: 0,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 6,
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.5,
    includeFontPadding: false,
  },
});
