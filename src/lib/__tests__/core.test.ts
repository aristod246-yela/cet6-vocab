import { describe, expect, it } from 'vitest';
import { BUILTIN_CET6_ENTRIES } from '../../data';
import { DEFAULT_SETTINGS } from '../db';
import { getMasteryBucket, getSchedulingPreviews, isHardEntry, scheduleReview } from '../fsrs';
import { generateCsvTemplate, parseImportedEntries, validateBackupPayload } from '../importExport';
import { buildStudyQueue, computeTodayStats } from '../queue';
import { diffSpelling, isAnswerMatch, splitClozeSentence } from '../textDiff';
import { detectEnvironment } from '../useAndroidPwa';

describe('Curated CET-6 dataset integrity', () => {
  it('contains 2000+ unique CET-6 entries with valid cloze targets inside examples', () => {
    const ids = new Set<string>();
    expect(BUILTIN_CET6_ENTRIES.length).toBeGreaterThanOrEqual(2000);

    const words = BUILTIN_CET6_ENTRIES.filter((e) => e.category === 'word');
    const phrases = BUILTIN_CET6_ENTRIES.filter((e) => e.category === 'phrase');
    expect(words.length).toBeGreaterThanOrEqual(1600);
    expect(phrases.length).toBeGreaterThanOrEqual(300);

    for (const entry of BUILTIN_CET6_ENTRIES) {
      expect(ids.has(entry.id), `duplicate id ${entry.id}`).toBe(false);
      ids.add(entry.id);
      expect(entry.term.trim().length).toBeGreaterThan(0);
      expect(entry.meaning.trim().length).toBeGreaterThan(0);
      expect(entry.exampleCn.trim().length).toBeGreaterThan(0);
      const split = splitClozeSentence(entry.example, entry.clozeTarget);
      expect(split.found, `clozeTarget "${entry.clozeTarget}" not found in "${entry.example}"`).toBe(true);
    }
  });
});

describe('FSRS scheduling & mastery helpers', () => {
  it('computes monotonically longer intervals for Good/Easy vs Again', () => {
    const now = new Date('2026-12-04T10:00:00Z');
    const previews = getSchedulingPreviews(undefined, 'w-alleviate', 0.9, now);
    expect(previews[1].nextDue).toBeLessThanOrEqual(previews[3].nextDue);
    expect(previews[3].nextDue).toBeLessThanOrEqual(previews[4].nextDue);
  });

  it('tracks reps, lapses, and hard-word detection cleanly', () => {
    const t0 = new Date('2026-12-04T10:00:00Z');
    const p1 = scheduleReview(undefined, 'w-alleviate', 3, 0.9, t0);
    expect(p1.reps).toBe(1);
    expect(getMasteryBucket(p1)).toBe('learning');

    const p2 = scheduleReview(p1, 'w-alleviate', 1, 0.9, new Date(p1.due));
    const p3 = scheduleReview(p2, 'w-alleviate', 1, 0.9, new Date(p2.due));
    expect(p3.wrongCount).toBe(2);
    expect(isHardEntry(p3)).toBe(true);
  });
});

describe('Study queue & stats', () => {
  it('prioritizes due cards and respects dailyNewLimit', () => {
    const now = new Date('2026-12-04T10:00:00Z');
    const progressMap = new Map();
    const dueCard = {
      ...scheduleReview(undefined, BUILTIN_CET6_ENTRIES[0].id, 3, 0.9, new Date('2026-12-01T10:00:00Z')),
      due: now.getTime() - 60_000,
    };
    progressMap.set(dueCard.entryId, dueCard);

    const settings = { ...DEFAULT_SETTINGS, dailyNewLimit: 5, dailyReviewLimit: 20 };
    const queue = buildStudyQueue(BUILTIN_CET6_ENTRIES, progressMap, [], settings, {
      scope: 'all',
      now,
    });

    expect(queue[0].entry.id).toBe(dueCard.entryId);
    expect(queue.length).toBe(6); // 1 due + 5 new

    const stats = computeTodayStats(BUILTIN_CET6_ENTRIES, progressMap, [], now);
    expect(stats.dueCount).toBe(1);
    expect(stats.totalEntries).toBe(BUILTIN_CET6_ENTRIES.length);
  });
});

describe('Text diff & import/export parsing', () => {
  it('matches forgiving spelling and computes diff segments', () => {
    expect(isAnswerMatch('  Alleviate ', 'alleviate')).toBe(true);
    expect(isAnswerMatch('attribute to', 'attribute ... to')).toBe(true);
    const diff = diffSpelling('aleviate', 'alleviate');
    expect(diff.some((d) => d.status === 'wrong' || d.status === 'missing')).toBe(true);
  });

  it('parses CSV template, pipe format, and JSON arrays', () => {
    const csvRes = parseImportedEntries(generateCsvTemplate());
    expect(csvRes.entries.length).toBe(2);
    expect(csvRes.errors.length).toBe(0);

    const pipeRes = parseImportedEntries('bolster | 增强，支持 | Reforms bolster growth. | 改革促进增长。 | word');
    expect(pipeRes.entries.length).toBe(1);
    expect(pipeRes.entries[0].term).toBe('bolster');

    const jsonRes = parseImportedEntries(
      JSON.stringify([{ term: 'in essence', meaning: '本质上', category: 'phrase' }])
    );
    expect(jsonRes.entries.length).toBe(1);
    expect(jsonRes.entries[0].category).toBe('phrase');
  });

  it('validates backup payload schema', () => {
    expect(
      validateBackupPayload({
        app: 'cet6-vocab-studio',
        version: 1,
        exportedAt: new Date().toISOString(),
        settings: DEFAULT_SETTINGS,
        customEntries: [],
        progress: [],
        logs: [],
      })
    ).toBe(true);
    expect(validateBackupPayload({ app: 'other' })).toBe(false);
  });
});

describe('Android environment & in-app browser detection', () => {
  it('detects standard Android Chrome and Android WeChat in-app browser', () => {
    const chromeAndroid = detectEnvironment(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
    );
    expect(chromeAndroid.isAndroid).toBe(true);
    expect(chromeAndroid.isInAppBrowser).toBe(false);

    const wechatAndroid = detectEnvironment(
      'Mozilla/5.0 (Linux; Android 14; Xiaomi 14) AppleWebKit/537.36 Mobile Safari/537.36 MicroMessenger/8.0.50'
    );
    expect(wechatAndroid.isAndroid).toBe(true);
    expect(wechatAndroid.isInAppBrowser).toBe(true);
  });
});

