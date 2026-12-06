/**
 * Local date key helpers (YYYY-MM-DD) for daily progress & study heatmap.
 */

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(date: Date, delta: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + delta);
  return next;
}

/**
 * Computes the next upcoming CET-6 exam date (typically the 2nd Saturday of June or December).
 */
export function getNextDefaultCet6Date(now: Date = new Date()): string {
  const candidates: Date[] = [];
  for (const year of [now.getFullYear(), now.getFullYear() + 1]) {
    for (const month of [5, 11]) {
      // month is 0-indexed: 5 = June, 11 = December
      const firstOfMonth = new Date(year, month, 1);
      const dayOfWeek = firstOfMonth.getDay(); // 0=Sun..6=Sat
      const firstSatOffset = (6 - dayOfWeek + 7) % 7;
      const secondSaturday = new Date(year, month, 1 + firstSatOffset + 7);
      candidates.push(secondSaturday);
    }
  }
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const upcoming = candidates.find((d) => d.getTime() >= todayMidnight) ?? candidates[candidates.length - 1];
  return getLocalDateKey(upcoming);
}

export function daysUntilDate(dateKey: string, now: Date = new Date()): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return 0;
  const target = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}

export function formatIntervalLabel(fromMs: number, dueMs: number): string {
  const diffSec = Math.max(0, Math.round((dueMs - fromMs) / 1000));
  if (diffSec < 60) return '1 分钟内';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `${diffHours} 小时`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays < 30) return `${diffDays} 天`;
  const diffMonths = Math.round(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths} 个月`;
  const diffYears = (diffDays / 365).toFixed(1).replace(/\.0$/, '');
  return `${diffYears} 年`;
}

export function formatRelativeDue(dueMs: number, nowMs: number = Date.now()): string {
  if (dueMs <= nowMs) return '现在到期';
  return `${formatIntervalLabel(nowMs, dueMs)}后`;
}
