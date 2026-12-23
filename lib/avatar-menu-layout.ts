export type AnchorRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type EdgeInsetsRect = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

export type AvatarMenuPlacement = {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  transformOriginY: 'top' | 'bottom';
};

const HORIZONTAL_MARGIN = 12;
const VERTICAL_GAP = 8;
const MAX_MENU_WIDTH = 304;
const ESTIMATED_MENU_HEIGHT = 276;

/**
 * Calcule la position du menu contextuel ancré sous l'avatar,
 * tout en garantissant qu'il ne déborde jamais de l'écran (même sur 320px).
 */
export function computeAvatarMenuPlacement(options: {
  anchor: AnchorRect;
  windowWidth: number;
  windowHeight: number;
  insets?: Partial<EdgeInsetsRect>;
}): AvatarMenuPlacement {
  const safeLeft = Math.max(0, options.insets?.left ?? 0);
  const safeRight = Math.max(0, options.insets?.right ?? 0);
  const safeTop = Math.max(0, options.insets?.top ?? 0);
  const safeBottom = Math.max(0, options.insets?.bottom ?? 0);

  const usableWidth = Math.max(200, options.windowWidth - safeLeft - safeRight - HORIZONTAL_MARGIN * 2);
  const width = Math.min(MAX_MENU_WIDTH, usableWidth);

  const minLeft = safeLeft + HORIZONTAL_MARGIN;
  const maxLeft = Math.max(minLeft, options.windowWidth - safeRight - HORIZONTAL_MARGIN - width);
  const preferredLeft = options.anchor.x + options.anchor.width - width;
  const left = Math.min(Math.max(preferredLeft, minLeft), maxLeft);

  const belowTop = options.anchor.y + options.anchor.height + VERTICAL_GAP;
  const minTop = safeTop + HORIZONTAL_MARGIN;
  const availableBelow = options.windowHeight - safeBottom - HORIZONTAL_MARGIN - belowTop;
  const availableAbove = options.anchor.y - VERTICAL_GAP - minTop;

  if (availableBelow >= ESTIMATED_MENU_HEIGHT || availableBelow >= availableAbove) {
    const top = Math.max(minTop, Math.min(belowTop, options.windowHeight - safeBottom - HORIZONTAL_MARGIN - 120));
    return {
      top,
      left,
      width,
      maxHeight: Math.max(180, options.windowHeight - safeBottom - HORIZONTAL_MARGIN - top),
      transformOriginY: 'top',
    };
  }

  const maxHeight = Math.max(180, availableAbove);
  const top = Math.max(minTop, options.anchor.y - VERTICAL_GAP - Math.min(ESTIMATED_MENU_HEIGHT, maxHeight));
  return {
    top,
    left,
    width,
    maxHeight,
    transformOriginY: 'bottom',
  };
}
