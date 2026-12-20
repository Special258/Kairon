import { FormEvent, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { PortfolioAnalytics } from '../../hooks/useKaironData';
import { askRetentionCopilot } from '../../services/api';
import { ScoredAccountRecord } from '../../services/userData';
import { CustomerProfile } from '../../types';
import { formatCompactCurrency, formatPercent } from '../../utils/formatters';

export interface KairosRightConsoleProps {
  analytics: PortfolioAnalytics;
  priorityAccounts: ScoredAccountRecord[];
  earlyWarningCount: number;
  rocAuc?: number;
  onSelectAccount: (accountId: string) => void;
  onSimulateAccount: (profile: CustomerProfile) => void;
  onOpenFullCopilot: () => void;
  onOpenBatchUpload: () => void;
}

type TerminalTab = 'nrr' | 'saves' | 'copilot';

export function KairosRightConsole({
  analytics,
  priorityAccounts,
  earlyWarningCount,
  rocAuc = 0.8404,
  onSelectAccount,
  onSimulateAccount,
  onOpenFullCopilot,
  onOpenBatchUpload,
}: KairosRightConsoleProps) {
  const [activeTab, setActiveTab] = useState<TerminalTab>('nrr');
  const [miniQuery, setMiniQuery] = useState('');
  const [miniAnswer, setMiniAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const retentionPct =
    analytics.totalAccounts > 0
      ? Math.max(0, Math.min(100, analytics.futureForecast.projectedNetRetentionPct))
      : 100;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (retentionPct / 100) * circumference;

  async function runQuickCopilot(text: string) {
    const clean = text.trim();
    if (!clean) return;
    setAsking(true);
    try {
      const res = await askRetentionCopilot(clean);
      setMiniAnswer(res.answer);
    } catch (err) {
      setMiniAnswer(err instanceof Error ? err.message : 'Unable to query portfolio right now.');
    } finally {
      setAsking(false);
    }
  }

  function handleMiniSubmit(e: FormEvent) {
    e.preventDefault();
    void runQuickCopilot(miniQuery);
  }

  return (
    <aside
      data-tour="kairos-console"
      className="relative overflow-hidden rounded-[26px] border-[1.5px] border-[#1f5a43] bg-gradient-to-br from-[#0f2a20] via-[#0b1e16] to-[#06130e] text-[#faf6f0] p-5 sm:p-6 shadow-[0_24px_56px_rgba(31,25,52,0.44),0_0_24px_rgba(147,51,234,0.2),inset_0_1px_0_rgba(250,246,240,0.2)] flex flex-col justify-between gap-4 transition-shadow duration-300 hover:shadow-[0_28px_64px_rgba(31,25,52,0.52),0_0_32px_rgba(147,51,234,0.28)]"
      aria-label="Kairon Fieldnote Live Terminal"
    >
      {/* Subtle Ambient Corner Blooms (Velvet Slate-Plum + Electric Amethyst) */}
      <div
        className="pointer-events-none absolute -top-20 -right-16 h-48 w-48 rounded-full bg-[#8a3ffc]/22 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 -left-16 h-52 w-52 rounded-full bg-[#1f5a43]/32 blur-3xl"
        aria-hidden="true"
      />

      {/* Page 1 Fieldnote Top Header */}
      <div className="relative z-10 flex items-center justify-between gap-2 pb-2.5 border-b border-[#faf6f0]/12">
        <span className="font-metric text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#e3d8c8]">
          KAIRON FIELDNOTE
        </span>
        <span className="inline-flex items-center gap-1.5 font-metric text-[10px] font-semibold text-[#b57cff]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#b57cff] animate-pulse" />
          LIVE TELEMETRY · {(rocAuc * 100).toFixed(1)}% AUC
        </span>
      </div>

      {/* Page 1 Mode Selector Pill Tabs (.fieldnote-mode-toggle aesthetic) */}
      <div
        className="relative z-10 grid grid-cols-3 gap-1 rounded-full border border-[#faf6f0]/15 bg-[#06130e]/80 p-1"
        role="tablist"
        aria-label="Fieldnote console modes"
      >
        {(
          [
            { id: 'nrr', label: 'Live NRR' },
            { id: 'saves', label: `Saves (${Math.min(3, priorityAccounts.length)})` },
            { id: 'copilot', label: 'Copilot' },
          ] as Array<{ id: TerminalTab; label: string }>
        ).map((tab) => {
          const isSel = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSel}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-full py-1.5 px-2 font-display text-[11.5px] font-bold transition-all whitespace-nowrap ${
                isSel
                  ? 'bg-[#faf6f0] text-[#0b1e16] shadow-subtle'
                  : 'text-[#b7d4c7] hover:text-[#faf6f0]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Panel Content */}
      <div className="relative z-10 flex-1 flex flex-col justify-between min-h-[195px]">
        {activeTab === 'nrr' && (
          <div className="space-y-3.5">
            <div className="flex items-center gap-4 rounded-2xl border border-[#faf6f0]/14 bg-[#31284e]/70 p-4">
              <div className="relative h-20 w-20 shrink-0 flex items-center justify-center">
                <svg className="h-20 w-20 -rotate-90" viewBox="0 0 84 84" aria-hidden="true">
                  <defs>
                    <linearGradient id="kairon-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#faf6f0" />
                      <stop offset="55%" stopColor="#8a3ffc" />
                      <stop offset="100%" stopColor="#b57cff" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke="rgba(250,246,240,0.14)"
                    strokeWidth="6.5"
                  />
                  <circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke="url(#kairon-ring-grad)"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeOffset}
                    className="transition-all duration-700"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-display text-base font-bold text-[#faf6f0] tabular-nums leading-none">
                    {analytics.totalAccounts > 0 ? `${retentionPct.toFixed(0)}%` : '—'}
                  </span>
                  <span className="font-metric text-[8.5px] uppercase text-[#b7d4c7] mt-1">
                    12M NRR
                  </span>
                </div>
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="font-metric text-[10px] uppercase tracking-wider text-[#b7d4c7]">
                  Projected Retained ARR
                </div>
                <div className="font-editorial text-2xl font-bold text-[#faf6f0] tabular-nums leading-none">
                  {analytics.totalAccounts > 0
                    ? formatCompactCurrency(analytics.futureForecast.retainedArr12m)
                    : '$0'}
                </div>
                <div className="text-[11.5px] text-[#b7d4c7]">
                  {analytics.totalAccounts > 0
                    ? `+${formatCompactCurrency(
                        analytics.futureForecast.recoverableArrWithPlaybooks,
                      )} playbook uplift`
                    : 'Upload business CSV to compute ARR'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 font-metric text-[11px]">
              <div className="rounded-xl border border-[#faf6f0]/12 bg-[#211a37]/90 px-3 py-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[#b7d4c7]">
                  <AlertTriangle className="h-3.5 w-3.5 text-[#b57cff]" />
                  Anomalies
                </span>
                <span className="font-bold text-[#faf6f0]">{earlyWarningCount}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('saves')}
                className="rounded-xl border border-[#b57cff]/35 bg-[#8a3ffc]/20 hover:bg-[#8a3ffc]/30 px-3 py-2 flex items-center justify-between text-[#e9d5ff] transition-colors"
              >
                <span>Urgent Saves</span>
                <span className="font-bold">{analytics.highCriticalCount} →</span>
              </button>
            </div>
          </div>
        )}

        {activeTab === 'saves' && (
          <div className="space-y-2.5">
            {priorityAccounts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#faf6f0]/25 bg-[#06130e]/75 p-4 text-xs text-[#b7d4c7] space-y-3">
                <p className="leading-relaxed">
                  No portfolio accounts loaded yet. Upload your business CSV to rank highest-ARR save targets.
                </p>
                <button
                  type="button"
                  onClick={onOpenBatchUpload}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#faf6f0] px-3.5 py-1.5 font-display text-xs font-bold text-[#0b1e16] hover:bg-[#e9d5ff]"
                >
                  Upload CSV →
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {priorityAccounts.slice(0, 3).map((acc) => (
                  <div
                    key={acc.id}
                    className="rounded-xl border border-[#faf6f0]/15 bg-[#211a37]/80 hover:border-[#b57cff]/60 px-3.5 py-2.5 transition-all flex items-center justify-between gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectAccount(acc.id)}
                      className="min-w-0 flex-1 text-left group"
                    >
                      <div className="font-display text-[13px] font-bold text-[#faf6f0] truncate group-hover:text-[#e9d5ff]">
                        {acc.company_name}
                      </div>
                      <div className="font-metric text-[10px] text-[#b7d4c7] mt-0.5 truncate">
                        {acc.customer_id} • {acc.risk_tier} ({formatPercent(acc.churn_probability, 0)})
                      </div>
                    </button>
                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <span className="font-metric text-xs font-bold text-[#faf6f0] tabular-nums">
                        {formatCompactCurrency(acc.revenue_at_risk)}
                      </span>
                      <div className="flex items-center gap-2 font-metric text-[10px]">
                        <button
                          type="button"
                          onClick={() => onSimulateAccount(acc.profile)}
                          className="text-[#b7d4c7] hover:text-[#faf6f0] hover:underline"
                        >
                          Simulate
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectAccount(acc.id)}
                          className="text-[#b57cff] hover:underline"
                        >
                          SHAP ↗
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'copilot' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-[#b57cff]" />
                <span className="font-metric text-[10px] text-[#e9d5ff] flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-[#b57cff]" />
                  SQL + TreeSHAP Grounded
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenFullCopilot}
                className="inline-flex items-center gap-1 rounded-full border border-[#b57cff]/40 bg-[#8a3ffc]/25 px-2.5 py-1 font-metric text-[10px] text-[#faf6f0] hover:bg-[#8a3ffc]/40"
              >
                Full Drawer
                <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['Highest risk accounts?', 'Flag anomalies'].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    setMiniQuery(chip);
                    void runQuickCopilot(chip);
                  }}
                  className="rounded-full border border-[#faf6f0]/15 bg-white/[0.06] px-2.5 py-1 font-metric text-[10px] text-[#e3d8c8] hover:border-[#b57cff]/70 hover:text-white transition-colors"
                >
                  {chip}
                </button>
              ))}
            </div>

            <form onSubmit={handleMiniSubmit} className="flex items-center gap-1.5">
              <input
                type="text"
                value={miniQuery}
                onChange={(e) => setMiniQuery(e.target.value)}
                placeholder="Ask your portfolio..."
                className="flex-1 min-w-0 h-9 rounded-xl border border-[#faf6f0]/20 bg-[#06130e]/85 px-3 text-xs text-[#faf6f0] placeholder:text-[#9ebfb2] focus:outline-none focus:border-[#b57cff]"
              />
              <button
                type="submit"
                disabled={asking}
                aria-label="Ask inline Copilot"
                className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#1f5a43] to-[#8a3ffc] text-[#faf6f0] flex items-center justify-center hover:brightness-110 disabled:opacity-50 shrink-0"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>

            {miniAnswer && (
              <div className="max-h-24 overflow-y-auto rounded-xl border border-[#faf6f0]/15 bg-[#06130e]/85 p-2.5 text-[11px] leading-relaxed text-[#faf6f0] whitespace-pre-wrap">
                {miniAnswer}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Micro Signature */}
      <div className="relative z-10 flex items-center justify-between pt-2 border-t border-[#faf6f0]/10 font-metric text-[9.5px] text-[#b7d4c7]">
        <span className="flex items-center gap-1.5">
          <Sparkles className="h-3 w-3 text-[#b57cff]" />
          Scoped Per-User SQLite Vault
        </span>
        <button
          type="button"
          onClick={onOpenFullCopilot}
          className="text-[#e9d5ff] hover:underline"
        >
          Open AI Copilot ↗
        </button>
      </div>
    </aside>
  );
}
