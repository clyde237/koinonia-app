import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Calcule le chevauchement réel en pixels entre le bas d'un conteneur et le haut
 * du clavier logiciel. Retourne 0 si le système a déjà redimensionné la fenêtre.
 */
export function computeKeyboardOverlap(
  containerBottomY: number,
  keyboardScreenY: number,
): number {
  if (!Number.isFinite(containerBottomY) || !Number.isFinite(keyboardScreenY)) {
    return 0;
  }
  if (keyboardScreenY <= 0) return 0;
  return Math.max(0, Math.ceil(containerBottomY - keyboardScreenY));
}

/** Indique si le clavier logiciel est actuellement ouvert. */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => setVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return visible;
}
