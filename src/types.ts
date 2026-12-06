export type EntryCategory = 'word' | 'polysemy' | 'phrase' | 'writing';

export type StudyMode = 'flashcard' | 'cloze' | 'dictation' | 'quiz';

export type RatingValue = 1 | 2 | 3 | 4; // 1: Again, 2: Hard, 3: Good, 4: Easy

export type CardStateValue = 0 | 1 | 2 | 3; // 0: New, 1: Learning, 2: Review, 3: Relearning

export interface VocabEntry {
  id: string;
  term: string;
  category: EntryCategory;
  phonetic: string;
  pos: string;
  meaning: string;
  commonMeaning?: string;
  example: string;
  exampleCn: string;
  clozeTarget: string;
  tips?: string;
  tags: string[];
  frequency: 1 | 2 | 3;
  isCustom?: boolean;
  createdAt: number;
}

export interface ReviewProgress {
  entryId: string;
  due: number;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: CardStateValue;
  last_review?: number;
  starred: boolean;
  wrongCount: number;
  correctCount: number;
}

export interface StudyLog {
  id?: number;
  dateKey: string; // YYYY-MM-DD (local)
  entryId: string;
  mode: StudyMode;
  rating: RatingValue;
  isNew: boolean;
  timestamp: number;
}

export interface AppSettings {
  dailyNewLimit: number;
  dailyReviewLimit: number;
  examDate: string; // YYYY-MM-DD
  voiceAccent: 'en-US' | 'en-GB';
  speechRate: number;
  autoPlayAudio: boolean;
  hapticFeedback: boolean;
  flashcardDirection: 'en-cn' | 'cn-en';
  theme: 'light' | 'dark';
  requestRetention: number;
}

export interface EnrichedEntry {
  entry: VocabEntry;
  progress?: ReviewProgress;
}

export type StudyScope =
  | 'all'
  | 'word'
  | 'polysemy'
  | 'phrase'
  | 'writing'
  | 'hard'
  | 'starred'
  | 'custom';

export interface BackupPayload {
  app: 'cet6-vocab-studio';
  version: 1;
  exportedAt: string;
  settings: AppSettings;
  customEntries: VocabEntry[];
  progress: ReviewProgress[];
  logs: StudyLog[];
}

export const CATEGORY_META: Record<
  EntryCategory,
  { label: string; shortLabel: string; description: string; badgeClass: string }
> = {
  word: {
    label: '核心高频词',
    shortLabel: '核心词',
    description: '六级阅读与听力高频学术与社会核心词汇',
    badgeClass: 'badge-word',
  },
  polysemy: {
    label: '熟词僻义',
    shortLabel: '熟词僻义',
    description: '真题高频陷阱：貌似熟悉却常考的二三义项',
    badgeClass: 'badge-polysemy',
  },
  phrase: {
    label: '高频短语搭配',
    shortLabel: '短语搭配',
    description: '动词短语、固定介词搭配与完形/翻译考点',
    badgeClass: 'badge-phrase',
  },
  writing: {
    label: '写作翻译词块',
    shortLabel: '写作词块',
    description: '六级作文与段落翻译提分地道表达模板',
    badgeClass: 'badge-writing',
  },
};
