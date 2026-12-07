/** @jsxImportSource react */
import { Image, StyleSheet, View } from 'react-native';
import { useTheme } from '../lib/ThemeContext';

const lightLogo = require('../assets/logo-koinonia1.png');
const darkLogo = require('../assets/logo-koinonia_w1.png');

export function BreakfastDefaultBackdrop() {
  const { isDark } = useTheme();
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.container,
        { backgroundColor: isDark ? '#101D28' : '#FFFFFF' },
      ]}
    >
      <Image
        source={isDark ? darkLogo : lightLogo}
        resizeMode="contain"
        style={styles.logo}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 36,
  },
  logo: {
    width: '44%',
    height: '44%',
    maxWidth: 140,
    maxHeight: 140,
  },
});
