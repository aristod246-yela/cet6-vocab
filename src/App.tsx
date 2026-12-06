import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DashboardView } from './components/DashboardView';
import { Navbar, type AppTab } from './components/Navbar';
import { StatsSettingsView } from './components/StatsSettingsView';
import { StudySessionView, type UndoRecord } from './components/StudySessionView';
import { WordbookView } from './components/WordbookView';
import { BUILTIN_CET6_ENTRIES } from './data';
import { getLocalDateKey } from './lib/date';
import {
  addStudyLog,
  DEFAULT_SETTINGS,
  deleteCustomEntry,
  deleteProgress,
  deleteStudyLog,
  exportFullBackup,
  loadAllState,
  resetLearningProgressOnly,
  restoreFullBackup,
  saveProgress,
  saveSettings,
  upsertCustomEntries,
} from './lib/db';
import { createInitialProgress, scheduleReview } from './lib/fsrs';
import { triggerHaptic } from './lib/haptics';
import { buildStudyQueue, computeTodayStats } from './lib/queue';
import { useAndroidPwa } from './lib/useAndroidPwa';
import type {
  AppSettings,
  BackupPayload,
  EnrichedEntry,
  RatingValue,
  ReviewProgress,
  StudyLog,
  StudyMode,
  StudyScope,
  VocabEntry,
} from './types';

const VALID_SCOPES = new Set<StudyScope>([
  'all',
  'word',
  'polysemy',
  'phrase',
  'writing',
  'hard',
  'starred',
  'custom',
]);

export function App() {
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [selectedScope, setSelectedScope] = useState<StudyScope>('all');
  const [selectedMode, setSelectedMode] = useState<StudyMode>('flashcard');
  const [wordbookScope, setWordbookScope] = useState<StudyScope>('all');

  const [customEntries, setCustomEntries] = useState<VocabEntry[]>([]);
  const [progressMap, setProgressMap] = useState<Map<string, ReviewProgress>>(new Map());
  const [logs, setLogs] = useState<StudyLog[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeQueue, setActiveQueue] = useState<EnrichedEntry[]>([]);

  const shortcutHandledRef = useRef(false);
  const pwa = useAndroidPwa();

  const reloadFromDb = useCallback(async () => {
    const data = await loadAllState();
    setCustomEntries(data.customEntries);
    const map = new Map<string, ReviewProgress>();
    for (const p of data.progressList) {
      map.set(p.entryId, p);
    }
    setProgressMap(map);
    setLogs(data.logs);
    setSettings(data.settings);
    setHydrated(true);
  }, []);

  useEffect(() => {
    void reloadFromDb();
  }, [reloadFromDb]);

  // Apply light / dark theme attribute on root element & sync Android status bar color
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#101214' : '#14532d');
    }
  }, [settings.theme]);

  const allEntries = useMemo<VocabEntry[]>(
    () => [...customEntries, ...BUILTIN_CET6_ENTRIES],
    [customEntries]
  );

  const enrichedEntries = useMemo<EnrichedEntry[]>(
    () => allEntries.map((entry) => ({ entry, progress: progressMap.get(entry.id) })),
    [allEntries, progressMap]
  );

  const stats = useMemo(
    () => computeTodayStats(allEntries, progressMap, logs),
    [allEntries, progressMap, logs]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      await saveSettings(next);
    },
    [settings]
  );

  const startStudySession = useCallback(
    (options?: { scope?: StudyScope; mode?: StudyMode; allowPracticeAhead?: boolean }) => {
      const scope = options?.scope ?? selectedScope;
      const mode = options?.mode ?? selectedMode;
      setSelectedScope(scope);
      setSelectedMode(mode);

      const queue = buildStudyQueue(allEntries, progressMap, logs, settings, {
        scope,
        allowPracticeAhead: options?.allowPracticeAhead ?? false,
        maxSessionCards: mode === 'quiz' ? 15 : 30,
      });
      setActiveQueue(queue);
      setActiveTab('study');
    },
    [allEntries, logs, progressMap, selectedMode, selectedScope, settings]
  );

  // Support Android PWA launcher app shortcuts (e.g. ./?action=study&scope=phrase)
  useEffect(() => {
    if (!hydrated || shortcutHandledRef.current) return;
    shortcutHandledRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const rawScope = params.get('scope') as StudyScope | null;
    if (action === 'study') {
      const scope: StudyScope = rawScope && VALID_SCOPES.has(rawScope) ? rawScope : 'all';
      startStudySession({ scope, allowPracticeAhead: true });
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [hydrated, startStudySession]);

  const handleSelectTab = useCallback(
    (tab: AppTab) => {
      triggerHaptic('tap', settings.hapticFeedback);
      if (tab === 'study' && activeQueue.length === 0) {
        const queue = buildStudyQueue(allEntries, progressMap, logs, settings, {
          scope: selectedScope,
          allowPracticeAhead: false,
          maxSessionCards: selectedMode === 'quiz' ? 15 : 30,
        });
        setActiveQueue(queue);
      }
      setActiveTab(tab);
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [activeQueue.length, allEntries, logs, progressMap, selectedMode, selectedScope, settings]
  );

  const handleRate = useCallback(
    async (entry: VocabEntry, rating: RatingValue, mode: StudyMode) => {
      const now = new Date();
      const previousProgress = progressMap.get(entry.id);
      const isNew = !previousProgress || previousProgress.reps === 0;
      const updatedProgress = scheduleReview(
        previousProgress,
        entry.id,
        rating,
        settings.requestRetention,
        now
      );

      await saveProgress(updatedProgress);
      const logPayload: Omit<StudyLog, 'id'> = {
        dateKey: getLocalDateKey(now),
        entryId: entry.id,
        mode,
        rating,
        isNew,
        timestamp: now.getTime(),
      };
      const logId = await addStudyLog(logPayload);

      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(entry.id, updatedProgress);
        return next;
      });
      setLogs((prev) => [...prev, { ...logPayload, id: logId }]);

      return { previousProgress, updatedProgress, logId };
    },
    [progressMap, settings.requestRetention]
  );

  const handleUndo = useCallback(async (record: UndoRecord) => {
    if (record.previousProgress) {
      await saveProgress(record.previousProgress);
      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(record.entryId, record.previousProgress!);
        return next;
      });
    } else {
      await deleteProgress(record.entryId);
      setProgressMap((prev) => {
        const next = new Map(prev);
        next.delete(record.entryId);
        return next;
      });
    }
    await deleteStudyLog(record.logId);
    setLogs((prev) => prev.filter((l) => l.id !== record.logId));
  }, []);

  const handleToggleStar = useCallback(
    async (entryId: string) => {
      triggerHaptic('star', settings.hapticFeedback);
      const existing = progressMap.get(entryId) ?? createInitialProgress(entryId);
      const updated: ReviewProgress = { ...existing, starred: !existing.starred };
      await saveProgress(updated);
      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(entryId, updated);
        return next;
      });
    },
    [progressMap, settings.hapticFeedback]
  );

  const handleAddEntries = useCallback(async (entries: VocabEntry[]) => {
    await upsertCustomEntries(entries);
    setCustomEntries((prev) => {
      const map = new Map(prev.map((e) => [e.id, e]));
      for (const e of entries) map.set(e.id, e);
      return Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
    });
  }, []);

  const handleDeleteCustomEntry = useCallback(async (entryId: string) => {
    await deleteCustomEntry(entryId);
    setCustomEntries((prev) => prev.filter((e) => e.id !== entryId));
    setProgressMap((prev) => {
      const next = new Map(prev);
      next.delete(entryId);
      return next;
    });
  }, []);

  const handleResetEntryProgress = useCallback(async (entryId: string) => {
    await deleteProgress(entryId);
    setProgressMap((prev) => {
      const next = new Map(prev);
      next.delete(entryId);
      return next;
    });
  }, []);

  const handleRestoreBackup = useCallback(
    async (payload: BackupPayload) => {
      await restoreFullBackup(payload);
      await reloadFromDb();
      setActiveQueue([]);
    },
    [reloadFromDb]
  );

  const handleResetAllProgress = useCallback(async () => {
    await resetLearningProgressOnly();
    setProgressMap(new Map());
    setLogs([]);
    setActiveQueue([]);
  }, []);

  if (!hydrated) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center">
        <div className="space-y-2 text-center">
          <div className="font-editorial text-xl font-bold" style={{ color: 'var(--brand)' }}>
            CET-6 词境
          </div>
          <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            正在载入本地词库与 FSRS 记忆曲线...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh]">
      <Navbar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        dueCount={stats.dueCount}
        examDate={settings.examDate}
        theme={settings.theme}
        pwa={pwa}
        onToggleTheme={() => void updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
      />

      <main className="mx-auto max-w-5xl px-3.5 pt-4 sm:px-6 sm:pt-6">
        {activeTab === 'dashboard' && (
          <DashboardView
            stats={stats}
            settings={settings}
            pwa={pwa}
            selectedScope={selectedScope}
            selectedMode={selectedMode}
            onChangeScope={setSelectedScope}
            onChangeMode={setSelectedMode}
            onStartStudy={startStudySession}
            onOpenWordbook={(scope) => {
              setWordbookScope(scope ?? 'all');
              setActiveTab('wordbook');
            }}
          />
        )}

        {activeTab === 'study' && (
          <StudySessionView
            queue={activeQueue}
            allEntries={allEntries}
            mode={selectedMode}
            scope={selectedScope}
            settings={settings}
            onChangeMode={setSelectedMode}
            onRate={handleRate}
            onUndo={handleUndo}
            onToggleStar={handleToggleStar}
            onToggleDirection={() =>
              void updateSettings({
                flashcardDirection: settings.flashcardDirection === 'en-cn' ? 'cn-en' : 'en-cn',
              })
            }
            onToggleAccent={() =>
              void updateSettings({
                voiceAccent: settings.voiceAccent === 'en-US' ? 'en-GB' : 'en-US',
              })
            }
            onRestartPracticeAhead={() =>
              startStudySession({ scope: selectedScope, mode: selectedMode, allowPracticeAhead: true })
            }
            onBackDashboard={() => setActiveTab('dashboard')}
          />
        )}

        {activeTab === 'wordbook' && (
          <WordbookView
            key={wordbookScope}
            items={enrichedEntries}
            initialScope={wordbookScope}
            settings={settings}
            onToggleStar={handleToggleStar}
            onAddEntries={handleAddEntries}
            onDeleteCustomEntry={handleDeleteCustomEntry}
            onResetEntryProgress={handleResetEntryProgress}
          />
        )}

        {activeTab === 'stats' && (
          <StatsSettingsView
            stats={stats}
            logs={logs}
            progressList={Array.from(progressMap.values())}
            settings={settings}
            pwa={pwa}
            onUpdateSettings={updateSettings}
            onExportBackup={exportFullBackup}
            onRestoreBackup={handleRestoreBackup}
            onResetProgress={handleResetAllProgress}
          />
        )}
      </main>
    </div>
  );
}

export default App;
