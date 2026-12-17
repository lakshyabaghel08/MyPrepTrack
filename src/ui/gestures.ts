/**
 * Zero-re-render 1:1 pointer gesture utility (Web Animations API settle).
 * - TRACK phase: direct transform writes on the target element (1:1 pointer).
 * - RELEASE phase: velocity-aware dismiss or spring-like snap-back along the same axis.
 * - Linked backdrop/opacity callback allows synchronized scrim fade during drag.
 */

export interface SwipeDismissOptions {
  axis: 'x' | 'y';
  /** Expected dismiss direction sign: -1 for left/up, +1 for right/down, 'both' for either horizontal side. */
  direction: -1 | 1 | 'both';
  /** Pixel travel distance at which drag progress equals 1. */
  maxTravelPx?: number;
  /** Fraction of distance to commit dismissal on slow release. */
  dismissRatio?: number;
  /** Minimum release velocity (px/ms) to commit dismissal on quick flick. */
  velocityThreshold?: number;
  /** Only start drag if predicate returns true for initial event (optional). */
  canStart?: (e: PointerEvent) => boolean;
  /** Linked progress callback (0 = resting, 1 = dismissed). */
  onProgress?: (progress: number) => void;
  onDismiss: (dir: -1 | 1) => void;
}

const INTERACTIVE_SEL = 'button, a, input, select, textarea, label, [data-no-drag]';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function attachSwipeDismiss(el: HTMLElement | null, opts: SwipeDismissOptions): () => void {
  if (!el) return () => {};

  const {
    axis,
    direction,
    maxTravelPx,
    dismissRatio = 0.36,
    velocityThreshold = 0.45,
    canStart,
    onProgress,
    onDismiss,
  } = opts;

  let active = false;
  let dragging = false;
  let pointerId = -1;
  let startX = 0;
  let startY = 0;
  let lastOffset = 0;
  let activeAnim: Animation | null = null;
  const samples: Array<{ pos: number; t: number }> = [];

  const getTravelLimit = () => {
    if (maxTravelPx && maxTravelPx > 0) return maxTravelPx;
    const rect = el.getBoundingClientRect();
    return Math.max(180, axis === 'x' ? rect.width || 248 : rect.height || 320);
  };

  const clampDelta = (raw: number) => {
    if (direction === 1) {
      if (raw >= 0) return raw;
      return raw * 0.18; // subtle rubber-band against locked edge
    }
    if (direction === -1) {
      if (raw <= 0) return raw;
      return raw * 0.18;
    }
    return raw;
  };

  const applyTransform = (delta: number, fadeOpacity = false) => {
    el.style.transform = axis === 'x' ? `translate3d(${delta}px, 0, 0)` : `translate3d(0, ${delta}px, 0)`;
    const travel = getTravelLimit();
    const progress = Math.min(1, Math.abs(delta) / travel);
    if (fadeOpacity) el.style.opacity = String(Math.max(0.15, 1 - progress * 0.85));
    onProgress?.(progress);
  };

  const resetInline = () => {
    el.style.transform = '';
    el.style.opacity = '';
    el.style.willChange = '';
    onProgress?.(0);
  };

  const releaseVelocity = () => {
    const now = performance.now();
    const recent = samples.filter((s) => now - s.t <= 95);
    if (recent.length < 2) return 0;
    const first = recent[0];
    const last = recent[recent.length - 1];
    const dt = Math.max(1, last.t - first.t);
    return (last.pos - first.pos) / dt;
  };

  const finishGesture = (delta: number) => {
    const travel = getTravelLimit();
    const vel = releaseVelocity();
    const sign: -1 | 1 = delta >= 0 ? 1 : -1;
    const allowsDir = direction === 'both' || direction === sign;
    const distPassed = Math.abs(delta) >= travel * dismissRatio;
    const velPassed = (direction === 'both' ? Math.abs(vel) : vel * (direction === 1 ? 1 : -1)) >= velocityThreshold;
    const shouldDismiss = allowsDir && (distPassed || velPassed);

    const fromTransform = axis === 'x' ? `translate3d(${delta}px, 0, 0)` : `translate3d(0, ${delta}px, 0)`;
    const reduced = prefersReducedMotion();

    if (shouldDismiss) {
      const targetDist = (direction === 'both' ? sign : direction) * travel;
      const toTransform = axis === 'x' ? `translate3d(${targetDist}px, 0, 0)` : `translate3d(0, ${targetDist}px, 0)`;
      if (reduced || typeof el.animate !== 'function') {
        resetInline();
        onDismiss(sign);
        return;
      }
      const speedFactor = Math.min(1, Math.max(0.35, 1 - Math.abs(vel) * 0.35));
      const duration = Math.round(210 * speedFactor);
      activeAnim = el.animate(
        [
          { transform: fromTransform, opacity: el.style.opacity || '1' },
          { transform: toTransform, opacity: direction === 'both' ? '0' : '1' },
        ],
        { duration, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' },
      );
      activeAnim.onfinish = () => {
        activeAnim?.cancel();
        activeAnim = null;
        resetInline();
        onDismiss(sign);
      };
      return;
    }

    // Snap back quickly on cancel
    if (reduced || typeof el.animate !== 'function') {
      resetInline();
      return;
    }
    activeAnim = el.animate(
      [
        { transform: fromTransform, opacity: el.style.opacity || '1' },
        { transform: 'translate3d(0, 0, 0)', opacity: '1' },
      ],
      { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' },
    );
    activeAnim.onfinish = () => {
      activeAnim?.cancel();
      activeAnim = null;
      resetInline();
    };
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement | null;
    if (!canStart && target?.closest(INTERACTIVE_SEL)) return;
    if (canStart && !canStart(e)) return;

    // Catch mid-flight release animation immediately
    if (activeAnim) {
      activeAnim.cancel();
      activeAnim = null;
    }
    active = true;
    dragging = false;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    lastOffset = 0;
    samples.length = 0;
    samples.push({ pos: axis === 'x' ? startX : startY, t: performance.now() });
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!active || e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!dragging) {
      const primary = axis === 'x' ? Math.abs(dx) : Math.abs(dy);
      const cross = axis === 'x' ? Math.abs(dy) : Math.abs(dx);
      if (primary < 6) return;
      if (cross > primary * 1.15) {
        active = false;
        return;
      }
      dragging = true;
      el.style.willChange = 'transform';
      try {
        el.setPointerCapture(pointerId);
      } catch {
        /* ignore */
      }
    }

    const raw = axis === 'x' ? dx : dy;
    const clamped = clampDelta(raw);
    lastOffset = clamped;
    samples.push({ pos: axis === 'x' ? e.clientX : e.clientY, t: performance.now() });
    if (samples.length > 8) samples.shift();
    applyTransform(clamped, direction === 'both');
  };

  const onPointerUpOrCancel = (e: PointerEvent) => {
    if (!active || e.pointerId !== pointerId) return;
    active = false;
    if (el.hasPointerCapture?.(pointerId)) {
      try {
        el.releasePointerCapture(pointerId);
      } catch {
        /* ignore */
      }
    }
    if (!dragging) return;
    dragging = false;
    finishGesture(lastOffset);
  };

  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('pointermove', onPointerMove);
  el.addEventListener('pointerup', onPointerUpOrCancel);
  el.addEventListener('pointercancel', onPointerUpOrCancel);

  return () => {
    activeAnim?.cancel();
    el.removeEventListener('pointerdown', onPointerDown);
    el.removeEventListener('pointermove', onPointerMove);
    el.removeEventListener('pointerup', onPointerUpOrCancel);
    el.removeEventListener('pointercancel', onPointerUpOrCancel);
  };
}
