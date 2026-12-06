import Dexie, { type Table } from 'dexie';
import type { AppSettings, BackupPayload, ReviewProgress, StudyLog, VocabEntry } from '../types';
import { getNextDefaultCet6Date } from './date';

export const DEFAULT_SETTINGS: AppSettings = {
  dailyNewLimit: 20,
  dailyReviewLimit: 60,
  examDate: getNextDefaultCet6Date(),
  voiceAccent: 'en-US',
  speechRate: 0.95,
  autoPlayAudio: true,
  hapticFeedback: true,
  flashcardDirection: 'en-cn',
  theme: 'light',
  requestRetention: 0.9,
};

interface SettingRow {
  key: string;
  value: AppSettings;
}

class Cet6Database extends Dexie {
  customEntries!: Table<VocabEntry, string>;
  progress!: Table<ReviewProgress, string>;
  logs!: Table<StudyLog, number>;
  settings!: Table<SettingRow, string>;

  constructor() {
    super('cet6_vocab_studio_db');
    this.version(1).stores({
      customEntries: 'id, category, term, createdAt',
      progress: 'entryId, due, state, starred, lapses',
      logs: '++id, dateKey, entryId, timestamp',
      settings: 'key',
    });
  }
}

export const db = new Cet6Database();

export async function loadAllState(): Promise<{
  customEntries: VocabEntry[];
  progressList: ReviewProgress[];
  logs: StudyLog[];
  settings: AppSettings;
}> {
  const [customEntries, progressList, logs, settingRow] = await Promise.all([
    db.customEntries.toArray(),
    db.progress.toArray(),
    db.logs.toArray(),
    db.settings.get('app'),
  ]);

  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(settingRow?.value ?? {}),
  };

  return { customEntries, progressList, logs, settings };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await db.settings.put({ key: 'app', value: settings });
}

export async function saveProgress(progress: ReviewProgress): Promise<void> {
  await db.progress.put(progress);
}

export async function deleteProgress(entryId: string): Promise<void> {
  await db.progress.delete(entryId);
}

export async function addStudyLog(log: Omit<StudyLog, 'id'>): Promise<number> {
  return db.logs.add(log);
}

export async function deleteStudyLog(id: number): Promise<void> {
  await db.logs.delete(id);
}

export async function upsertCustomEntries(entries: VocabEntry[]): Promise<void> {
  await db.customEntries.bulkPut(entries);
}

export async function deleteCustomEntry(entryId: string): Promise<void> {
  await db.transaction('rw', [db.customEntries, db.progress], async () => {
    await db.customEntries.delete(entryId);
    await db.progress.delete(entryId);
  });
}

export async function exportFullBackup(): Promise<BackupPayload> {
  const { customEntries, progressList, logs, settings } = await loadAllState();
  return {
    app: 'cet6-vocab-studio',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    customEntries,
    progress: progressList,
    logs,
  };
}

export async function restoreFullBackup(payload: BackupPayload): Promise<void> {
  await db.transaction('rw', [db.customEntries, db.progress, db.logs, db.settings], async () => {
    await db.customEntries.clear();
    await db.progress.clear();
    await db.logs.clear();

    if (payload.customEntries.length > 0) {
      await db.customEntries.bulkPut(payload.customEntries);
    }
    if (payload.progress.length > 0) {
      await db.progress.bulkPut(payload.progress);
    }
    if (payload.logs.length > 0) {
      const sanitizedLogs = payload.logs.map(({ id: _id, ...rest }) => rest);
      await db.logs.bulkAdd(sanitizedLogs);
    }
    await db.settings.put({
      key: 'app',
      value: { ...DEFAULT_SETTINGS, ...payload.settings },
    });
  });
}

export async function resetLearningProgressOnly(): Promise<void> {
  await db.transaction('rw', [db.progress, db.logs], async () => {
    await db.progress.clear();
    await db.logs.clear();
  });
}
