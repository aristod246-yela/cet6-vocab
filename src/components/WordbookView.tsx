import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileUp,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { formatRelativeDue } from '../lib/date';
import { getMasteryBucket, isHardEntry } from '../lib/fsrs';
import { downloadTextFile, generateCsvTemplate, parseImportedEntries } from '../lib/importExport';
import { isSpeechSupported, speakText } from '../lib/speech';
import {
  CATEGORY_META,
  type AppSettings,
  type EnrichedEntry,
  type EntryCategory,
  type StudyScope,
  type VocabEntry,
} from '../types';

interface WordbookViewProps {
  items: EnrichedEntry[];
  initialScope: StudyScope;
  settings: AppSettings;
  onToggleStar: (entryId: string) => Promise<void>;
  onAddEntries: (entries: VocabEntry[]) => Promise<void>;
  onDeleteCustomEntry: (entryId: string) => Promise<void>;
  onResetEntryProgress: (entryId: string) => Promise<void>;
}

type StatusFilter = 'all' | 'new' | 'learning' | 'mastered';

const PAGE_SIZE = 40;

export function WordbookView({
  items,
  initialScope,
  settings,
  onToggleStar,
  onAddEntries,
  onDeleteCustomEntry,
  onResetEntryProgress,
}: WordbookViewProps) {
  const [scopeFilter, setScopeFilter] = useState<StudyScope>(initialScope);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Add Entry Form state
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState<EntryCategory>('word');
  const [pos, setPos] = useState('v.');
  const [phonetic, setPhonetic] = useState('');
  const [meaning, setMeaning] = useState('');
  const [commonMeaning, setCommonMeaning] = useState('');
  const [example, setExample] = useState('');
  const [exampleCn, setExampleCn] = useState('');
  const [tips, setTips] = useState('');

  // Batch Import state
  const [importText, setImportText] = useState('');
  const [importFeedback, setImportFeedback] = useState<{ count: number; errors: string[] } | null>(null);

  const speechOk = isSpeechSupported();

  const flashToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(({ entry, progress }) => {
      if (scopeFilter === 'hard' && !isHardEntry(progress)) return false;
      if (scopeFilter === 'starred' && !progress?.starred) return false;
      if (scopeFilter === 'custom' && !entry.isCustom) return false;
      if (['word', 'polysemy', 'phrase', 'writing'].includes(scopeFilter) && entry.category !== scopeFilter) {
        return false;
      }

      if (statusFilter !== 'all' && getMasteryBucket(progress) !== statusFilter) return false;

      if (q) {
        const haystack = `${entry.term} ${entry.meaning} ${entry.commonMeaning ?? ''} ${entry.example} ${entry.tips ?? ''} ${entry.tags.join(' ')}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [items, scopeFilter, statusFilter, query]);

  // Reset pagination when filters/search change so browsing 2,000+ entries stays 60fps on mobile
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [scopeFilter, statusFilter, query]);

  const visibleItems = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);
  const remainingCount = Math.max(0, filtered.length - visibleItems.length);

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!term.trim() || !meaning.trim()) return;

    const cleanTerm = term.trim();
    const newEntry: VocabEntry = {
      id: `custom-${cleanTerm.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}-${Date.now().toString(36)}`,
      term: cleanTerm,
      category,
      phonetic: phonetic.trim(),
      pos: pos.trim() || (cleanTerm.includes(' ') ? 'phr.' : 'n./v.'),
      meaning: meaning.trim(),
      commonMeaning: category === 'polysemy' && commonMeaning.trim() ? commonMeaning.trim() : undefined,
      example: example.trim() || `Mastering "${cleanTerm}" is helpful for CET-6 reading and writing.`,
      exampleCn: exampleCn.trim() || `掌握“${cleanTerm}”对六级阅读和写作很有帮助。`,
      clozeTarget: cleanTerm,
      tips: tips.trim() || undefined,
      tags: ['自定义'],
      frequency: 2,
      isCustom: true,
      createdAt: Date.now(),
    };

    await onAddEntries([newEntry]);
    setTerm('');
    setPhonetic('');
    setMeaning('');
    setCommonMeaning('');
    setExample('');
    setExampleCn('');
    setTips('');
    setShowAddModal(false);
    flashToast(`已添加词条「${cleanTerm}」到词库`);
  };

  const handleBatchImport = async () => {
    const { entries, errors } = parseImportedEntries(importText);
    if (entries.length === 0) {
      setImportFeedback({ count: 0, errors: errors.length ? errors : ['未识别到可导入的词条'] });
      return;
    }
    await onAddEntries(entries);
    setImportFeedback({ count: entries.length, errors });
    setImportText('');
    flashToast(`成功导入 ${entries.length} 条新词条`);
    if (errors.length === 0) {
      setShowImportModal(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(String(reader.result ?? ''));
      setImportFeedback(null);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  return (
    <div className="space-y-4 pb-24 sm:space-y-5 lg:pb-12 animate-reveal">
      {toast && (
        <div
          className="fixed top-18 right-4 left-4 z-50 mx-auto max-w-sm rounded-2xl border px-4 py-2.5 text-center text-xs font-semibold shadow-lg sm:left-auto sm:text-left"
          style={{
            backgroundColor: 'var(--brand)',
            borderColor: 'var(--brand-border)',
            color: settings.theme === 'dark' ? '#06281c' : '#ffffff',
          }}
        >
          {toast}
        </div>
      )}

      {/* Header & Primary Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-editorial text-2xl font-bold">词库与生词管理</h1>
          <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            共收录 {items.length} 条（当前筛选命中 {filtered.length} 条），支持新增生词与 CSV/JSON 导入
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="btn-primary inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            新增词条
          </button>
          <button
            type="button"
            onClick={() => {
              setImportFeedback(null);
              setShowImportModal(true);
            }}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold hover:opacity-85"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--ink-primary)',
            }}
          >
            <FileUp className="h-4 w-4" />
            批量导入
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <section className="surface-card rounded-2xl p-3.5 space-y-3 sm:p-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--ink-muted)' }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索单词、短语、中文释义、例句或考点..."
            enterKeyHint="search"
            className="min-h-[44px] w-full rounded-xl border py-2.5 pr-9 pl-10 text-base outline-none sm:text-sm"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--ink-primary)',
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="清空搜索"
              className="absolute top-1/2 right-3 -translate-y-1/2 p-1"
              style={{ color: 'var(--ink-muted)' }}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          {/* Horizontally scrollable on narrow Android screens */}
          <div className="no-scrollbar -mx-1 flex flex-nowrap gap-1.5 overflow-x-auto px-1 sm:flex-wrap sm:overflow-visible">
            {(
              [
                ['all', '全部'],
                ['word', '核心词'],
                ['polysemy', '熟词僻义'],
                ['phrase', '短语搭配'],
                ['writing', '写作词块'],
                ['hard', '易错词'],
                ['starred', '已收藏'],
                ['custom', '自定义'],
              ] as [StudyScope, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setScopeFilter(id)}
                className="min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-medium transition-colors"
                style={{
                  backgroundColor: scopeFilter === id ? 'var(--ink-primary)' : 'var(--bg-subtle)',
                  color: scopeFilter === id ? 'var(--bg-surface)' : 'var(--ink-secondary)',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            className="grid grid-cols-4 gap-1 rounded-xl p-1 sm:flex"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            {(
              [
                ['all', '全部'],
                ['new', '未学'],
                ['learning', '学习中'],
                ['mastered', '已掌握'],
              ] as [StatusFilter, string][]
            ).map(([st, label]) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className="min-h-[30px] rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap"
                style={{
                  backgroundColor: statusFilter === st ? 'var(--bg-surface)' : 'transparent',
                  color: statusFilter === st ? 'var(--ink-primary)' : 'var(--ink-muted)',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Word List (paginated for silky 60fps mobile rendering with 2,000+ entries) */}
      <section className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="surface-card rounded-2xl p-10 text-center text-sm" style={{ color: 'var(--ink-muted)' }}>
            没有匹配当前筛选条件的词条，试试调整关键词或切换分类。
          </div>
        ) : (
          visibleItems.map(({ entry, progress }) => {
            const expanded = expandedId === entry.id;
            const bucket = getMasteryBucket(progress);
            const hard = isHardEntry(progress);
            const catMeta = CATEGORY_META[entry.category];

            return (
              <div key={entry.id} className="surface-card rounded-2xl p-3.5 transition-colors sm:p-4">
                <div className="flex items-start justify-between gap-2.5">
                  <div
                    className="min-w-0 flex-1 cursor-pointer space-y-1"
                    onClick={() => setExpandedId(expanded ? null : entry.id)}
                  >
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className="font-editorial text-lg font-bold break-words" style={{ color: 'var(--ink-primary)' }}>
                        {entry.term}
                      </span>
                      {entry.phonetic && (
                        <span className="font-mono-code text-xs" style={{ color: 'var(--ink-muted)' }}>
                          {entry.phonetic}
                        </span>
                      )}
                      <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${catMeta.badgeClass}`}>
                        {catMeta.shortLabel}
                      </span>
                      {entry.isCustom && (
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{ backgroundColor: 'var(--sky-soft)', color: 'var(--sky)' }}
                        >
                          自定义
                        </span>
                      )}
                      {hard && (
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{ backgroundColor: 'var(--rose-soft)', color: 'var(--rose)' }}
                        >
                          易错
                        </span>
                      )}
                    </div>

                    <div className="text-sm leading-snug" style={{ color: 'var(--ink-secondary)' }}>
                      {entry.pos && !entry.meaning.startsWith(entry.pos.split(' ')[0]) && (
                        <span className="mr-1.5 font-mono-code text-xs" style={{ color: 'var(--ink-muted)' }}>
                          {entry.pos}
                        </span>
                      )}
                      {entry.meaning}
                    </div>
                  </div>

                  {/* Right Touch-friendly Actions */}
                  <div className="flex shrink-0 items-center gap-1">
                    <span
                      className="hidden rounded-lg px-2 py-0.5 text-[11px] font-medium sm:inline-block"
                      style={{
                        backgroundColor:
                          bucket === 'mastered'
                            ? 'var(--brand-soft)'
                            : bucket === 'learning'
                              ? 'var(--amber-soft)'
                              : 'var(--bg-subtle)',
                        color:
                          bucket === 'mastered'
                            ? 'var(--brand)'
                            : bucket === 'learning'
                              ? 'var(--amber)'
                              : 'var(--ink-muted)',
                      }}
                    >
                      {bucket === 'mastered' ? '已掌握' : bucket === 'learning' ? '学习中' : '未学'}
                    </span>

                    {speechOk && (
                      <button
                        type="button"
                        onClick={() =>
                          speakText(entry.term, { accent: settings.voiceAccent, rate: settings.speechRate })
                        }
                        aria-label={`朗读 ${entry.term}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl hover:opacity-80 active:scale-95"
                        style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void onToggleStar(entry.id)}
                      aria-label="收藏词条"
                      className="flex h-9 w-9 items-center justify-center rounded-xl active:scale-95"
                      style={{
                        backgroundColor: progress?.starred ? 'var(--amber-soft)' : 'var(--bg-subtle)',
                        color: progress?.starred ? 'var(--amber)' : 'var(--ink-muted)',
                      }}
                    >
                      <Star className={`h-4 w-4 ${progress?.starred ? 'fill-current' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : entry.id)}
                      aria-label={expanded ? '收起详情' : '展开详情'}
                      className="flex h-9 w-9 items-center justify-center rounded-xl"
                      style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-muted)' }}
                    >
                      {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Expanded Details */}
                {expanded && (
                  <div
                    className="mt-3.5 space-y-2.5 border-t pt-3.5 text-xs animate-reveal"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    {entry.commonMeaning && (
                      <div style={{ color: 'var(--amber)' }}>
                        <strong>常见义对比：</strong>
                        {entry.commonMeaning} → 六级高频义：{entry.meaning}
                      </div>
                    )}
                    <div className="surface-subtle rounded-xl p-3 space-y-1">
                      <p className="font-editorial text-sm" style={{ color: 'var(--ink-primary)' }}>
                        {entry.example}
                      </p>
                      <p style={{ color: 'var(--ink-secondary)' }}>{entry.exampleCn}</p>
                    </div>
                    {entry.tips && (
                      <p style={{ color: 'var(--ink-secondary)' }}>
                        <strong style={{ color: 'var(--brand)' }}>助记与考点：</strong>
                        {entry.tips}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="font-mono-code text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                        {progress && progress.reps > 0
                          ? `复习 ${progress.reps} 次 · 遗忘 ${progress.lapses} 次 · 下次：${formatRelativeDue(progress.due)}`
                          : '尚未开始 FSRS 调度'}
                      </div>
                      <div className="flex items-center gap-2">
                        {progress && progress.reps > 0 && (
                          <button
                            type="button"
                            onClick={async () => {
                              await onResetEntryProgress(entry.id);
                              flashToast(`已重置「${entry.term}」的复习记录`);
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
                          >
                            <RotateCcw className="h-3 w-3" />
                            重置进度
                          </button>
                        )}
                        {entry.isCustom && (
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteCustomEntry(entry.id);
                              flashToast(`已删除自定义词条「${entry.term}」`);
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                            style={{ backgroundColor: 'var(--rose-soft)', color: 'var(--rose)' }}
                          >
                            <Trash2 className="h-3 w-3" />
                            删除
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}

        {remainingCount > 0 && (
          <div className="flex flex-col items-center gap-2 pt-2">
            <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              当前展示 {visibleItems.length} / {filtered.length} 条
            </p>
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="surface-card min-h-[44px] rounded-2xl px-6 py-2.5 text-xs font-semibold transition-opacity hover:opacity-85 active:scale-95"
              style={{ color: 'var(--brand)', borderColor: 'var(--brand-border)' }}
            >
              再加载 {Math.min(PAGE_SIZE, remainingCount)} 条（剩余 {remainingCount} 条）
            </button>
          </div>
        )}
      </section>

      {/* Android Bottom Sheet / Desktop Modal: Add Custom Entry (portaled to body above bottom nav) */}
      {showAddModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="新增自定义单词或短语"
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs lg:items-center lg:p-4"
            onClick={() => setShowAddModal(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="surface-card animate-sheet flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl lg:rounded-3xl"
            >
              <div className="shrink-0 space-y-3 px-5 pt-4 pb-3 lg:px-6 lg:pt-6">
                <div className="mx-auto h-1 w-10 rounded-full lg:hidden" style={{ backgroundColor: 'var(--border-strong)' }} />
                <div className="flex items-center justify-between">
                  <h2 className="font-editorial text-xl font-bold">新增自定义单词 / 短语</h2>
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              <form onSubmit={handleCreateCustom} className="flex min-h-0 flex-1 flex-col text-sm">
                <div className="flex-1 space-y-3.5 overflow-y-auto px-5 pb-4 lg:px-6">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-xs font-semibold">词条 / 短语 *</span>
                  <input
                    required
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                    placeholder="例如：alleviate / account for"
                    autoCapitalize="none"
                    className="min-h-[44px] w-full rounded-xl border px-3 py-2 text-base outline-none sm:text-sm"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-semibold">分类</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as EntryCategory)}
                    className="min-h-[44px] w-full rounded-xl border px-3 py-2 text-base outline-none sm:text-sm"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
                  >
                    <option value="word">核心高频词</option>
                    <option value="polysemy">熟词僻义</option>
                    <option value="phrase">高频短语搭配</option>
                    <option value="writing">写作翻译词块</option>
                  </select>
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-xs font-semibold">词性 / 结构</span>
                  <input
                    value={pos}
                    onChange={(e) => setPos(e.target.value)}
                    placeholder="v. / adj. / v. phr."
                    className="min-h-[44px] w-full rounded-xl border px-3 py-2 text-base outline-none sm:text-sm"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-semibold">音标（可选）</span>
                  <input
                    value={phonetic}
                    onChange={(e) => setPhonetic(e.target.value)}
                    placeholder="/əˈliːvieɪt/"
                    className="min-h-[44px] w-full rounded-xl border px-3 py-2 font-mono-code text-base outline-none sm:text-sm"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold">六级高频释义 *</span>
                <input
                  required
                  value={meaning}
                  onChange={(e) => setMeaning(e.target.value)}
                  placeholder="例如：缓解，减轻（压力、贫困）"
                  className="min-h-[44px] w-full rounded-xl border px-3 py-2 text-base outline-none sm:text-sm"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
                />
              </label>

              {category === 'polysemy' && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">常见基础义（用于熟词僻义对比）</span>
                  <input
                    value={commonMeaning}
                    onChange={(e) => setCommonMeaning(e.target.value)}
                    placeholder="例如：n. 地址"
                    className="min-h-[44px] w-full rounded-xl border px-3 py-2 text-base outline-none sm:text-sm"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-semibold">真题 / 语境例句（可选）</span>
                <textarea
                  rows={2}
                  value={example}
                  onChange={(e) => setExample(e.target.value)}
                  placeholder="输入包含该词条的英文例句，将自动支持完形填空复习"
                  className="w-full rounded-xl border px-3 py-2 text-base outline-none sm:text-sm"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold">例句中文翻译（可选）</span>
                <input
                  value={exampleCn}
                  onChange={(e) => setExampleCn(e.target.value)}
                  placeholder="例句对应的中文翻译"
                  className="min-h-[44px] w-full rounded-xl border px-3 py-2 text-base outline-none sm:text-sm"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold">助记 / 搭配贴士（可选）</span>
                <input
                  value={tips}
                  onChange={(e) => setTips(e.target.value)}
                  placeholder="词根词缀、近义辨析或写作替换建议"
                  className="min-h-[44px] w-full rounded-xl border px-3 py-2 text-base outline-none sm:text-sm"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
                />
              </label>

                </div>

                <div
                  className="flex shrink-0 justify-end gap-2 border-t px-5 py-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] lg:px-6"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="min-h-[44px] rounded-xl border px-4 py-2 text-xs font-medium"
                    style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}
                  >
                    取消
                  </button>
                  <button type="submit" className="btn-primary min-h-[44px] rounded-xl px-5 py-2 text-xs font-semibold">
                    保存词条
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Android Bottom Sheet / Desktop Modal: Batch Import (portaled to body above bottom nav) */}
      {showImportModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="批量导入自定义词库"
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs lg:items-center lg:p-4"
            onClick={() => setShowImportModal(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="surface-card animate-sheet flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl lg:rounded-3xl"
            >
              <div className="shrink-0 space-y-3 px-5 pt-4 pb-3 lg:px-6 lg:pt-6">
                <div className="mx-auto h-1 w-10 rounded-full lg:hidden" style={{ backgroundColor: 'var(--border-strong)' }} />
                <div className="flex items-center justify-between">
                  <h2 className="font-editorial text-xl font-bold">批量导入自定义词库</h2>
                  <button
                    type="button"
                    onClick={() => setShowImportModal(false)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-4 lg:px-6">

            <div className="surface-subtle rounded-2xl p-3.5 text-xs space-y-1.5" style={{ color: 'var(--ink-secondary)' }}>
              <p className="font-semibold" style={{ color: 'var(--ink-primary)' }}>
                支持 3 种纯文本格式（自动识别）：
              </p>
              <p>1. <strong>快捷竖线粘贴</strong>：<code>词条 | 释义 | 例句(可选) | 译文(可选) | 分类(可选)</code></p>
              <p>2. <strong>CSV / TSV 表格</strong>：支持带表头或两列起（word, meaning）</p>
              <p>3. <strong>JSON 数组</strong>：包含 <code>term</code> 和 <code>meaning</code> 字段的词条数组</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"
                style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-strong)' }}
              >
                <FileUp className="h-3.5 w-3.5" />
                选择手机/电脑文件 (.csv / .json / .txt)
                <input type="file" accept=".csv,.tsv,.json,.txt,text/plain,application/json" onChange={handleFileUpload} className="hidden" />
              </label>

              <button
                type="button"
                onClick={() => downloadTextFile('cet6-import-template.csv', generateCsvTemplate(), 'text/csv')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--brand)' }}
              >
                <Download className="h-3.5 w-3.5" />
                下载 CSV 模板
              </button>
            </div>

            <textarea
              rows={6}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={`在此粘贴词表，例如：\nperpetuate | 使永存，使持续 | Stereotypes can perpetuate social inequality. | 刻板印象会加剧社会不公。\ntake precedence over | 优先于 | Safety takes precedence over speed. | 安全优先于速度。 | phrase`}
              className="w-full rounded-2xl border p-3.5 font-mono-code text-sm leading-relaxed outline-none sm:text-xs"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
            />

            {importFeedback && (
              <div
                className="rounded-xl border p-3 text-xs space-y-1"
                style={{
                  backgroundColor: importFeedback.count > 0 ? 'var(--brand-soft)' : 'var(--rose-soft)',
                  borderColor: importFeedback.count > 0 ? 'var(--brand-border)' : 'rgba(190,18,60,0.3)',
                }}
              >
                {importFeedback.count > 0 && (
                  <div className="font-semibold" style={{ color: 'var(--brand)' }}>
                    已成功导入 {importFeedback.count} 条词条。
                  </div>
                )}
                {importFeedback.errors.slice(0, 4).map((err, i) => (
                  <div key={i} style={{ color: 'var(--rose)' }}>
                    • {err}
                  </div>
                ))}
              </div>
            )}

              </div>

              <div
                className="flex shrink-0 justify-end gap-2 border-t px-5 py-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] lg:px-6"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="min-h-[44px] rounded-xl border px-4 py-2 text-xs font-medium"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}
                >
                  关闭
                </button>
                <button
                  type="button"
                  disabled={!importText.trim()}
                  onClick={() => void handleBatchImport()}
                  className="btn-primary min-h-[44px] rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-45"
                >
                  立即导入
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
