import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
} from 'ts-fsrs';
import type { CardStateValue, RatingValue, ReviewProgress } from '../types';
import { formatIntervalLabel } from './date';

export const RATING_META: Record<
  RatingValue,
  { label: string; keyHint: string; description: string; tone: 'again' | 'hard' | 'good' | 'easy' }
> = {
  1: { label: '忘记', keyHint: '1', description: '完全没印象或答错，马上重来', tone: 'again' },
  2: { label: '困难', keyHint: '2', description: '想了很久才回忆起，缩短间隔', tone: 'hard' },
  3: { label: '良好', keyHint: '3', description: '正常回忆出词义与搭配', tone: 'good' },
  4: { label: '简单', keyHint: '4', description: '瞬间反应，大幅拉长复习周期', tone: 'easy' },
};

export function createInitialProgress(entryId: string, now: Date = new Date()): ReviewProgress {
  const empty = createEmptyCard(now);
  return {
    entryId,
    due: empty.due.getTime(),
    stability: empty.stability,
    difficulty: empty.difficulty,
    elapsed_days: empty.elapsed_days,
    scheduled_days: empty.scheduled_days,
    learning_steps: empty.learning_steps ?? 0,
    reps: empty.reps,
    lapses: empty.lapses,
    state: empty.state as CardStateValue,
    last_review: empty.last_review ? empty.last_review.getTime() : undefined,
    starred: false,
    wrongCount: 0,
    correctCount: 0,
  };
}

function toFsrsCard(progress: ReviewProgress): Card {
  return {
    due: new Date(progress.due),
    stability: progress.stability,
    difficulty: progress.difficulty,
    elapsed_days: progress.elapsed_days,
    scheduled_days: progress.scheduled_days,
    learning_steps: progress.learning_steps ?? 0,
    reps: progress.reps,
    lapses: progress.lapses,
    state: progress.state as State,
    last_review: progress.last_review ? new Date(progress.last_review) : undefined,
  };
}

function toGrade(rating: RatingValue): Grade {
  switch (rating) {
    case 1:
      return Rating.Again;
    case 2:
      return Rating.Hard;
    case 3:
      return Rating.Good;
    case 4:
      return Rating.Easy;
  }
}

export function createScheduler(requestRetention = 0.9) {
  const clamped = Math.max(0.75, Math.min(0.97, requestRetention));
  const params = generatorParameters({
    request_retention: clamped,
    maximum_interval: 365,
    enable_fuzz: true,
    enable_short_term: true,
  });
  return fsrs(params);
}

export interface SchedulingPreview {
  rating: RatingValue;
  nextDue: number;
  intervalLabel: string;
}

/**
 * Computes preview intervals for all 4 FSRS rating buttons.
 */
export function getSchedulingPreviews(
  progress: ReviewProgress | undefined,
  entryId: string,
  requestRetention = 0.9,
  now: Date = new Date()
): Record<RatingValue, SchedulingPreview> {
  const base = progress ?? createInitialProgress(entryId, now);
  const scheduler = createScheduler(requestRetention);
  const recordLog = scheduler.repeat(toFsrsCard(base), now);
  const nowMs = now.getTime();

  const build = (rating: RatingValue): SchedulingPreview => {
    const nextCard = recordLog[toGrade(rating)].card;
    const dueMs = nextCard.due.getTime();
    return {
      rating,
      nextDue: dueMs,
      intervalLabel: formatIntervalLabel(nowMs, dueMs),
    };
  };

  return {
    1: build(1),
    2: build(2),
    3: build(3),
    4: build(4),
  };
}

/**
 * Applies a user's FSRS rating and returns the updated ReviewProgress.
 */
export function scheduleReview(
  progress: ReviewProgress | undefined,
  entryId: string,
  rating: RatingValue,
  requestRetention = 0.9,
  now: Date = new Date()
): ReviewProgress {
  const base = progress ?? createInitialProgress(entryId, now);
  const scheduler = createScheduler(requestRetention);
  const recordLog = scheduler.repeat(toFsrsCard(base), now);
  const nextCard = recordLog[toGrade(rating)].card;

  return {
    entryId,
    due: nextCard.due.getTime(),
    stability: nextCard.stability,
    difficulty: nextCard.difficulty,
    elapsed_days: nextCard.elapsed_days,
    scheduled_days: nextCard.scheduled_days,
    learning_steps: nextCard.learning_steps ?? 0,
    reps: nextCard.reps,
    lapses: nextCard.lapses,
    state: nextCard.state as CardStateValue,
    last_review: nextCard.last_review ? nextCard.last_review.getTime() : now.getTime(),
    starred: base.starred,
    wrongCount: base.wrongCount + (rating === 1 ? 1 : 0),
    correctCount: base.correctCount + (rating >= 3 ? 1 : 0),
  };
}

export type MasteryBucket = 'new' | 'learning' | 'mastered';

export function getMasteryBucket(progress?: ReviewProgress): MasteryBucket {
  if (!progress || progress.reps === 0) return 'new';
  if (progress.state === 2 && progress.stability >= 7) return 'mastered';
  return 'learning';
}

export function isHardEntry(progress?: ReviewProgress): boolean {
  if (!progress) return false;
  return progress.lapses >= 2 || progress.wrongCount >= 2 || (progress.reps >= 2 && progress.difficulty >= 7.2);
}

export function isDueForReview(progress: ReviewProgress | undefined, nowMs: number = Date.now()): boolean {
  if (!progress || progress.reps === 0) return false;
  return progress.due <= nowMs;
}
