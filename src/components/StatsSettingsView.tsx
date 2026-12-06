import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Download,
  Flame,
  HardDrive,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Smartphone,
  Upload,
  Vibrate,
  Volume2,
} from 'lucide-react';
import { daysUntilDate, getLocalDateKey } from '../lib/date';
import { triggerHaptic } from '../lib/haptics';
import { downloadTextFile, validateBackupPayload } from '../lib/importExport';
import { buildHeatmapData, type TodayStats } from '../lib/queue';
import { speakText } from '../lib/speech';
import type { AndroidPwaState } from '../lib/useAndroidPwa';
import {
  CATEGORY_META,
  type AppSettings,
  type BackupPayload,
  type EntryCategory,
  type ReviewProgress,
  type StudyLog,
} from '../types';

interface StatsSettingsViewProps {
  stats: TodayStats;
  logs: StudyLog[];
  progressList: ReviewProgress[];
  settings: AppSettings;
  pwa: AndroidPwaState;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onExportBackup: () => Promise<BackupPayload>;
  onRestoreBackup: (payload: BackupPayload) => Promise<void>;
  onResetProgress: () => Promise<void>;
}

export function StatsSettingsView({
  stats,
  logs,
  progressList,
  settings,
  pwa,
  onUpdateSettings,
  onExportBackup,
  onRestoreBackup,
  onResetProgress,
}: StatsSettingsViewProps) {
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const heatmap = useMemo(() => buildHeatmapData(logs, 84), [logs]);
  const avgStability = useMemo(() => {
    const reviewed = progressList.filter((p) => p.reps > 0 && p.stability > 0);
    if (reviewed.length === 0) return 0;
    const sum = reviewed.reduce((acc, p) => acc + p.stability, 0);
    return Number((sum / reviewed.length).toFixed(1));
  }, [progressList]);

  const showBanner = (text: string, isError = false) => {
    setStatusMsg({ text, isError });
    setTimeout(() => setStatusMsg((cur) => (cur?.text === text ? null : cur)), 4000);
  };

  const handleExport = async () => {
    const payload = await onExportBackup();
    downloadTextFile(`cet6-vocab-backup-${getLocalDateKey()}.json`, JSON.stringify(payload, null, 2));
    showBanner('已导出全量学习进度与自定义词库备份（JSON）');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? ''));
        if (!validateBackupPayload(parsed)) {
          showBanner('备份文件格式无效，请选择由「CET-6 词境」导出的 JSON 文件', true);
          return;
        }
        await onRestoreBackup(parsed);
        showBanner(
          `备份恢复成功：已导入 ${parsed.progress.length} 条记忆进度、${parsed.customEntries.length} 条自定义词条`
        );
      } catch {
        showBanner('JSON 文件解析失败，请确认文件未损坏', true);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const daysLeft = daysUntilDate(settings.examDate);

  return (
    <div className="space-y-5 pb-24 sm:space-y-6 lg:pb-12 animate-reveal">
      {statusMsg && (
        <div
          className="rounded-2xl border px-4 py-3 text-xs font-semibold"
          style={{
            backgroundColor: statusMsg.isError ? 'var(--rose-soft)' : 'var(--brand-soft)',
            borderColor: statusMsg.isError ? 'rgba(190,18,60,0.3)' : 'var(--brand-border)',
            color: statusMsg.isError ? 'var(--rose)' : 'var(--brand)',
          }}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Top KPI Summary */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="surface-card rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
            <Flame className="h-3.5 w-3.5" style={{ color: 'var(--amber)' }} />
            连续打卡
          </div>
          <div className="mt-1.5 font-editorial text-2xl font-bold">{stats.streakDays} 天</div>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            累计刷卡次数
          </div>
          <div className="mt-1.5 font-editorial text-2xl font-bold">{logs.length}</div>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            30 天记忆保持率
          </div>
          <div className="mt-1.5 font-editorial text-2xl font-bold" style={{ color: 'var(--brand)' }}>
            {stats.retentionRate !== null ? `${stats.retentionRate}%` : '—'}
          </div>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            平均记忆稳定度
          </div>
          <div className="mt-1.5 font-editorial text-2xl font-bold">{avgStability} 天</div>
        </div>
      </section>

      {/* 84-Day Study Heatmap */}
      <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">近 12 周复习热力图</h2>
            <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              左右滑动查看完整 84 天打卡轨迹
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            <span>少</span>
            {[0, 1, 2, 3, 4].map((lvl) => (
              <span
                key={lvl}
                className="h-3 w-3 rounded-[3px]"
                style={{ backgroundColor: `var(--heat-${lvl})` }}
              />
            ))}
            <span>多</span>
          </div>
        </div>

        <div className="no-scrollbar overflow-x-auto pb-1">
          <div className="grid min-w-[440px] grid-flow-col grid-rows-7 gap-1.5">
            {heatmap.map((day) => (
              <div
                key={day.dateKey}
                title={`${day.dateKey}：复习 ${day.count} 次`}
                className="h-4 w-4 rounded-[4px] transition-transform hover:scale-125"
                style={{ backgroundColor: `var(--heat-${day.level})` }}
              />
            ))}
          </div>
        </div>

        {/* Category Breakdown */}
        <div className="grid gap-3 border-t pt-4 sm:grid-cols-2" style={{ borderColor: 'var(--border-subtle)' }}>
          {(['word', 'polysemy', 'phrase', 'writing'] as EntryCategory[]).map((cat) => {
            const meta = CATEGORY_META[cat];
            const info = stats.categoryCounts[cat];
            const pct = info.total > 0 ? Math.round((info.mastered / info.total) * 100) : 0;
            return (
              <div key={cat} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">{meta.label}</span>
                  <span className="font-mono-code" style={{ color: 'var(--ink-muted)' }}>
                    {info.mastered} / {info.total} ({pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${pct}%`, backgroundColor: 'var(--brand)' }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Learning, Voice & Android Experience Settings */}
      <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4" style={{ color: 'var(--brand)' }} />
          <h2 className="text-base font-bold">学习计划、语音与手机手感</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              每日新学词条上限（当前 {settings.dailyNewLimit} 条）
            </span>
            <input
              type="range"
              min={5}
              max={60}
              step={5}
              value={settings.dailyNewLimit}
              onChange={(e) => void onUpdateSettings({ dailyNewLimit: Number(e.target.value) })}
              className="w-full accent-emerald-700"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              每日到期复习上限（当前 {settings.dailyReviewLimit} 条）
            </span>
            <input
              type="range"
              min={20}
              max={200}
              step={10}
              value={settings.dailyReviewLimit}
              onChange={(e) => void onUpdateSettings({ dailyReviewLimit: Number(e.target.value) })}
              className="w-full accent-emerald-700"
            />
          </label>

          <label className="space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              <Calendar className="h-3.5 w-3.5" />
              目标六级考试日期（{daysLeft >= 0 ? `还剩 ${daysLeft} 天` : '已过日期'}）
            </span>
            <input
              type="date"
              value={settings.examDate}
              onChange={(e) => void onUpdateSettings({ examDate: e.target.value })}
              className="min-h-[44px] w-full rounded-xl border px-3 py-2 text-base outline-none sm:text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              FSRS 目标记忆保持率（越高复习越密集）
            </span>
            <select
              value={settings.requestRetention}
              onChange={(e) => void onUpdateSettings({ requestRetention: Number(e.target.value) })}
              className="min-h-[44px] w-full rounded-xl border px-3 py-2 text-base outline-none sm:text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
            >
              <option value={0.85}>85% · 轻松省时模式</option>
              <option value={0.9}>90% · 标准推荐平衡</option>
              <option value={0.94}>94% · 考前冲刺强化</option>
            </select>
          </label>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              发音口音与试听
            </span>
            <div className="flex items-center gap-2">
              {(['en-US', 'en-GB'] as const).map((acc) => (
                <button
                  key={acc}
                  type="button"
                  onClick={() => void onUpdateSettings({ voiceAccent: acc })}
                  className="min-h-[42px] flex-1 rounded-xl border py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: settings.voiceAccent === acc ? 'var(--brand-soft)' : 'var(--bg-elevated)',
                    borderColor: settings.voiceAccent === acc ? 'var(--brand)' : 'var(--border-subtle)',
                    color: settings.voiceAccent === acc ? 'var(--brand)' : 'var(--ink-secondary)',
                  }}
                >
                  {acc === 'en-US' ? '美式 (US)' : '英式 (UK)'}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  speakText('alleviate, account for', {
                    accent: settings.voiceAccent,
                    rate: settings.speechRate,
                  })
                }
                className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border"
                style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}
                title="试听发音"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <label className="space-y-1.5">
            <span className="text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              朗读语速（{settings.speechRate.toFixed(2)}x）
            </span>
            <input
              type="range"
              min={0.7}
              max={1.25}
              step={0.05}
              value={settings.speechRate}
              onChange={(e) => void onUpdateSettings({ speechRate: Number(e.target.value) })}
              className="w-full accent-emerald-700"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label
            className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div>
              <div className="text-xs font-semibold">切换闪卡时自动朗读英文</div>
              <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                在“英→中”闪卡和速刷模式下自动发音
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoPlayAudio}
              onChange={(e) => void onUpdateSettings({ autoPlayAudio: e.target.checked })}
              className="h-5 w-5 shrink-0 accent-emerald-700"
            />
          </label>

          <label
            className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-start gap-2">
              <Vibrate className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--brand)' }} />
              <div>
                <div className="text-xs font-semibold">Android 触感振动反馈</div>
                <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  翻卡、左右滑动评分与答对答错时轻振提示
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.hapticFeedback}
              onChange={(e) => {
                const next = e.target.checked;
                if (next) triggerHaptic('good', true);
                void onUpdateSettings({ hapticFeedback: next });
              }}
              className="h-5 w-5 shrink-0 accent-emerald-700"
            />
          </label>
        </div>
      </section>

      {/* Android PWA Installation & Offline Readiness */}
      <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-3.5">
        <div className="flex items-start gap-2.5">
          <Smartphone className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--brand)' }} />
          <div>
            <h2 className="text-base font-bold">Android 桌面安装与离线刷词</h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
              已配置完整 Android WebAPK 图标（含自适应 Maskable 图标）、桌面长按快捷方式与离线缓存。
            </p>
          </div>
        </div>

        {pwa.isStandalone ? (
          <div
            className="flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--brand-soft)',
              borderColor: 'var(--brand-border)',
              color: 'var(--brand)',
            }}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>当前已以独立应用（PWA）模式运行，断网状态下可随时刷词。</span>
          </div>
        ) : pwa.canInstall ? (
          <button
            type="button"
            onClick={() => void pwa.promptInstall()}
            className="btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
          >
            <Download className="h-4 w-4" />
            一键安装到 Android 手机桌面
          </button>
        ) : (
          <div
            className="rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed"
            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
          >
            在 Android 手机的 <strong>Chrome / Edge</strong> 中打开部署后的 HTTPS 网址，点击浏览器右上角菜单 <strong>⋮ → 安装应用 / 添加到主屏幕</strong>，即可生成桌面图标并支持长按快捷进入“短语专项 / 熟词僻义”。
          </div>
        )}
      </section>

      {/* Pure Frontend Data Portability & Backup */}
      <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-2.5">
          <HardDrive className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--brand)' }} />
          <div>
            <h2 className="text-base font-bold">本地数据安全与跨设备备份</h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
              所有 FSRS 记忆曲线、打卡记录和自定义生词均保存在浏览器 IndexedDB 中。更换手机或清理浏览器数据前，请导出 JSON 备份文件。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void handleExport()}
            className="btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
          >
            <Download className="h-4 w-4" />
            导出全量 JSON 备份
          </button>

          <label
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold hover:opacity-85"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-strong)',
              color: 'var(--ink-primary)',
            }}
          >
            <Upload className="h-4 w-4" />
            从 JSON 备份恢复
            <input type="file" accept=".json,application/json" onChange={handleImportFile} className="hidden" />
          </label>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--rose-soft)',
                borderColor: 'rgba(190,18,60,0.25)',
                color: 'var(--rose)',
              }}
            >
              <RotateCcw className="h-4 w-4" />
              重置学习进度
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onResetProgress();
                  setConfirmReset(false);
                  showBanner('已清空 FSRS 复习进度与打卡日志（自定义词条已保留）');
                }}
                className="min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--rose)' }}
              >
                确认清空进度
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[44px] rounded-xl border px-3 py-2 text-xs"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                取消
              </button>
            </div>
          )}
        </div>

        <div
          className="flex items-center gap-2 rounded-xl px-3 py-2 text-[11px]"
          style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-muted)' }}
        >
          <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: 'var(--brand)' }} />
          <span>纯前端本地优先：不上传隐私数据，支持离线使用与随时一键导出。</span>
        </div>
      </section>
    </div>
  );
}
