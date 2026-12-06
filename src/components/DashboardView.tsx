import {
  AlertTriangle,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  Download,
  Flame,
  Headphones,
  Layers,
  PenTool,
  Smartphone,
  Sparkles,
  Star,
  Target,
  X,
  Zap,
} from 'lucide-react';
import type { TodayStats } from '../lib/queue';
import type { AndroidPwaState } from '../lib/useAndroidPwa';
import {
  CATEGORY_META,
  type AppSettings,
  type EntryCategory,
  type StudyMode,
  type StudyScope,
} from '../types';

interface DashboardViewProps {
  stats: TodayStats;
  settings: AppSettings;
  pwa: AndroidPwaState;
  selectedScope: StudyScope;
  selectedMode: StudyMode;
  onChangeScope: (scope: StudyScope) => void;
  onChangeMode: (mode: StudyMode) => void;
  onStartStudy: (options?: { scope?: StudyScope; mode?: StudyMode; allowPracticeAhead?: boolean }) => void;
  onOpenWordbook: (scope?: StudyScope) => void;
}

const MODES: { id: StudyMode; label: string; sub: string; icon: typeof Layers }[] = [
  { id: 'flashcard', label: '闪卡记忆', sub: 'FSRS 间隔复习', icon: Layers },
  { id: 'cloze', label: '语境完形', sub: '真题例句挖空', icon: PenTool },
  { id: 'dictation', label: '听音拼写', sub: '听力+逐字纠错', icon: Headphones },
  { id: 'quiz', label: '四选一速刷', sub: '快速辨析自测', icon: Zap },
];

const SCOPES: { id: StudyScope; label: string }[] = [
  { id: 'all', label: '全部词库' },
  { id: 'word', label: '核心高频词' },
  { id: 'polysemy', label: '熟词僻义' },
  { id: 'phrase', label: '短语搭配' },
  { id: 'writing', label: '写作词块' },
  { id: 'hard', label: '顽固易错' },
  { id: 'starred', label: '我的收藏' },
];

export function DashboardView({
  stats,
  settings,
  pwa,
  selectedScope,
  selectedMode,
  onChangeScope,
  onChangeMode,
  onStartStudy,
  onOpenWordbook,
}: DashboardViewProps) {
  const newRemaining = Math.max(
    0,
    Math.min(stats.newAvailableCount, settings.dailyNewLimit - stats.newLearnedToday)
  );
  const todayTargetTotal = stats.dueCount + newRemaining;
  const newProgressPct = Math.min(
    100,
    Math.round((stats.newLearnedToday / Math.max(1, settings.dailyNewLimit)) * 100)
  );
  const masteredPct =
    stats.totalEntries > 0 ? Math.round((stats.masteredCount / stats.totalEntries) * 100) : 0;
  const learningPct =
    stats.totalEntries > 0 ? Math.round((stats.learningCount / stats.totalEntries) * 100) : 0;

  return (
    <div className="space-y-5 pb-24 sm:space-y-6 lg:pb-12 animate-reveal">
      {/* Native Android PWA One-Tap Install Banner */}
      {pwa.canInstall && !pwa.installDismissed && (
        <div
          className="surface-card flex items-center justify-between gap-3 rounded-2xl p-3.5 sm:px-5"
          style={{ borderColor: 'var(--brand-border)', backgroundColor: 'var(--brand-soft)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: 'var(--brand)', color: settings.theme === 'dark' ? '#06281c' : '#ffffff' }}
            >
              <Smartphone className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                安装「CET-6 词境」到手机桌面
              </div>
              <p className="truncate text-xs" style={{ color: 'var(--ink-secondary)' }}>
                像原生 App 一样全屏背词，支持地铁断网离线使用与长按图标快捷启动
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void pwa.promptInstall()}
              className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              安装
            </button>
            <button
              type="button"
              onClick={pwa.dismissInstallBanner}
              aria-label="暂不安装"
              className="flex h-8 w-8 items-center justify-center rounded-xl"
              style={{ color: 'var(--ink-muted)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Hero Daily Mission */}
      <section className="surface-card paper-grain relative overflow-hidden rounded-3xl p-5 sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                style={{ backgroundColor: 'var(--brand-soft)', color: 'var(--brand)' }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                FSRS 智能间隔调度
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                style={{ backgroundColor: 'var(--amber-soft)', color: 'var(--amber)' }}
              >
                <Flame className="h-3.5 w-3.5" />
                连续打卡 {stats.streakDays} 天
              </span>
            </div>

            <h1 className="font-editorial text-2xl font-bold tracking-tight sm:text-3xl">
              {todayTargetTotal > 0 ? (
                <>
                  今日待攻克{' '}
                  <span style={{ color: 'var(--brand)' }}>{todayTargetTotal}</span> 个六级词条
                </>
              ) : (
                <>今日计划已清空，状态极佳！</>
              )}
            </h1>
            <p className="text-xs leading-relaxed sm:text-sm" style={{ color: 'var(--ink-secondary)' }}>
              {todayTargetTotal > 0
                ? `包含 ${stats.dueCount} 个到期复习词条与 ${newRemaining} 个高优先级新词/短语。支持单手滑动刷卡与语境完形巩固。`
                : '你已经完成今日的复习与新学配额。可以选择一个专项词库提前加练，或导入你在真题里摘录的生词。'}
            </p>
          </div>

          {/* Right Metric Cards */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:w-80">
            <div className="surface-subtle rounded-2xl p-3 text-center sm:p-3.5">
              <div className="text-[11px] font-medium sm:text-xs" style={{ color: 'var(--ink-muted)' }}>
                到期复习
              </div>
              <div
                className="mt-1 font-editorial text-xl font-bold sm:text-2xl"
                style={{ color: stats.dueCount > 0 ? 'var(--amber)' : 'var(--brand)' }}
              >
                {stats.dueCount}
              </div>
            </div>
            <div className="surface-subtle rounded-2xl p-3 text-center sm:p-3.5">
              <div className="text-[11px] font-medium sm:text-xs" style={{ color: 'var(--ink-muted)' }}>
                今日新学
              </div>
              <div className="mt-1 font-editorial text-xl font-bold sm:text-2xl" style={{ color: 'var(--ink-primary)' }}>
                {stats.newLearnedToday}
                <span className="text-xs font-normal" style={{ color: 'var(--ink-muted)' }}>
                  /{settings.dailyNewLimit}
                </span>
              </div>
            </div>
            <div className="surface-subtle rounded-2xl p-3 text-center sm:p-3.5">
              <div className="text-[11px] font-medium sm:text-xs" style={{ color: 'var(--ink-muted)' }}>
                今日刷卡
              </div>
              <div className="mt-1 font-editorial text-xl font-bold sm:text-2xl" style={{ color: 'var(--brand)' }}>
                {stats.reviewedToday}
              </div>
            </div>
          </div>
        </div>

        {/* Daily Progress Bar */}
        <div className="mt-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--ink-muted)' }}>
            <span>今日新词进度</span>
            <span className="font-mono-code font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              {newProgressPct}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${newProgressPct}%`, backgroundColor: 'var(--brand)' }}
            />
          </div>
        </div>

        {/* Study Mode & Scope Configurator */}
        <div className="mt-5 space-y-4 border-t pt-5" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="space-y-2">
            <div className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--ink-muted)' }}>
              1. 选择复习模式
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5">
              {MODES.map(({ id, label, sub, icon: Icon }) => {
                const active = selectedMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeMode(id)}
                    className="flex min-h-[58px] items-start gap-2.5 rounded-2xl border p-3 text-left transition-all active:scale-[0.98]"
                    style={{
                      backgroundColor: active ? 'var(--brand-soft)' : 'var(--bg-surface)',
                      borderColor: active ? 'var(--brand)' : 'var(--border-subtle)',
                    }}
                  >
                    <Icon
                      className="mt-0.5 h-4 w-4 shrink-0"
                      style={{ color: active ? 'var(--brand)' : 'var(--ink-muted)' }}
                    />
                    <div className="min-w-0">
                      <div
                        className="text-sm font-semibold"
                        style={{ color: active ? 'var(--brand)' : 'var(--ink-primary)' }}
                      >
                        {label}
                      </div>
                      <div className="truncate text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                        {sub}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--ink-muted)' }}>
              2. 选择词库范围
            </div>
            {/* Single-row horizontal scroll on narrow Android screens, wraps cleanly on sm+ */}
            <div className="no-scrollbar -mx-1 flex flex-nowrap gap-2 overflow-x-auto px-1 pb-0.5 sm:flex-wrap sm:overflow-visible">
              {SCOPES.map((s) => {
                const active = selectedScope === s.id;
                const badgeCount =
                  s.id === 'hard'
                    ? stats.hardCount
                    : s.id === 'starred'
                      ? stats.starredCount
                      : undefined;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onChangeScope(s.id)}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--ink-primary)' : 'var(--bg-surface)',
                      color: active ? 'var(--bg-surface)' : 'var(--ink-secondary)',
                      borderColor: active ? 'var(--ink-primary)' : 'var(--border-subtle)',
                    }}
                  >
                    <span>{s.label}</span>
                    {badgeCount !== undefined && badgeCount > 0 && (
                      <span className="opacity-75">({badgeCount})</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => onStartStudy({ allowPracticeAhead: todayTargetTotal === 0 })}
              className="btn-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-semibold shadow-sm sm:w-auto"
            >
              <span>{todayTargetTotal > 0 ? '开始沉浸复习' : '提前加练一轮'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="flex flex-wrap gap-2">
              {stats.hardCount > 0 && (
                <button
                  type="button"
                  onClick={() => onStartStudy({ scope: 'hard', mode: 'cloze', allowPracticeAhead: true })}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-medium transition-colors hover:opacity-90 sm:flex-none sm:text-sm"
                  style={{
                    backgroundColor: 'var(--rose-soft)',
                    borderColor: 'rgba(190, 18, 60, 0.25)',
                    color: 'var(--rose)',
                  }}
                >
                  <AlertTriangle className="h-4 w-4" />
                  <span>攻坚 {stats.hardCount} 个易错词</span>
                </button>
              )}

              {stats.starredCount > 0 && (
                <button
                  type="button"
                  onClick={() => onStartStudy({ scope: 'starred', mode: selectedMode, allowPracticeAhead: true })}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-medium transition-colors hover:opacity-90 sm:flex-none sm:text-sm"
                  style={{
                    backgroundColor: 'var(--amber-soft)',
                    borderColor: 'var(--amber-border)',
                    color: 'var(--amber)',
                  }}
                >
                  <Star className="h-4 w-4" />
                  <span>复习收藏 ({stats.starredCount})</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Four CET-6 Curated Decks */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold" style={{ color: 'var(--ink-primary)' }}>
              六级四大专项词库
            </h2>
            <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              内置 {stats.totalEntries} 条精选高频考点（支持自定义导入扩充）
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenWordbook('all')}
            className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold hover:underline"
            style={{ color: 'var(--brand)' }}
          >
            <BookMarked className="h-3.5 w-3.5" />
            管理词库
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(['word', 'polysemy', 'phrase', 'writing'] as EntryCategory[]).map((cat) => {
            const meta = CATEGORY_META[cat];
            const info = stats.categoryCounts[cat];
            const pct = info.total > 0 ? Math.round((info.mastered / info.total) * 100) : 0;

            return (
              <div
                key={cat}
                className="surface-card flex flex-col justify-between rounded-2xl p-4 transition-transform hover:-translate-y-0.5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}>
                      {meta.shortLabel}
                    </span>
                    {info.due > 0 && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: 'var(--amber-soft)', color: 'var(--amber)' }}
                      >
                        {info.due} 待复习
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold" style={{ color: 'var(--ink-primary)' }}>
                    {meta.label}
                  </h3>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                    {meta.description}
                  </p>
                </div>

                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: 'var(--ink-muted)' }}>
                      已掌握 {info.mastered} / {info.total}
                    </span>
                    <span className="font-mono-code font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                      {pct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--brand)' }}
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onStartStudy({ scope: cat, allowPracticeAhead: true })}
                      className="min-h-[38px] flex-1 rounded-xl border py-1.5 text-xs font-semibold transition-colors hover:opacity-85 active:scale-95"
                      style={{
                        backgroundColor: 'var(--brand-soft)',
                        borderColor: 'var(--brand-border)',
                        color: 'var(--brand)',
                      }}
                    >
                      专项开刷
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenWordbook(cat)}
                      className="min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-80"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      浏览
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Overall Mastery Strip */}
      <section className="surface-card rounded-2xl p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: 'var(--brand-soft)', color: 'var(--brand)' }}
            >
              <Target className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">总掌握进度与记忆保持率</h3>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                已掌握 {stats.masteredCount} · 学习中 {stats.learningCount} · 未学习 {stats.unseenCount}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--brand)' }} />
            <span style={{ color: 'var(--ink-secondary)' }}>
              近30天记忆保持率：
              <strong className="font-mono-code" style={{ color: 'var(--ink-primary)' }}>
                {stats.retentionRate !== null ? `${stats.retentionRate}%` : '暂无数据'}
              </strong>
            </span>
          </div>
        </div>

        <div className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          <div
            style={{ width: `${masteredPct}%`, backgroundColor: 'var(--brand)' }}
            title={`已掌握 ${stats.masteredCount}`}
          />
          <div
            style={{ width: `${learningPct}%`, backgroundColor: 'var(--amber)' }}
            title={`学习中 ${stats.learningCount}`}
          />
        </div>
        <div className="mt-2.5 flex flex-wrap gap-3 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--brand)' }} />
            已掌握（稳定度 ≥ 7天）
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--amber)' }} />
            学习/巩固中
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--border-strong)' }} />
            未开始
          </span>
        </div>
      </section>
    </div>
  );
}
