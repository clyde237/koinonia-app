/** @jsxImportSource react */
import { memo, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type AccessibilityState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { ArrowLeft, Search } from 'lucide-react-native';
import { controls, fonts, type ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';
import { useHeaderProfile } from '../lib/HeaderProfileContext';
import { formatLocalizedNumber } from '../lib/i18n';
import type { AnchorRect } from '../lib/avatar-menu-layout';
import { AvatarMenuPopover } from './AvatarMenuPopover';
import { BetaBadge } from './BetaBadge';

export interface AppHeaderProps {
  variant?: 'title' | 'logo';
  title?: string;
  subtitle?: string;
  badgeLabel?: string;
  onBack?: () => void;
  backAccessibilityLabel?: string;
  showThemeToggle?: boolean;
  showAvatarMenu?: boolean;
  searchAction?: {
    active: boolean;
    onPress: () => void;
    accessibilityLabel: string;
    disabled?: boolean;
  };
  onOpenNotifications?: () => void;
  unreadNotifCount?: number;
  onOpenProfile?: () => void;
  profilePhoto?: string;
  photoHeaders?: Record<string, string>;
  profileInitials?: string;
  rightActions?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

const actionGap = 8;
const identityGap = 12;
const iconSize = 24;
const iconStroke = 2;

type HeaderButtonProps = {
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof createHeaderStyles>;
  active?: boolean;
  state?: AccessibilityState;
  children: ReactNode;
};

function HeaderButton({ label, onPress, styles: s, active, state, children }: HeaderButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={state}
      disabled={state?.disabled}
      onPress={onPress}
      style={({ pressed }) => [s.circle, active && s.active, state?.disabled && s.disabled, pressed && s.pressed]}
    >
      {children}
    </Pressable>
  );
}

export const AppHeader = memo(function AppHeader({
  variant = 'title',
  title,
  subtitle,
  badgeLabel,
  onBack,
  backAccessibilityLabel,
  showAvatarMenu = true,
  searchAction,
  onOpenNotifications,
  unreadNotifCount,
  profilePhoto,
  photoHeaders,
  profileInitials,
  rightActions,
  style,
}: AppHeaderProps) {
  const { isDark, colors: c } = useTheme();
  const { t, locale } = useLanguage();
  const headerProfile = useHeaderProfile();
  const resolvedBackLabel = backAccessibilityLabel ?? t('common.back');
  const resolvedNotifications = onOpenNotifications ?? headerProfile.onOpenNotifications;
  const resolvedUnreadCount = unreadNotifCount ?? headerProfile.unreadNotifCount ?? 0;
  const resolvedPhoto = profilePhoto !== undefined ? profilePhoto : headerProfile.profilePhoto;
  const resolvedPhotoHeaders = photoHeaders ?? headerProfile.photoHeaders;
  const resolvedInitials = profileInitials ?? headerProfile.profileInitials ?? 'K';

  const { width, fontScale } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState<number>();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<AnchorRect | null>(null);
  const avatarTriggerRef = useRef<ComponentRef<typeof View>>(null);

  const s = useMemo(() => createHeaderStyles(c, isDark), [c, isDark]);
  const isLogo = variant === 'logo';
  const hasAvatarTrigger = Boolean(showAvatarMenu);
  const actionCount = [searchAction, hasAvatarTrigger, rightActions].filter(Boolean).length;
  const sideWidth = actionCount * controls.touchSize + Math.max(0, actionCount - 1) * actionGap
    + (actionCount ? identityGap : 0) + (!isLogo && onBack ? controls.touchSize + identityGap : 0);
  const availableWidth = measuredWidth ?? width - 40;
  const stacked = !isLogo && availableWidth - sideWidth < 172 * fontScale;

  const openAvatarMenu = () => {
    const node = avatarTriggerRef.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((x: number, y: number, w: number, h: number) => {
        if (w > 0 && h > 0) {
          setMenuAnchor({ x, y, width: w, height: h });
        }
        setMenuOpen(true);
      });
      return;
    }
    setMenuOpen(true);
  };

  const back = !isLogo && onBack && (
    <HeaderButton label={resolvedBackLabel} onPress={onBack} styles={s}>
      <ArrowLeft size={iconSize} color={c.text} strokeWidth={iconStroke} />
    </HeaderButton>
  );

  const identity = isLogo ? (
    <View style={s.logoContainer}>
      <Image
        source={isDark ? require('../assets/logo-koinonia_w.png') : require('../assets/logo-koinonia.png')}
        resizeMode="contain"
        accessibilityLabel={t('common.appName')}
        style={s.logo}
      />
      <BetaBadge />
    </View>
  ) : (
    <View style={stacked ? s.stackedIdentity : s.identity}>
      {title && <Text accessibilityRole="header" style={s.pageTitle}>{title}</Text>}
      {badgeLabel && <Text style={s.badge}>{badgeLabel}</Text>}
      {subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
    </View>
  );

  const avatarAccessibilityLabel = resolvedUnreadCount > 0
    ? t('headerMenu.avatarTriggerWithUnread', { count: resolvedUnreadCount })
    : t('headerMenu.avatarTriggerLabel');

  const formattedBadgeText = resolvedUnreadCount > 99
    ? '99+'
    : formatLocalizedNumber(resolvedUnreadCount, locale);

  return (
    <View style={style}>
      <View style={s.header} onLayout={event => setMeasuredWidth(event.nativeEvent.layout.width)}>
        <View style={s.row}>
          {back}
          {!stacked && identity}
          {actionCount > 0 && (
            <View style={[s.actions, stacked && s.actionsEnd]}>
              {searchAction && (
                <HeaderButton
                  label={searchAction.accessibilityLabel}
                  onPress={searchAction.onPress}
                  styles={s}
                  active={searchAction.active}
                  state={{ expanded: searchAction.active, disabled: searchAction.disabled }}
                >
                  <Search size={iconSize} color={searchAction.active ? c.action : c.text} strokeWidth={iconStroke} />
                </HeaderButton>
              )}
              {rightActions}
              {hasAvatarTrigger && (
                <View ref={avatarTriggerRef} collapsable={false}>
                  <HeaderButton
                    label={avatarAccessibilityLabel}
                    onPress={openAvatarMenu}
                    styles={s}
                    active={menuOpen}
                    state={{ expanded: menuOpen }}
                  >
                    {resolvedPhoto ? (
                      <Image source={{ uri: resolvedPhoto, headers: resolvedPhotoHeaders }} style={s.avatarImage} />
                    ) : (
                      <Text maxFontSizeMultiplier={1.3} style={s.avatarInitials}>{resolvedInitials}</Text>
                    )}
                    {resolvedUnreadCount > 0 && (
                      <View style={s.avatarUnreadBadge} pointerEvents="none">
                        <Text maxFontSizeMultiplier={1.1} style={s.avatarUnreadText}>
                          {formattedBadgeText}
                        </Text>
                      </View>
                    )}
                  </HeaderButton>
                </View>
              )}
            </View>
          )}
        </View>
        {stacked && identity}
      </View>

      {hasAvatarTrigger && (
        <AvatarMenuPopover
          visible={menuOpen}
          anchor={menuAnchor}
          unreadNotifCount={resolvedUnreadCount}
          onClose={() => setMenuOpen(false)}
          onOpenNotifications={resolvedNotifications}
        />
      )}
    </View>
  );
});

function createHeaderStyles(c: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
    header: { paddingVertical: 10, rowGap: 8 },
    row: { flexDirection: 'row', alignItems: 'center', columnGap: identityGap },
    logoContainer: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 7 },
    logo: { flex: 1, maxWidth: 172, height: 38 },
    identity: { flex: 1, minWidth: 0, gap: 3 },
    stackedIdentity: { gap: 3 },
    pageTitle: { fontFamily: fonts.bold, fontSize: 22, color: c.text, includeFontPadding: false },
    subtitle: { fontFamily: fonts.body, fontSize: 12, color: c.muted, includeFontPadding: false },
    badge: {
      alignSelf: 'flex-start',
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: c.badgeBg,
      color: c.badgeText,
      fontFamily: fonts.medium,
      fontSize: 11,
      includeFontPadding: false,
    },
    actions: { flexDirection: 'row', alignItems: 'center', columnGap: actionGap, flexShrink: 0 },
    actionsEnd: { marginLeft: 'auto' },
    circle: {
      width: controls.touchSize,
      height: controls.touchSize,
      borderRadius: controls.touchSize / 2,
      backgroundColor: isDark ? c.surfaceRaised : c.surface,
      borderWidth: 1,
      borderColor: isDark ? c.moonlightBorder : c.divider,
      alignItems: 'center',
      justifyContent: 'center',
    },
    active: { backgroundColor: c.mint, borderColor: c.action },
    disabled: { opacity: 0.6 },
    pressed: { opacity: controls.pressedOpacity },
    avatarUnreadBadge: {
      position: 'absolute',
      top: -2,
      right: -3,
      minWidth: 19,
      height: 19,
      paddingHorizontal: 5,
      borderRadius: 10,
      backgroundColor: c.critical,
      borderWidth: 2,
      borderColor: isDark ? c.surfaceRaised : c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarUnreadText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: c.onCritical,
      includeFontPadding: false,
    },
    avatarImage: { width: 40, height: 40, borderRadius: 20 },
    avatarInitials: { fontFamily: fonts.bold, fontSize: 16, color: c.action, includeFontPadding: false },
  });
}
