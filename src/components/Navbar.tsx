import { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  ExternalLink,
  GraduationCap,
  Layers,
  Moon,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { daysUntilDate } from '../lib/date';
import type { AndroidPwaState } from '../lib/useAndroidPwa';

export type AppTab = 'dashboard' | 'study' | 'wordbook' | 'stats';

interface NavbarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  dueCount: number;
  examDate: string;
  theme: 'light' | 'dark';
  pwa: AndroidPwaState;
  onToggleTheme: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string; shortLabel: string; icon: typeof GraduationCap }[] = [
  { id: 'dashboard', label: '今日概览', shortLabel: '概览', icon: GraduationCap },
  { id: 'study', label: '沉浸复习', shortLabel: '复习', icon: Layers },
  { id: 'wordbook', label: '词库与导入', shortLabel: '词库', icon: BookOpen },
  { id: 'stats', label: '统计与备份', shortLabel: '统计', icon: BarChart3 },
];

export function Navbar({
  activeTab,
  onSelectTab,
  dueCount,
  examDate,
  theme,
  pwa,
  onToggleTheme,
}: NavbarProps) {
  const [hideInAppHint, setHideInAppHint] = useState(false);
  const daysLeft = daysUntilDate(examDate);

  return (
    <>
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 90%, transparent)',
          borderColor: 'var(--border-subtle)',
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-3.5 sm:h-16 sm:px-6">
          <button
            type="button"
            onClick={() => onSelectTab('dashboard')}
            className="flex shrink-0 items-center gap-2.5 text-left focus:outline-none"
          >
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-editorial text-sm font-bold shadow-sm"
              style={{
                backgroundColor: 'var(--brand)',
                color: theme === 'dark' ? '#06281c' : '#faf7f0',
              }}
            >
              C6
            </div>
            <div className="whitespace-nowrap">
              <div className="flex items-center gap-1.5">
                <span className="text-base font-bold tracking-tight" style={{ color: 'var(--ink-primary)' }}>
                  CET-6 词境
                </span>
                <span
                  className="hidden rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase sm:inline-block"
                  style={{ backgroundColor: 'var(--brand-soft)', color: 'var(--brand)' }}
                >
                  FSRS
                </span>
              </div>
              <p className="hidden text-[11px] sm:block" style={{ color: 'var(--ink-muted)' }}>
                六级单词 · 熟词僻义 · 短语搭配
              </p>
            </div>
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-1 lg:flex" aria-label="主导航">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTab(id)}
                  className="relative flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--brand-soft)' : 'transparent',
                    color: active ? 'var(--brand)' : 'var(--ink-secondary)',
                  }}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                  {id === 'study' && dueCount > 0 && (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none"
                      style={{
                        backgroundColor: 'var(--amber)',
                        color: '#ffffff',
                      }}
                    >
                      {dueCount > 99 ? '99+' : dueCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utilities */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {!pwa.isOnline && (
              <span
                className="inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-[11px] font-semibold"
                style={{
                  backgroundColor: 'var(--amber-soft)',
                  borderColor: 'var(--amber-border)',
                  color: 'var(--amber)',
                }}
              >
                <WifiOff className="h-3 w-3" />
                <span>离线</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => onSelectTab('stats')}
              title={`目标六级考试日期：${examDate}`}
              className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors hover:opacity-90"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--ink-secondary)',
              }}
            >
              <CalendarClock className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--amber)' }} />
              <span>
                {daysLeft > 0 ? `距六级 ${daysLeft} 天` : daysLeft === 0 ? '今日考试加油' : '设定考试日'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
              className="flex h-9 w-9 items-center justify-center rounded-xl border transition-colors hover:opacity-85"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--ink-secondary)',
              }}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Android WeChat / QQ in-app browser banner */}
        {pwa.isInAppBrowser && !hideInAppHint && (
          <div
            className="border-t px-3.5 py-2 text-xs"
            style={{
              backgroundColor: 'var(--amber-soft)',
              borderColor: 'var(--amber-border)',
              color: 'var(--ink-primary)',
            }}
          >
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 leading-snug">
                <ExternalLink className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--amber)' }} />
                <span>
                  建议点右上角菜单选择<strong>「在浏览器中打开」</strong>（如 Chrome / Edge），支持完整语音朗读与安装到手机桌面。
                </span>
              </div>
              <button
                type="button"
                onClick={() => setHideInAppHint(true)}
                aria-label="关闭提示"
                className="shrink-0 p-1"
                style={{ color: 'var(--ink-muted)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Android / Mobile & Tablet Bottom Tab Navigation */}
      <nav
        aria-label="移动端主导航"
        className="fixed right-0 bottom-0 left-0 z-30 border-t px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
          {NAV_ITEMS.map(({ id, shortLabel, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className="relative flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-2xl py-1 text-[11px] font-semibold transition-colors active:scale-95"
                style={{
                  color: active ? 'var(--brand)' : 'var(--ink-muted)',
                  backgroundColor: active ? 'var(--brand-soft)' : 'transparent',
                }}
              >
                <Icon className="h-[19px] w-[19px]" />
                <span>{shortLabel}</span>
                {id === 'study' && dueCount > 0 && (
                  <span
                    className="absolute top-1.5 right-4 rounded-full px-1 text-[9px] font-bold leading-tight text-white"
                    style={{ backgroundColor: 'var(--amber)' }}
                  >
                    {dueCount > 99 ? '99+' : dueCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
