/**
 * Lightweight Android tactile haptic feedback via Vibration API.
 * Silently no-ops on desktop or browsers without vibration support.
 */

export type HapticPattern = 'tap' | 'flip' | 'good' | 'again' | 'star';

const PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 10,
  flip: 14,
  good: 18,
  again: [22, 38, 22],
  star: [12, 24, 12],
};

export function isHapticsSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function triggerHaptic(pattern: HapticPattern, enabled = true): void {
  if (!enabled || !isHapticsSupported()) return;
  try {
    navigator.vibrate(PATTERNS[pattern]);
  } catch {
    // Ignore browser autoplay / gesture restriction errors
  }
}
