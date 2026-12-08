export interface RectSnapshot {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export type ColorSnapshot = [number, number, number, number];

export interface TextLeafSnapshot {
  text: string;
  rect: RectSnapshot;
  insidePositionedOverlay: boolean;
  foreground: ColorSnapshot | null;
  background: ColorSnapshot | null;
  /** Computed font size in CSS pixels; absent leaves are evaluated as normal text. */
  fontSizePx?: number;
  /** Numeric computed font weight (100-900); absent leaves are evaluated as normal text. */
  fontWeight?: number;
}

export interface OverflowOffenderSnapshot {
  label: string;
  text: string;
  right: number;
  width: number;
}

export interface RenderedPageSnapshot {
  scrollWidth: number;
  viewportWidth: number;
  overflowOffenders: readonly OverflowOffenderSnapshot[];
  textLeaves: readonly TextLeafSnapshot[];
  navHeight?: number;
}

export interface AntiSlopFinding {
  severity: 'error' | 'warning';
  kind: string;
  message: string;
}

function rectanglesOverlap(left: RectSnapshot, right: RectSnapshot, tolerancePx: number): boolean {
  const x = Math.min(left.right, right.right) - Math.max(left.left, right.left);
  const y = Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top);
  return x > tolerancePx && y > tolerancePx;
}

/**
 * Overlap is a useful smell only in normal document flow. Sticky totals,
 * sticky table heads, fixed relock/filter overlays, and their contents are
 * intentionally allowed to paint over underlying rows while scrolling; even
 * two descendants of such an overlay are outside this heuristic because the
 * browser compositor, z-index, clipping, and scrolling context make a simple
 * rectangle intersection too noisy there.
 */
export function shouldReportTextOverlap(left: TextLeafSnapshot, right: TextLeafSnapshot, tolerancePx = 3): boolean {
  if (left.insidePositionedOverlay || right.insidePositionedOverlay) return false;
  return rectanglesOverlap(left.rect, right.rect, tolerancePx);
}

function luminance([r, g, b]: ColorSnapshot): number {
  const channel = (value: number): number => {
    const normalized = value / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(foreground: ColorSnapshot, background: ColorSnapshot): number {
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * WCAG AA large-text definition: at least 18pt (24 CSS px), or at least 14pt
 * (18.66 CSS px) at bold weight (>= 700). Leaves without captured font metrics
 * deliberately fall back to the stricter normal-text bar.
 */
export function isWcagLargeText(fontSizePx: number | undefined, fontWeight: number | undefined): boolean {
  if (fontSizePx === undefined) return false;
  if (fontSizePx >= 24) return true;
  return fontSizePx >= 18.66 && (fontWeight ?? 400) >= 700;
}

export function wcagAaContrastThreshold(fontSizePx: number | undefined, fontWeight: number | undefined): number {
  return isWcagLargeText(fontSizePx, fontWeight) ? 3 : 4.5;
}

export function analyzeRenderedPage(snapshot: RenderedPageSnapshot): AntiSlopFinding[] {
  const findings: AntiSlopFinding[] = [];
  if (snapshot.viewportWidth <= 760 && snapshot.navHeight !== undefined && snapshot.navHeight > 180) {
    findings.push({
      severity: 'error',
      kind: 'mobile-nav-chrome-height',
      message: `mobile navigation chrome height ${Math.round(snapshot.navHeight)}px exceeds the 180px compact-navigation budget`,
    });
  }

  if (snapshot.scrollWidth > snapshot.viewportWidth + 1) {
    findings.push({
      severity: 'error',
      kind: 'horizontal-overflow',
      message: `document scrollWidth ${snapshot.scrollWidth}px exceeds viewport ${snapshot.viewportWidth}px`,
    });
    for (const offender of snapshot.overflowOffenders.slice(0, 8)) {
      findings.push({
        severity: 'error',
        kind: 'horizontal-overflow-offender',
        message: `${offender.label} right ${Math.round(offender.right)}px width ${Math.round(offender.width)}px: "${offender.text}"`,
      });
    }
  }

  let overlapCount = 0;
  for (let leftIndex = 0; leftIndex < snapshot.textLeaves.length && overlapCount < 8; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < snapshot.textLeaves.length && overlapCount < 8; rightIndex += 1) {
      const left = snapshot.textLeaves[leftIndex];
      const right = snapshot.textLeaves[rightIndex];
      if (shouldReportTextOverlap(left, right)) {
        overlapCount += 1;
        findings.push({
          severity: 'warning',
          kind: 'possible-text-overlap',
          message: `"${left.text.slice(0, 60)}" overlaps "${right.text.slice(0, 60)}"`,
        });
      }
    }
  }

  for (const element of snapshot.textLeaves.slice(0, 160)) {
    if (element.foreground === null || element.foreground[3] === 0 || element.background === null) continue;
    const ratio = contrastRatio(element.foreground, element.background);
    const threshold = wcagAaContrastThreshold(element.fontSizePx, element.fontWeight);
    if (ratio < threshold) {
      const classification = isWcagLargeText(element.fontSizePx, element.fontWeight) ? 'large' : 'normal';
      findings.push({
        severity: 'warning',
        kind: 'low-contrast',
        message: `"${element.text.slice(0, 60)}" contrast ratio ${ratio.toFixed(2)}:1 below WCAG AA ${threshold}:1 for ${classification} text`,
      });
    }
  }
  return findings;
}
