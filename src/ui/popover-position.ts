/** Kept between a panel and its button, and between a panel and the edge of the window. */
const GAP = 4;
const MARGIN = 8;

interface PanelPosition {
  readonly left: number;
  readonly top: number;
  /** A taller panel scrolls. */
  readonly maxHeight: number;
}

/**
 * Where a panel goes in the window: below its button, above when there is no room below, on the roomier side when it
 * fits neither, and never outside the window.
 *
 * @param isRightAligned - The panel lines up with the right edge of the button instead of the left one.
 */
export function popoverPositionOf(
  anchor: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number },
  panel: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number },
  isRightAligned = false,
): PanelPosition {
  const below = viewport.height - anchor.bottom - GAP - MARGIN;
  const above = anchor.top - GAP - MARGIN;
  const isAbove = panel.height > below && above > below;
  const maxHeight = Math.max(0, Math.min(isAbove ? above : below, viewport.height - 2 * MARGIN));
  const height = Math.min(panel.height, maxHeight);
  const top = isAbove ? anchor.top - GAP - height : anchor.bottom + GAP;
  const aligned = isRightAligned ? anchor.right - panel.width : anchor.left;
  return {
    left: Math.max(MARGIN, Math.min(aligned, viewport.width - panel.width - MARGIN)),
    top: Math.max(MARGIN, Math.min(top, viewport.height - height - MARGIN)),
    maxHeight,
  };
}
