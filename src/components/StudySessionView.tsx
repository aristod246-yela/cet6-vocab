import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  Hand,
  HelpCircle,
  Lightbulb,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Star,
  Volume2,
  X,
} from 'lucide-react';
import { getSchedulingPreviews, RATING_META } from '../lib/fsrs';
import { triggerHaptic } from '../lib/haptics';
import { buildQuizOptions } from '../lib/queue';
import { isSpeechSupported, speakText, stopSpeaking } from '../lib/speech';
import { buildMaskedHint, diffSpelling, isAnswerMatch, splitClozeSentence } from '../lib/textDiff';
import {
  CATEGORY_META,
  type AppSettings,
  type EnrichedEntry,
  type RatingValue,
  type ReviewProgress,
  type StudyMode,
  type StudyScope,
  type VocabEntry,
} from '../types';

export interface UndoRecord {
  entryId: string;
  previousProgress?: ReviewProgress;
  logId: number;
  cardIndex: number;
  requeuedId?: string;
}

interface StudySessionViewProps {
  queue: EnrichedEntry[];
  allEntries: VocabEntry[];
  mode: StudyMode;
  scope: StudyScope;
  settings: AppSettings;
  onChangeMode: (mode: StudyMode) => void;
  onRate: (entry: VocabEntry, rating: RatingValue, mode: StudyMode) => Promise<{
    previousProgress?: ReviewProgress;
    updatedProgress: ReviewProgress;
    logId: number;
  }>;
  onUndo: (record: UndoRecord) => Promise<void>;
  onToggleStar: (entryId: string) => Promise<void>;
  onToggleDirection: () => void;
  onToggleAccent: () => void;
  onRestartPracticeAhead: () => void;
  onBackDashboard: () => void;
}

const MODE_LABELS: { id: StudyMode; label: string }[] = [
  { id: 'flashcard', label: '闪卡' },
  { id: 'cloze', label: '完形' },
  { id: 'dictation', label: '听写' },
  { id: 'quiz', label: '速刷' },
];

const SCOPE_NAMES: Record<StudyScope, string> = {
  all: '全部词库',
  word: '核心高频词',
  polysemy: '熟词僻义',
  phrase: '短语搭配',
  writing: '写作词块',
  hard: '顽固易错',
  starred: '我的收藏',
  custom: '自定义词库',
};

const SWIPE_THRESHOLD = 82;

export function StudySessionView({
  queue: initialQueue,
  allEntries,
  mode,
  scope,
  settings,
  onChangeMode,
  onRate,
  onUndo,
  onToggleStar,
  onToggleDirection,
  onToggleAccent,
  onRestartPracticeAhead,
  onBackDashboard,
}: StudySessionViewProps) {
  const [sessionQueue, setSessionQueue] = useState<EnrichedEntry[]>(initialQueue);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [userInput, setUserInput] = useState('');
  const [submittedInput, setSubmittedInput] = useState<string | null>(null);
  const [selectedQuizId, setSelectedQuizId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<UndoRecord[]>([]);
  const [requeueCounts, setRequeueCounts] = useState<Record<string, number>>({});
  const [sessionStats, setSessionStats] = useState<Record<RatingValue, number>>({
    1: 0,
    2: 0,
    3: 0,
    4: 0,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Android / mobile touch swipe state for revealed flashcards
  const [swipeDx, setSwipeDx] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number; locked: 'none' | 'horizontal' | 'vertical' } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const speechOk = isSpeechSupported();

  // Sync queue when parent starts a fresh session
  useEffect(() => {
    setSessionQueue(initialQueue);
    setCurrentIndex(0);
    setRevealed(false);
    setShowHint(false);
    setUserInput('');
    setSubmittedInput(null);
    setSelectedQuizId(null);
    setUndoStack([]);
    setRequeueCounts({});
    setSessionStats({ 1: 0, 2: 0, 3: 0, 4: 0 });
    setSwipeDx(0);
  }, [initialQueue]);

  const currentItem = sessionQueue[currentIndex];
  const isFinished = sessionQueue.length > 0 && currentIndex >= sessionQueue.length;

  // Reset per-card UI when card or mode changes
  useEffect(() => {
    setRevealed(false);
    setShowHint(false);
    setUserInput('');
    setSubmittedInput(null);
    setSelectedQuizId(null);
    setSwipeDx(0);
  }, [currentIndex, mode]);

  // Auto-focus input in cloze/dictation mode on desktop (avoid abrupt keyboard popup on small mobile screens)
  useEffect(() => {
    if (
      (mode === 'cloze' || mode === 'dictation') &&
      !revealed &&
      currentItem &&
      typeof window !== 'undefined' &&
      window.innerWidth >= 768
    ) {
      const timer = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }
  }, [mode, revealed, currentItem]);

  // Auto-play audio on card arrival when enabled or in dictation mode
  useEffect(() => {
    if (!currentItem || !speechOk) return;
    const shouldSpeak =
      mode === 'dictation' ||
      (settings.autoPlayAudio &&
        (mode === 'flashcard' ? settings.flashcardDirection === 'en-cn' : mode === 'quiz'));

    if (shouldSpeak) {
      const timer = setTimeout(() => {
        speakText(currentItem.entry.term, {
          accent: settings.voiceAccent,
          rate: settings.speechRate,
        });
      }, 140);
      return () => {
        clearTimeout(timer);
        stopSpeaking();
      };
    }
    return () => stopSpeaking();
  }, [
    currentItem?.entry.id,
    currentIndex,
    mode,
    settings.autoPlayAudio,
    settings.flashcardDirection,
    settings.voiceAccent,
    settings.speechRate,
    speechOk,
  ]);

  const previews = useMemo(() => {
    if (!currentItem) return null;
    return getSchedulingPreviews(currentItem.progress, currentItem.entry.id, settings.requestRetention);
  }, [currentItem, settings.requestRetention]);

  const clozeParts = useMemo(() => {
    if (!currentItem) return null;
    return splitClozeSentence(currentItem.entry.example, currentItem.entry.clozeTarget);
  }, [currentItem]);

  const quizOptions = useMemo(() => {
    if (!currentItem || mode !== 'quiz') return [];
    return buildQuizOptions(currentItem.entry, allEntries, 4);
  }, [currentItem?.entry.id, currentIndex, mode, allEntries]);

  const expectedTypedAnswer = useMemo(() => {
    if (!currentItem) return '';
    if (mode === 'cloze' && clozeParts?.found) return clozeParts.target;
    return currentItem.entry.term;
  }, [currentItem, mode, clozeParts]);

  const inputMatches = useMemo(() => {
    if (submittedInput === null || !currentItem) return false;
    return (
      isAnswerMatch(submittedInput, expectedTypedAnswer) ||
      isAnswerMatch(submittedInput, currentItem.entry.term)
    );
  }, [submittedInput, expectedTypedAnswer, currentItem]);

  const handleSpeakTerm = useCallback(
    (slow = false) => {
      if (!currentItem) return;
      triggerHaptic('tap', settings.hapticFeedback);
      speakText(currentItem.entry.term, {
        accent: settings.voiceAccent,
        rate: slow ? Math.max(0.6, settings.speechRate - 0.25) : settings.speechRate,
      });
    },
    [currentItem, settings.voiceAccent, settings.speechRate, settings.hapticFeedback]
  );

  const handleSpeakExample = useCallback(() => {
    if (!currentItem) return;
    triggerHaptic('tap', settings.hapticFeedback);
    speakText(currentItem.entry.example, {
      accent: settings.voiceAccent,
      rate: Math.max(0.75, settings.speechRate - 0.05),
    });
  }, [currentItem, settings.voiceAccent, settings.speechRate, settings.hapticFeedback]);

  const handleRevealFlashcard = useCallback(() => {
    if (revealed || !currentItem) return;
    triggerHaptic('flip', settings.hapticFeedback);
    setRevealed(true);
    if (speechOk && settings.flashcardDirection === 'cn-en') {
      speakText(currentItem.entry.term, { accent: settings.voiceAccent, rate: settings.speechRate });
    }
  }, [revealed, currentItem, settings.hapticFeedback, settings.flashcardDirection, settings.voiceAccent, settings.speechRate, speechOk]);

  const handleRateCard = useCallback(
    async (rating: RatingValue) => {
      if (!currentItem || isSubmitting) return;
      triggerHaptic(rating === 1 ? 'again' : 'good', settings.hapticFeedback);
      setIsSubmitting(true);
      setSwipeDx(0);
      try {
        const { previousProgress, updatedProgress, logId } = await onRate(currentItem.entry, rating, mode);

        let requeuedId: string | undefined;
        setSessionQueue((prev) => {
          const next = prev.map((item, idx) =>
            idx === currentIndex ? { ...item, progress: updatedProgress } : item
          );
          const retries = requeueCounts[currentItem.entry.id] ?? 0;
          if (rating === 1 && mode !== 'quiz' && retries < 2) {
            const insertPos = Math.min(next.length, currentIndex + 4);
            requeuedId = currentItem.entry.id;
            next.splice(insertPos, 0, { entry: currentItem.entry, progress: updatedProgress });
          }
          return next;
        });

        if (rating === 1 && mode !== 'quiz' && (requeueCounts[currentItem.entry.id] ?? 0) < 2) {
          setRequeueCounts((prev) => ({
            ...prev,
            [currentItem.entry.id]: (prev[currentItem.entry.id] ?? 0) + 1,
          }));
        }

        setUndoStack((prev) => [
          ...prev,
          {
            entryId: currentItem.entry.id,
            previousProgress,
            logId,
            cardIndex: currentIndex,
            requeuedId,
          },
        ]);
        setSessionStats((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));
        setCurrentIndex((i) => i + 1);
      } finally {
        setIsSubmitting(false);
      }
    },
    [currentItem, currentIndex, isSubmitting, mode, onRate, requeueCounts, settings.hapticFeedback]
  );

  const handleUndoLast = useCallback(async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last || isSubmitting) return;
    triggerHaptic('tap', settings.hapticFeedback);
    setIsSubmitting(true);
    try {
      await onUndo(last);
      setUndoStack((prev) => prev.slice(0, -1));
      setSessionQueue((prev) => {
        const next = [...prev];
        if (last.requeuedId) {
          const dupIdx = next.findIndex((item, idx) => idx > last.cardIndex && item.entry.id === last.requeuedId);
          if (dupIdx !== -1) next.splice(dupIdx, 1);
        }
        if (next[last.cardIndex]) {
          next[last.cardIndex] = { ...next[last.cardIndex], progress: last.previousProgress };
        }
        return next;
      });
      setCurrentIndex(last.cardIndex);
      setRevealed(false);
    } finally {
      setIsSubmitting(false);
    }
  }, [undoStack, isSubmitting, onUndo, settings.hapticFeedback]);

  const handleCheckTypedAnswer = useCallback(() => {
    if (!currentItem) return;
    const matched =
      isAnswerMatch(userInput, expectedTypedAnswer) || isAnswerMatch(userInput, currentItem.entry.term);
    triggerHaptic(matched ? 'good' : 'again', settings.hapticFeedback);
    setSubmittedInput(userInput);
    setRevealed(true);
    // Dismiss Android soft keyboard cleanly so the FSRS dock is immediately visible
    inputRef.current?.blur();
    if (speechOk) {
      speakText(currentItem.entry.term, { accent: settings.voiceAccent, rate: settings.speechRate });
    }
  }, [currentItem, userInput, expectedTypedAnswer, speechOk, settings.voiceAccent, settings.speechRate, settings.hapticFeedback]);

  const handleQuizSelect = useCallback(
    (option: VocabEntry) => {
      if (!currentItem || selectedQuizId !== null) return;
      triggerHaptic(option.id === currentItem.entry.id ? 'good' : 'again', settings.hapticFeedback);
      setSelectedQuizId(option.id);
      setRevealed(true);
    },
    [currentItem, selectedQuizId, settings.hapticFeedback]
  );

  const handleQuizNext = useCallback(async () => {
    if (!currentItem || selectedQuizId === null) return;
    const isCorrect = selectedQuizId === currentItem.entry.id;
    await handleRateCard(isCorrect ? 3 : 1);
  }, [currentItem, selectedQuizId, handleRateCard]);

  const handleStarClick = useCallback(async () => {
    if (!currentItem) return;
    await onToggleStar(currentItem.entry.id);
    setSessionQueue((prev) =>
      prev.map((item) =>
        item.entry.id === currentItem.entry.id
          ? {
              ...item,
              progress: item.progress
                ? { ...item.progress, starred: !item.progress.starred }
                : undefined,
            }
          : item
      )
    );
  }, [currentItem, onToggleStar]);

  // Touch swipe handlers for Android one-handed flashcard review
  const handleTouchStart = (e: React.TouchEvent) => {
    if (mode !== 'flashcard' || !revealed || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, locked: 'none' };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const state = touchStartRef.current;
    if (!state || mode !== 'flashcard' || !revealed || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - state.x;
    const dy = t.clientY - state.y;

    if (state.locked === 'none') {
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        state.locked = 'horizontal';
      } else if (Math.abs(dy) > 14) {
        state.locked = 'vertical';
      }
    }

    if (state.locked === 'horizontal') {
      const clamped = Math.max(-140, Math.min(140, dx));
      setSwipeDx(clamped);
    }
  };

  const handleTouchEnd = () => {
    const state = touchStartRef.current;
    touchStartRef.current = null;
    if (!state || state.locked !== 'horizontal') {
      setSwipeDx(0);
      return;
    }

    if (swipeDx <= -SWIPE_THRESHOLD) {
      void handleRateCard(1); // Swipe left -> Again
    } else if (swipeDx >= SWIPE_THRESHOLD) {
      void handleRateCard(3); // Swipe right -> Good
    } else {
      setSwipeDx(0);
    }
  };

  // Global keyboard shortcuts for desktop speed
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!currentItem || isFinished) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (isTyping) {
        if (e.key === 'Enter' && !revealed && (mode === 'cloze' || mode === 'dictation')) {
          e.preventDefault();
          handleCheckTypedAnswer();
        }
        return;
      }

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (mode === 'quiz' && revealed) {
          void handleQuizNext();
        } else if (!revealed) {
          if (mode === 'cloze' || mode === 'dictation') {
            handleCheckTypedAnswer();
          } else {
            handleRevealFlashcard();
          }
        }
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleSpeakTerm(false);
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        void handleStarClick();
      } else if ((e.key === 'z' || e.key === 'Z') && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        void handleUndoLast();
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (mode === 'quiz' && !revealed && quizOptions[idx]) {
          e.preventDefault();
          handleQuizSelect(quizOptions[idx]);
        } else if (mode !== 'quiz' && revealed) {
          e.preventDefault();
          void handleRateCard(Number(e.key) as RatingValue);
        }
      } else if (e.key === 'Enter' && mode === 'quiz' && revealed) {
        e.preventDefault();
        void handleQuizNext();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentItem,
    isFinished,
    mode,
    revealed,
    quizOptions,
    handleCheckTypedAnswer,
    handleQuizNext,
    handleQuizSelect,
    handleRateCard,
    handleRevealFlashcard,
    handleSpeakTerm,
    handleStarClick,
    handleUndoLast,
  ]);

  // Empty queue state
  if (sessionQueue.length === 0) {
    return (
      <div className="mx-auto max-w-xl pb-24 pt-4 lg:pb-12 animate-reveal">
        <div className="surface-card rounded-3xl p-7 text-center space-y-4 sm:p-8">
          <div
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--brand-soft)', color: 'var(--brand)' }}
          >
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h2 className="font-editorial text-2xl font-bold">当前范围暂无待复习词条</h2>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
            范围「{SCOPE_NAMES[scope]}」今日复习任务已全部完成，或该分组下暂时还没有符合条件的词条。
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onRestartPracticeAhead}
              className="btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-semibold"
            >
              <RefreshCw className="h-4 w-4" />
              提前加练一轮
            </button>
            <button
              type="button"
              onClick={onBackDashboard}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border px-5 py-2.5 text-sm font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--ink-primary)',
              }}
            >
              返回概览
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Session completion summary
  if (isFinished) {
    const totalRated = sessionStats[1] + sessionStats[2] + sessionStats[3] + sessionStats[4];
    const passCount = sessionStats[2] + sessionStats[3] + sessionStats[4];
    const accuracy = totalRated > 0 ? Math.round((passCount / totalRated) * 100) : 100;

    return (
      <div className="mx-auto max-w-xl pb-24 pt-4 lg:pb-12 animate-reveal">
        <div className="surface-card rounded-3xl p-7 text-center space-y-6 sm:p-8">
          <div
            className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--brand-soft)', color: 'var(--brand)' }}
          >
            <Sparkles className="h-8 w-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-editorial text-2xl font-bold">本轮复习完成！</h2>
            <p className="text-sm" style={{ color: 'var(--ink-secondary)' }}>
              所有卡片已根据 FSRS 算法重新计算下次复习时间并保存在本地。
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="surface-subtle rounded-2xl p-3">
              <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                本轮刷卡
              </div>
              <div className="mt-1 font-editorial text-2xl font-bold">{totalRated}</div>
            </div>
            <div className="surface-subtle rounded-2xl p-3">
              <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                回忆正确率
              </div>
              <div className="mt-1 font-editorial text-2xl font-bold" style={{ color: 'var(--brand)' }}>
                {accuracy}%
              </div>
            </div>
            <div className="surface-subtle rounded-2xl p-3">
              <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                良好/简单
              </div>
              <div className="mt-1 font-editorial text-2xl font-bold" style={{ color: 'var(--sky)' }}>
                {sessionStats[3] + sessionStats[4]}
              </div>
            </div>
            <div className="surface-subtle rounded-2xl p-3">
              <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                忘记重练
              </div>
              <div className="mt-1 font-editorial text-2xl font-bold" style={{ color: 'var(--rose)' }}>
                {sessionStats[1]}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={onRestartPracticeAhead}
              className="btn-primary inline-flex min-h-[46px] items-center gap-2 rounded-2xl px-6 py-2.5 text-sm font-semibold"
            >
              <RefreshCw className="h-4 w-4" />
              再来一轮加练
            </button>
            <button
              type="button"
              onClick={onBackDashboard}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl border px-5 py-2.5 text-sm font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--ink-primary)',
              }}
            >
              <ArrowLeft className="h-4 w-4" />
              回到概览
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { entry, progress } = currentItem;
  const catMeta = CATEGORY_META[entry.category];
  const progressPct = Math.round(((currentIndex + 1) / sessionQueue.length) * 100);
  const isStarred = Boolean(progress?.starred);
  const isNewCard = !progress || progress.reps === 0;

  const renderAnswerDetails = () => {
    const parts = splitClozeSentence(entry.example, entry.clozeTarget);

    return (
      <div className="space-y-4 border-t pt-5 animate-reveal" style={{ borderColor: 'var(--border-subtle)' }}>
        {/* Core Meaning */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-baseline gap-2">
            {entry.pos && !entry.meaning.startsWith(entry.pos.split(' ')[0]) && (
              <span
                className="rounded-md px-2 py-0.5 font-mono-code text-xs font-semibold"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
              >
                {entry.pos}
              </span>
            )}
            <p className="text-lg font-bold leading-snug sm:text-xl" style={{ color: 'var(--ink-primary)' }}>
              {entry.meaning}
            </p>
          </div>

          {entry.commonMeaning && (
            <div
              className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-2xl border px-3.5 py-2.5 text-xs"
              style={{
                backgroundColor: 'var(--amber-soft)',
                borderColor: 'var(--amber-border)',
              }}
            >
              <span className="font-bold" style={{ color: 'var(--amber)' }}>
                熟词僻义避坑：
              </span>
              <span style={{ color: 'var(--ink-secondary)' }}>常见义「{entry.commonMeaning}」</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--amber)' }} />
              <span className="font-semibold" style={{ color: 'var(--ink-primary)' }}>
                六级高频考「{entry.meaning}」
              </span>
            </div>
          )}
        </div>

        {/* Authentic Context Example */}
        <div className="surface-subtle rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold tracking-wide uppercase" style={{ color: 'var(--ink-muted)' }}>
              六级语境例句
            </span>
            {speechOk && (
              <button
                type="button"
                onClick={handleSpeakExample}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-opacity hover:opacity-80"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--brand)' }}
              >
                <Volume2 className="h-3.5 w-3.5" />
                朗读例句
              </button>
            )}
          </div>
          <p className="font-editorial text-[15px] leading-relaxed sm:text-base" style={{ color: 'var(--ink-primary)' }}>
            {parts.found ? (
              <>
                {parts.before}
                <mark
                  className="rounded px-1 py-0.5 font-semibold"
                  style={{ backgroundColor: 'var(--brand-soft)', color: 'var(--brand)' }}
                >
                  {parts.target}
                </mark>
                {parts.after}
              </>
            ) : (
              entry.example
            )}
          </p>
          <p className="text-xs leading-relaxed sm:text-sm" style={{ color: 'var(--ink-secondary)' }}>
            {entry.exampleCn}
          </p>
        </div>

        {/* Exam Tips / Collocation Note */}
        {entry.tips && (
          <div
            className="flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs leading-relaxed sm:text-sm"
            style={{
              backgroundColor: 'var(--brand-soft)',
              borderColor: 'var(--brand-border)',
              color: 'var(--ink-primary)',
            }}
          >
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--brand)' }} />
            <div>
              <span className="font-semibold" style={{ color: 'var(--brand)' }}>
                考点与助记：
              </span>
              {entry.tips}
            </div>
          </div>
        )}

        {/* Tags + Swipe hint on touch devices */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {entry.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-lg px-2 py-0.5 text-[11px]"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-muted)' }}
              >
                #{tag}
              </span>
            ))}
          </div>
          {mode === 'flashcard' && (
            <span className="inline-flex items-center gap-1 text-[11px] lg:hidden" style={{ color: 'var(--ink-muted)' }}>
              <Hand className="h-3 w-3" />
              左滑忘记 · 右滑良好
            </span>
          )}
        </div>
      </div>
    );
  };

  // Shared FSRS 4-grade buttons (rendered inline on desktop, pinned in thumb dock on Android/mobile)
  const renderFsrsButtons = () => {
    if (!previews) return null;
    return (
      <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
        {([1, 2, 3, 4] as RatingValue[]).map((rating) => {
          const meta = RATING_META[rating];
          const preview = previews[rating];
          const toneColor =
            meta.tone === 'again'
              ? 'var(--rose)'
              : meta.tone === 'hard'
                ? 'var(--amber)'
                : meta.tone === 'good'
                  ? 'var(--brand)'
                  : 'var(--sky)';
          const toneSoft =
            meta.tone === 'again'
              ? 'var(--rose-soft)'
              : meta.tone === 'hard'
                ? 'var(--amber-soft)'
                : meta.tone === 'good'
                  ? 'var(--brand-soft)'
                  : 'var(--sky-soft)';

          const suggested =
            (mode === 'cloze' || mode === 'dictation') &&
            ((inputMatches && rating === 3) || (!inputMatches && rating === 1));

          return (
            <button
              key={rating}
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleRateCard(rating)}
              className="flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-2xl border px-1.5 py-2 transition-transform active:scale-95 sm:min-h-[60px] sm:px-3 sm:py-3"
              style={{
                backgroundColor: toneSoft,
                borderColor: suggested ? toneColor : 'var(--border-subtle)',
                boxShadow: suggested ? `0 0 0 1px ${toneColor}` : undefined,
              }}
            >
              <div className="flex items-center gap-1.5">
                <span className="kbd-chip hidden sm:inline-flex">{meta.keyHint}</span>
                <span className="text-xs font-bold sm:text-sm" style={{ color: toneColor }}>
                  {meta.label}
                </span>
              </div>
              <span className="font-mono-code text-[10px] font-medium sm:text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                {preview.intervalLabel}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  const hasThumbDockAction =
    (mode === 'flashcard') ||
    (mode !== 'quiz' && revealed) ||
    (mode === 'quiz' && revealed);

  return (
    <div className="mx-auto max-w-3xl space-y-3.5 pb-44 sm:space-y-4 lg:pb-12 animate-reveal">
      {/* Compact Session Control Strip */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackDashboard}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium hover:opacity-85"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--ink-secondary)',
              }}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>返回</span>
            </button>
            <span className="truncate text-xs font-medium" style={{ color: 'var(--ink-muted)' }}>
              {SCOPE_NAMES[scope]} · <strong className="font-mono-code">{currentIndex + 1}/{sessionQueue.length}</strong>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleAccent}
              title="切换英音/美音"
              className="min-h-[36px] rounded-xl border px-2.5 py-1 font-mono-code text-[11px] font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--ink-secondary)',
              }}
            >
              {settings.voiceAccent === 'en-US' ? 'US' : 'UK'}
            </button>

            {mode === 'flashcard' && (
              <button
                type="button"
                onClick={onToggleDirection}
                title="切换卡片正反方向"
                className="min-h-[36px] rounded-xl border px-2.5 py-1 text-[11px] font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--ink-secondary)',
                }}
              >
                {settings.flashcardDirection === 'en-cn' ? '英→中' : '中→英'}
              </button>
            )}

            <button
              type="button"
              disabled={undoStack.length === 0 || isSubmitting}
              onClick={() => void handleUndoLast()}
              title="撤销上一次评分 (快捷键 Z)"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium disabled:opacity-40"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--ink-secondary)',
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">撤销</span>
            </button>
          </div>
        </div>

        {/* Full-width 4-mode segmented switcher */}
        <div
          className="grid grid-cols-4 rounded-2xl border p-1"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          {MODE_LABELS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                triggerHaptic('tap', settings.hapticFeedback);
                onChangeMode(m.id);
              }}
              className="min-h-[34px] rounded-xl px-2 py-1 text-xs font-semibold transition-colors"
              style={{
                backgroundColor: mode === m.id ? 'var(--brand)' : 'transparent',
                color:
                  mode === m.id
                    ? settings.theme === 'dark'
                      ? '#06281c'
                      : '#ffffff'
                    : 'var(--ink-secondary)',
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-subtle)' }}>
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${progressPct}%`, backgroundColor: 'var(--brand)' }}
        />
      </div>

      {/* Main Study Card (supports Android swipe gestures on revealed flashcards) */}
      <article
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="surface-card relative rounded-3xl p-5 sm:p-8 space-y-5"
        style={{
          transform: swipeDx !== 0 ? `translateX(${swipeDx}px) rotate(${swipeDx * 0.025}deg)` : undefined,
          transition: swipeDx === 0 ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
        }}
      >
        {/* Visual Swipe Stamp Overlay */}
        {Math.abs(swipeDx) > 28 && (
          <div
            className="pointer-events-none absolute top-4 z-10 rounded-xl border-2 px-3 py-1 text-xs font-extrabold tracking-wide shadow-sm"
            style={{
              left: swipeDx > 0 ? '1rem' : undefined,
              right: swipeDx < 0 ? '1rem' : undefined,
              borderColor: swipeDx > 0 ? 'var(--brand)' : 'var(--rose)',
              backgroundColor: swipeDx > 0 ? 'var(--brand-soft)' : 'var(--rose-soft)',
              color: swipeDx > 0 ? 'var(--brand)' : 'var(--rose)',
              opacity: Math.min(1, Math.abs(swipeDx) / SWIPE_THRESHOLD),
            }}
          >
            {swipeDx > 0 ? '松手标记：良好 ✓' : '← 松手标记：忘记'}
          </div>
        )}

        {/* Card Header Metadata */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold ${catMeta.badgeClass}`}>
              {catMeta.label}
            </span>
            <span
              className="rounded-lg px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: isNewCard ? 'var(--sky-soft)' : 'var(--bg-subtle)',
                color: isNewCard ? 'var(--sky)' : 'var(--ink-muted)',
              }}
            >
              {isNewCard ? '新词初学' : `已复习 ${progress?.reps ?? 0} 次`}
            </span>
            <span className="text-xs tracking-tight" style={{ color: 'var(--amber)' }} title="六级考频星级">
              {'★'.repeat(entry.frequency)}
              <span className="opacity-25">{'★'.repeat(3 - entry.frequency)}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleStarClick()}
            aria-label={isStarred ? '取消收藏' : '加入收藏'}
            title="收藏/取消收藏 (快捷键 S)"
            className="flex h-10 w-10 items-center justify-center rounded-xl border transition-colors active:scale-95"
            style={{
              backgroundColor: isStarred ? 'var(--amber-soft)' : 'var(--bg-subtle)',
              borderColor: isStarred ? 'var(--amber-border)' : 'var(--border-subtle)',
              color: isStarred ? 'var(--amber)' : 'var(--ink-muted)',
            }}
          >
            <Star className={`h-4 w-4 ${isStarred ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* MODE 1: FLASHCARD */}
        {mode === 'flashcard' && (
          <div className="space-y-5">
            <div
              onClick={!revealed ? handleRevealFlashcard : undefined}
              className={`py-4 text-center space-y-3 ${!revealed ? 'cursor-pointer select-none' : ''}`}
            >
              {settings.flashcardDirection === 'en-cn' || revealed ? (
                <>
                  <h2 className="font-editorial text-3xl font-bold tracking-tight break-words sm:text-4xl">
                    {entry.term}
                  </h2>
                  <div
                    className="flex flex-wrap items-center justify-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {entry.phonetic && (
                      <span className="font-mono-code text-xs sm:text-sm" style={{ color: 'var(--ink-muted)' }}>
                        {entry.phonetic}
                      </span>
                    )}
                    {speechOk && (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSpeakTerm(false)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3.5 py-1 text-xs font-medium active:scale-95"
                          style={{
                            backgroundColor: 'var(--brand-soft)',
                            borderColor: 'var(--brand-border)',
                            color: 'var(--brand)',
                          }}
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                          朗读
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSpeakTerm(true)}
                          className="min-h-[36px] rounded-full border px-3 py-1 text-[11px] font-medium active:scale-95"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--ink-secondary)',
                          }}
                        >
                          慢速
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <span
                    className="inline-block rounded-lg px-2.5 py-1 font-mono-code text-xs font-semibold"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
                  >
                    {entry.pos}
                  </span>
                  <h2 className="text-2xl font-bold sm:text-3xl">{entry.meaning}</h2>
                  <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                    轻触卡片任意处即可翻面查看英文与搭配
                  </p>
                </>
              )}

              {!revealed && (
                <div className="pt-2 space-y-2" onClick={(e) => e.stopPropagation()}>
                  {showHint ? (
                    <p
                      className="mx-auto max-w-xl rounded-xl px-4 py-2.5 text-xs leading-relaxed sm:text-sm"
                      style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
                    >
                      {settings.flashcardDirection === 'en-cn'
                        ? `例句提示：${entry.example}`
                        : `首尾字母提示：${buildMaskedHint(entry.term)}`}
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowHint(true)}
                      className="inline-flex min-h-[34px] items-center gap-1 text-xs font-medium hover:underline"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      需要一点提示？
                    </button>
                  )}
                  <p className="text-[11px] lg:hidden" style={{ color: 'var(--ink-muted)' }}>
                    轻触词卡或点击下方按钮查看释义
                  </p>
                </div>
              )}
            </div>

            {revealed ? (
              renderAnswerDetails()
            ) : (
              <button
                type="button"
                onClick={handleRevealFlashcard}
                className="btn-primary hidden w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold lg:flex"
              >
                <Eye className="h-4 w-4" />
                <span>显示释义与真题语境</span>
                <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px]">Space</span>
              </button>
            )}
          </div>
        )}

        {/* MODE 2: CLOZE CONTEXT */}
        {mode === 'cloze' && clozeParts && (
          <div className="space-y-4">
            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                根据六级语境补全空缺词/短语
              </div>
              <p className="font-editorial text-lg leading-relaxed sm:text-xl" style={{ color: 'var(--ink-primary)' }}>
                {clozeParts.found ? (
                  <>
                    {clozeParts.before}
                    <span
                      className="mx-1 inline-block min-w-[6.5rem] border-b-2 px-2 text-center font-sans text-base font-bold"
                      style={{
                        borderColor: revealed
                          ? inputMatches
                            ? 'var(--brand)'
                            : 'var(--rose)'
                          : 'var(--brand)',
                        color: revealed ? (inputMatches ? 'var(--brand)' : 'var(--rose)') : 'var(--brand)',
                      }}
                    >
                      {revealed ? clozeParts.target : showHint ? buildMaskedHint(clozeParts.target) : '________'}
                    </span>
                    {clozeParts.after}
                  </>
                ) : (
                  <>
                    {entry.example}
                    <span className="mt-2 block text-sm" style={{ color: 'var(--ink-muted)' }}>
                      目标词条：{revealed ? entry.term : showHint ? buildMaskedHint(entry.term) : '________'}
                    </span>
                  </>
                )}
              </p>
              <p
                className="rounded-xl px-3.5 py-2.5 text-xs leading-relaxed sm:text-sm"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
              >
                中文提示：{entry.exampleCn}
                <span className="ml-1.5 text-xs font-semibold" style={{ color: 'var(--brand)' }}>
                  （{entry.meaning}）
                </span>
              </p>
            </div>

            {!revealed ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCheckTypedAnswer();
                }}
                className="space-y-3"
              >
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    ref={inputRef}
                    type="text"
                    value={userInput}
                    onChange={(e) => setUserInput(e.target.value)}
                    placeholder="输入空缺处的英文单词或短语..."
                    enterKeyHint="done"
                    autoCapitalize="none"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    className="min-h-[48px] flex-1 rounded-2xl border px-4 py-3 text-base outline-none transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    className="btn-primary min-h-[48px] rounded-2xl px-6 py-3 text-sm font-semibold"
                  >
                    核对答案
                  </button>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => setShowHint((v) => !v)}
                    className="inline-flex min-h-[34px] items-center gap-1 hover:underline"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    {showHint ? '隐藏首尾提示' : '查看首尾字母提示'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCheckTypedAnswer}
                    className="min-h-[34px] hover:underline"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    直接看答案
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm"
                  style={{
                    backgroundColor: inputMatches ? 'var(--brand-soft)' : 'var(--rose-soft)',
                    borderColor: inputMatches ? 'var(--brand-border)' : 'rgba(190,18,60,0.28)',
                  }}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {inputMatches ? (
                      <>
                        <Check className="h-4 w-4" style={{ color: 'var(--brand)' }} />
                        <span style={{ color: 'var(--brand)' }}>拼写准确！</span>
                      </>
                    ) : (
                      <>
                        <X className="h-4 w-4" style={{ color: 'var(--rose)' }} />
                        <span style={{ color: 'var(--rose)' }}>
                          {submittedInput?.trim() ? `你填的是「${submittedInput}」` : '未作答'}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="font-mono-code text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                    标准：{expectedTypedAnswer}
                    {expectedTypedAnswer.toLowerCase() !== entry.term.toLowerCase() && (
                      <span className="ml-2 text-xs font-normal" style={{ color: 'var(--ink-muted)' }}>
                        (原形: {entry.term})
                      </span>
                    )}
                  </div>
                </div>
                {renderAnswerDetails()}
              </div>
            )}
          </div>
        )}

        {/* MODE 3: LISTEN & DICTATE */}
        {mode === 'dictation' && (
          <div className="space-y-4">
            <div className="flex flex-col items-center py-2 text-center space-y-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleSpeakTerm(false)}
                  className="btn-primary flex h-16 w-16 items-center justify-center rounded-full shadow-md"
                  aria-label="播放发音"
                >
                  <Volume2 className="h-7 w-7" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSpeakTerm(true)}
                  className="min-h-[42px] rounded-2xl border px-4 py-2 text-xs font-semibold active:scale-95"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  0.75x 慢速重播
                </button>
              </div>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                {speechOk
                  ? '点击圆钮听发音并拼写单词或短语'
                  : '当前浏览器不支持内置语音合成，请点击下方释义提示完成拼写。'}
              </p>

              {!revealed && (
                <button
                  type="button"
                  onClick={() => setShowHint((v) => !v)}
                  className="inline-flex min-h-[34px] items-center gap-1 text-xs font-medium hover:underline"
                  style={{ color: 'var(--brand)' }}
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  {showHint ? `提示：${entry.meaning}（${buildMaskedHint(entry.term)}）` : '显示中文释义与字母提示'}
                </button>
              )}
            </div>

            {!revealed ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCheckTypedAnswer();
                }}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={userInput}
                  onChange={(e) => setUserInput(e.target.value)}
                  placeholder="听音输入英文拼写..."
                  enterKeyHint="done"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  className="min-h-[48px] flex-1 rounded-2xl border px-4 py-3 font-mono-code text-base outline-none"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--ink-primary)',
                  }}
                />
                <button
                  type="submit"
                  className="btn-primary min-h-[48px] rounded-2xl px-6 py-3 text-sm font-semibold"
                >
                  检查拼写
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="surface-subtle rounded-2xl p-4 space-y-2.5 text-center">
                  <div className="font-editorial text-2xl font-bold" style={{ color: 'var(--ink-primary)' }}>
                    {entry.term}
                  </div>
                  {entry.phonetic && (
                    <div className="font-mono-code text-xs" style={{ color: 'var(--ink-muted)' }}>
                      {entry.phonetic}
                    </div>
                  )}
                  <div className="pt-1">
                    {inputMatches ? (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                        style={{ backgroundColor: 'var(--brand-soft)', color: 'var(--brand)' }}
                      >
                        <Check className="h-3.5 w-3.5" />
                        完全拼写正确！
                      </span>
                    ) : (
                      <div className="space-y-1">
                        <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                          逐字比对（绿=正确，红=误拼，黄=漏拼）：
                        </div>
                        <div className="flex flex-wrap justify-center gap-0.5 font-mono-code text-base font-bold">
                          {diffSpelling(submittedInput ?? '', entry.term).map((seg, i) => (
                            <span
                              key={i}
                              className="rounded px-1 py-0.5"
                              style={{
                                backgroundColor:
                                  seg.status === 'correct'
                                    ? 'var(--brand-soft)'
                                    : seg.status === 'wrong'
                                      ? 'var(--rose-soft)'
                                      : 'var(--amber-soft)',
                                color:
                                  seg.status === 'correct'
                                    ? 'var(--brand)'
                                    : seg.status === 'wrong'
                                      ? 'var(--rose)'
                                      : 'var(--amber)',
                              }}
                            >
                              {seg.char === ' ' ? '␣' : seg.char}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                {renderAnswerDetails()}
              </div>
            )}
          </div>
        )}

        {/* MODE 4: QUICK QUIZ */}
        {mode === 'quiz' && (
          <div className="space-y-4">
            <div className="py-2 text-center space-y-2">
              <h2 className="font-editorial text-3xl font-bold break-words sm:text-4xl">{entry.term}</h2>
              <div className="flex items-center justify-center gap-2">
                {entry.phonetic && (
                  <span className="font-mono-code text-xs sm:text-sm" style={{ color: 'var(--ink-muted)' }}>
                    {entry.phonetic}
                  </span>
                )}
                {speechOk && (
                  <button
                    type="button"
                    onClick={() => handleSpeakTerm(false)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-full px-3 py-1 text-xs font-medium"
                    style={{ backgroundColor: 'var(--brand-soft)', color: 'var(--brand)' }}
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    发音
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {quizOptions.map((opt, idx) => {
                const isSelected = selectedQuizId === opt.id;
                const isRight = opt.id === entry.id;
                let borderColor = 'var(--border-subtle)';
                let bg = 'var(--bg-elevated)';

                if (revealed) {
                  if (isRight) {
                    borderColor = 'var(--brand)';
                    bg = 'var(--brand-soft)';
                  } else if (isSelected) {
                    borderColor = 'var(--rose)';
                    bg = 'var(--rose-soft)';
                  }
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={revealed}
                    onClick={() => handleQuizSelect(opt)}
                    className="flex min-h-[58px] items-start gap-3 rounded-2xl border p-3.5 text-left transition-all active:scale-[0.99] disabled:cursor-default sm:p-4"
                    style={{ backgroundColor: bg, borderColor }}
                  >
                    <span className="kbd-chip mt-0.5 shrink-0">{idx + 1}</span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      {opt.pos && !opt.meaning.startsWith(opt.pos.split(' ')[0]) && (
                        <span className="font-mono-code text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                          {opt.pos}
                        </span>
                      )}
                      <div className="text-sm font-medium leading-snug" style={{ color: 'var(--ink-primary)' }}>
                        {opt.meaning}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {revealed && (
              <div className="space-y-4">
                {renderAnswerDetails()}
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleQuizNext()}
                  className="btn-primary hidden w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold lg:flex"
                >
                  <span>下一题（已自动同步 FSRS 记忆调度）</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </article>

      {/* Desktop Inline FSRS 4-Grade Bar */}
      {mode !== 'quiz' && revealed && previews && (
        <div className="hidden space-y-2 lg:block animate-reveal">
          {renderFsrsButtons()}
          <p className="text-center text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            快捷键：Space 翻面 · 1-4 评分 · R 朗读 · S 收藏 · Z 撤销
          </p>
        </div>
      )}

      {/* Android / Mobile Fixed Thumb-Zone Action Dock (portaled to body so always viewport-fixed above bottom nav) */}
      {hasThumbDockAction &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="mobile-thumb-dock"
            className="fixed right-0 left-0 z-40 border-t px-3.5 py-2.5 backdrop-blur-md lg:hidden"
            style={{
              bottom: 'calc(62px + env(safe-area-inset-bottom))',
              backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 95%, transparent)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="mx-auto max-w-3xl">
              {mode === 'flashcard' && !revealed && (
                <button
                  type="button"
                  onClick={handleRevealFlashcard}
                  className="btn-primary flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold shadow-sm"
                >
                  <Eye className="h-4 w-4" />
                  <span>显示释义与真题语境</span>
                </button>
              )}

              {mode !== 'quiz' && revealed && renderFsrsButtons()}

              {mode === 'quiz' && revealed && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleQuizNext()}
                  className="btn-primary flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold shadow-sm"
                >
                  <span>下一题</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
