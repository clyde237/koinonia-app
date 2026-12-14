/** @jsxImportSource react */
import React, { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Keyboard,
  Platform,
  View,
  type KeyboardEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { computeKeyboardOverlap } from '../lib/keyboard';

type Props = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  extraOffset?: number;
  onKeyboardShow?: () => void;
};

/**
 * Conteneur compatible edge-to-edge Android et iOS : mesure le chevauchement
 * réel entre le bas du conteneur et le haut du clavier afin d'ajouter le
 * padding bas exact uniquement quand l'OS n'a pas déjà redimensionné la vue.
 */
export function KeyboardAvoidingContainer({
  children,
  style,
  extraOffset = 0,
  onKeyboardShow,
}: Props) {
  const containerRef = useRef<ComponentRef<typeof View>>(null);
  const keyboardTopY = useRef<number | null>(null);
  const onShowRef = useRef(onKeyboardShow);
  onShowRef.current = onKeyboardShow;
  const [bottomPadding, setBottomPadding] = useState(0);

  const updateOverlap = useCallback(() => {
    const screenY = keyboardTopY.current;
    if (screenY === null) {
      setBottomPadding(0);
      return;
    }

    const node = containerRef.current;
    if (!node || typeof node.measureInWindow !== 'function') return;

    node.measureInWindow((_x, y, _w, height) => {
      const containerBottom = y + height;
      const overlap = computeKeyboardOverlap(containerBottom, screenY);
      const next = overlap > 0 ? overlap + extraOffset : 0;
      setBottomPadding(prev => (prev === next ? prev : next));
    });
  }, [extraOffset]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const handleShow = (event: KeyboardEvent) => {
      keyboardTopY.current = event.endCoordinates?.screenY ?? null;
      // Laisser une frame au cas où Android ajuste sa fenêtre avant la mesure
      requestAnimationFrame(() => {
        updateOverlap();
        onShowRef.current?.();
      });
    };

    const handleHide = () => {
      keyboardTopY.current = null;
      setBottomPadding(0);
    };

    const showSub = Keyboard.addListener(showEvent, handleShow);
    const frameSub =
      Platform.OS === 'ios'
        ? Keyboard.addListener('keyboardWillChangeFrame', handleShow)
        : undefined;
    const hideSub = Keyboard.addListener(hideEvent, handleHide);

    return () => {
      showSub.remove();
      frameSub?.remove();
      hideSub.remove();
    };
  }, [updateOverlap]);

  return (
    <View
      ref={containerRef}
      collapsable={false}
      onLayout={updateOverlap}
      style={[style, bottomPadding > 0 ? { paddingBottom: bottomPadding } : null]}
    >
      {children}
    </View>
  );
}
