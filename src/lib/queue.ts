import type {
  AppSettings,
  EnrichedEntry,
  EntryCategory,
  ReviewProgress,
  StudyLog,
  StudyScope,
  VocabEntry,
} from '../types';
import { addDays, getLocalDateKey } from './date';
import { getMasteryBucket, isDueForReview, isHardEntry } from './fsrs';

export function filterByScope(items: EnrichedEntry[], scope: StudyScope): EnrichedEntry[] {
  switch (scope) {
    case 'all':
      return items;
    case 'word':
    case 'polysemy':
    case 'phrase':
    case 'writing':
      return items.filter((item) => item.entry.category === scope);
    case 'hard':
      return items.filter((item) => isHardEntry(item.progress));
    case 'starred':
      return items.filter((item) => Boolean(item.progress?.starred));
    case 'custom':
      return items.filter((item) => Boolean(item.entry.isCustom));
  }
}

export interface TodayStats {
  todayKey: string;
  reviewedToday: number;
  newLearnedToday: number;
  dueCount: number;
  newAvailableCount: number;
  totalEntries: number;
  masteredCount: number;
  learningCount: number;
  unseenCount: number;
  hardCount: number;
  starredCount: number;
  streakDays: number;
  retentionRate: number | null;
  categoryCounts: Record<EntryCategory, { total: number; mastered: number; due: number }>;
}

export function computeTodayStats(
  entries: VocabEntry[],
  progressMap: Map<string, ReviewProgress>,
  logs: StudyLog[],
  now: Date = new Date()
): TodayStats {
  const todayKey = getLocalDateKey(now);
  const nowMs = now.getTime();

  const todayLogs = logs.filter((l) => l.dateKey === todayKey);
  const reviewedToday = todayLogs.length;
  const newLearnedToday = new Set(todayLogs.filter((l) => l.isNew).map((l) => l.entryId)).size;

  let dueCount = 0;
  let masteredCount = 0;
  let learningCount = 0;
  let unseenCount = 0;
  let hardCount = 0;
  let starredCount = 0;

  const categoryCounts: Record<EntryCategory, { total: number; mastered: number; due: number }> = {
    word: { total: 0, mastered: 0, due: 0 },
    polysemy: { total: 0, mastered: 0, due: 0 },
    phrase: { total: 0, mastered: 0, due: 0 },
    writing: { total: 0, mastered: 0, due: 0 },
  };

  for (const entry of entries) {
    const prog = progressMap.get(entry.id);
    const bucket = getMasteryBucket(prog);
    const due = isDueForReview(prog, nowMs);

    categoryCounts[entry.category].total++;
    if (bucket === 'mastered') {
      masteredCount++;
      categoryCounts[entry.category].mastered++;
    } else if (bucket === 'learning') {
      learningCount++;
    } else {
      unseenCount++;
    }

    if (due) {
      dueCount++;
      categoryCounts[entry.category].due++;
    }
    if (isHardEntry(prog)) hardCount++;
    if (prog?.starred) starredCount++;
  }

  // Compute active streak days
  const activeDates = new Set(logs.map((l) => l.dateKey));
  let streakDays = 0;
  let cursor = new Date(now);
  if (!activeDates.has(getLocalDateKey(cursor))) {
    // Allow streak to continue if user studied yesterday and hasn't studied yet today
    cursor = addDays(cursor, -1);
  }
  while (activeDates.has(getLocalDateKey(cursor))) {
    streakDays++;
    cursor = addDays(cursor, -1);
  }

  // Retention rate over recent 30 days of non-new reviews
  const thirtyDaysAgo = nowMs - 30 * 24 * 60 * 60 * 1000;
  const recentReviews = logs.filter((l) => l.timestamp >= thirtyDaysAgo && !l.isNew);
  const retentionRate =
    recentReviews.length > 0
      ? Math.round((recentReviews.filter((l) => l.rating >= 2).length / recentReviews.length) * 100)
      : null;

  return {
    todayKey,
    reviewedToday,
    newLearnedToday,
    dueCount,
    newAvailableCount: unseenCount,
    totalEntries: entries.length,
    masteredCount,
    learningCount,
    unseenCount,
    hardCount,
    starredCount,
    streakDays,
    retentionRate,
    categoryCounts,
  };
}

/**
 * Builds the study queue for an FSRS session:
 * 1) Overdue / due cards (earliest due first), up to dailyReviewLimit
 * 2) Unseen new cards (prioritizing higher exam frequency), respecting remaining dailyNewLimit
 * 3) If `allowPracticeAhead` is true and queue is empty, includes upcoming/scope cards for extra practice.
 */
export function buildStudyQueue(
  entries: VocabEntry[],
  progressMap: Map<string, ReviewProgress>,
  logs: StudyLog[],
  settings: AppSettings,
  options: {
    scope: StudyScope;
    allowPracticeAhead?: boolean;
    maxSessionCards?: number;
    now?: Date;
  }
): EnrichedEntry[] {
  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const todayKey = getLocalDateKey(now);

  const enriched: EnrichedEntry[] = entries.map((entry) => ({
    entry,
    progress: progressMap.get(entry.id),
  }));
  const scoped = filterByScope(enriched, options.scope);

  // Special scopes like 'hard' or 'starred' include all matching cards (due first, then by wrongCount/due)
  if (options.scope === 'hard' || options.scope === 'starred') {
    const sorted = [...scoped].sort((a, b) => {
      const aDue = isDueForReview(a.progress, nowMs) ? 0 : 1;
      const bDue = isDueForReview(b.progress, nowMs) ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;
      return (b.progress?.wrongCount ?? 0) - (a.progress?.wrongCount ?? 0);
    });
    return options.maxSessionCards ? sorted.slice(0, options.maxSessionCards) : sorted;
  }

  const todayLogs = logs.filter((l) => l.dateKey === todayKey);
  const newLearnedToday = new Set(todayLogs.filter((l) => l.isNew).map((l) => l.entryId)).size;
  const remainingNewQuota = Math.max(0, settings.dailyNewLimit - newLearnedToday);

  const dueCards = scoped
    .filter((item) => isDueForReview(item.progress, nowMs))
    .sort((a, b) => (a.progress?.due ?? 0) - (b.progress?.due ?? 0))
    .slice(0, settings.dailyReviewLimit);

  const newCards = scoped
    .filter((item) => !item.progress || item.progress.reps === 0)
    .sort((a, b) => {
      if (b.entry.frequency !== a.entry.frequency) return b.entry.frequency - a.entry.frequency;
      return a.entry.createdAt - b.entry.createdAt;
    })
    .slice(0, options.allowPracticeAhead ? Math.max(10, remainingNewQuota) : remainingNewQuota);

  // Interleave due cards and new cards slightly so sessions feel fresh (e.g., 2 due -> 1 new)
  const combined: EnrichedEntry[] = [];
  let di = 0;
  let ni = 0;
  while (di < dueCards.length || ni < newCards.length) {
    if (di < dueCards.length) combined.push(dueCards[di++]);
    if (di < dueCards.length) combined.push(dueCards[di++]);
    if (ni < newCards.length) combined.push(newCards[ni++]);
  }

  if (combined.length === 0 && options.allowPracticeAhead) {
    const ahead = [...scoped]
      .sort((a, b) => (a.progress?.due ?? Number.MAX_SAFE_INTEGER) - (b.progress?.due ?? Number.MAX_SAFE_INTEGER))
      .slice(0, options.maxSessionCards ?? 15);
    return ahead;
  }

  return options.maxSessionCards ? combined.slice(0, options.maxSessionCards) : combined;
}

export interface HeatmapDay {
  dateKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export function buildHeatmapData(logs: StudyLog[], days = 84, now: Date = new Date()): HeatmapDay[] {
  const counts = new Map<string, number>();
  for (const log of logs) {
    counts.set(log.dateKey, (counts.get(log.dateKey) ?? 0) + 1);
  }

  const result: HeatmapDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dateKey = getLocalDateKey(addDays(now, -i));
    const count = counts.get(dateKey) ?? 0;
    const level: 0 | 1 | 2 | 3 | 4 =
      count === 0 ? 0 : count < 8 ? 1 : count < 20 ? 2 : count < 40 ? 3 : 4;
    result.push({ dateKey, count, level });
  }
  return result;
}

/**
 * Generates multiple-choice distractors from the same category when possible.
 */
export function buildQuizOptions(target: VocabEntry, pool: VocabEntry[], count = 4): VocabEntry[] {
  const sameCategory = pool.filter((e) => e.id !== target.id && e.category === target.category);
  const fallback = pool.filter((e) => e.id !== target.id && e.category !== target.category);

  const shuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const distractors = [...shuffle(sameCategory), ...shuffle(fallback)].slice(0, Math.max(0, count - 1));
  return shuffle([target, ...distractors]);
}
