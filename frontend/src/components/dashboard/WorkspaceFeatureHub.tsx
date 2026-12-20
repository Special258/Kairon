import { Activity, ArrowDownRight, Bot, FileSpreadsheet, Layers, Sparkles } from 'lucide-react';
import { DashboardView, PortfolioAnalytics } from '../../hooks/useKaironData';
import { formatCompactCurrency, formatPercent } from '../../utils/formatters';

export interface WorkspaceFeatureHubProps {
  userName: string;
  workspaceName: string;
  analytics: PortfolioAnalytics;
  rocAuc?: number;
  onNavigate: (view: DashboardView) => void;
  onOpenCopilot: () => void;
  onJumpToCohortly?: () => void;
}

export function WorkspaceFeatureHub({
  userName,
  workspaceName,
  analytics,
  rocAuc = 0.8404,
  onNavigate,
  onOpenCopilot,
  onJumpToCohortly,
}: WorkspaceFeatureHubProps) {
  const firstName = (userName || 'Lead').split(' ')[0];
  const hasAccounts = analytics.totalAccounts > 0;

  return (
    <section
      className="relative overflow-hidden rounded-[32px_14px_32px_14px] border-[1.5px] border-[#1f5a43] bg-gradient-to-br from-[#faf6f0] via-[#efe3d4] to-[#e6d3cb] dark:from-[#0f2a20] dark:via-[#0b1e16] dark:to-[#06130e] px-6 py-6 sm:px-8 sm:py-7 shadow-[0_26px_60px_-16px_rgba(6,19,14,0.22),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-popover flex flex-col justify-between"
      aria-label="Kairon Executive Cockpit"
    >
      {/* Signature Page 1 Flowing Wave Splines & Ambient Glow */}
      <svg
        viewBox="0 0 900 320"
        fill="none"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-55"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="kairon-p1-cockpit-spline" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1f5a43" stopOpacity="0.24" />
            <stop offset="58%" stopColor="#7e22ce" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#a855f7" stopOpacity="0.25" />
          </linearGradient>
        </defs>
        <path
          d="M -40 290 C 180 245, 360 150, 560 175 C 720 195, 810 95, 940 35"
          stroke="url(#kairon-p1-cockpit-spline)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M 80 310 C 310 260, 520 210, 700 228 C 800 236, 865 170, 940 120"
          stroke="#0f2a20"
          strokeOpacity="0.2"
          strokeWidth="1.3"
          strokeDasharray="6 10"
        />
      </svg>

      <div className="relative z-10 space-y-4">
        {/* Page 1 Status Kicker + Live ECG Signal Trace */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 font-metric text-[11px] font-bold uppercase tracking-[0.12em] text-[#7e22ce] dark:text-[#b57cff]">
            <span className="h-2 w-2 rounded-full bg-[#2fd6a1] shadow-[0_0_8px_rgba(47,214,161,0.8)] animate-pulse" />
            <span>KAIRON COCKPIT • {workspaceName}</span>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-[#1f5a43] bg-[#0f2a20] px-3 py-1 text-[#faf6f0] shadow-subtle">
            <svg width="38" height="14" viewBox="0 0 38 14" fill="none" aria-hidden="true">
              <polyline
                points="0,7 8,7 12,2 16,12 20,4 24,9 28,7 38,7"
                stroke="#2fd6a1"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="font-metric text-[10px] font-semibold tracking-[0.1em] text-[#efe3d4]">
              XGBOOST {(rocAuc * 100).toFixed(1)}% AUC
            </span>
          </div>
        </div>

        {/* Page 1 Bold Fraunces Headline + Purple Italic Highlight */}
        <div className="space-y-2 max-w-2xl">
          <h2 className="font-editorial text-2xl sm:text-[34px] font-bold text-[#10241b] dark:text-[#faf6f0] leading-[1.12] tracking-tight">
            {hasAccounts ? (
              <>
                {firstName},{' '}
                <span className="italic text-[#7e22ce] dark:text-[#b57cff]">
                  protect Cohortly ARR
                </span>{' '}
                before renewals slip.
              </>
            ) : (
              <>
                Ready, {firstName}.{' '}
                <span className="italic text-[#7e22ce] dark:text-[#b57cff]">
                  Predict customer churn
                </span>{' '}
                &amp; inspect Cohortly 90 days ahead.
              </>
            )}
          </h2>

          <p className="font-sans text-[14px] font-medium text-[#264236] dark:text-[#efe3d4]/90 leading-relaxed">
            {hasAccounts
              ? `Monitoring ${analytics.totalAccounts} accounts (${formatCompactCurrency(
                  analytics.totalARR,
                )} ARR) at ${formatPercent(
                  analytics.weightedChurnPct,
                  1,
                )} weighted churn risk across calibrated Cohortly horizons.`
              : 'Import any business CSV or score an individual customer profile to unlock calibrated XGBoost risk tiers, TreeSHAP feature attribution, and Cohortly survival curves.'}
          </p>
        </div>

        {/* Page 1 Signature Pill Action Buttons (.cockpit-primary-pill + .cockpit-ghost-link) */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => onNavigate('batch')}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#0f2a20] via-[#0f2a20] to-[#1f5a43] hover:brightness-110 px-5 py-2.5 font-display text-[13px] font-bold text-[#faf6f0] border border-[#1f5a43] shadow-[0_8px_22px_rgba(6,19,14,0.28),0_2px_10px_rgba(138,63,252,0.18)] hover:-translate-y-0.5 active:scale-[0.97] transition-all"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#2fd6a1]" />
            <span>Upload Business CSV</span>
            <ArrowDownRight className="h-3.5 w-3.5 opacity-80" />
          </button>

          {onJumpToCohortly && (
            <button
              type="button"
              onClick={onJumpToCohortly}
              className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[#8a3ffc]/40 bg-[#8a3ffc]/10 hover:bg-[#8a3ffc]/18 px-4 py-2 font-display text-[13px] font-bold text-[#7e22ce] dark:text-[#b57cff] transition-all"
            >
              <Layers className="h-3.5 w-3.5 text-[#8a3ffc] dark:text-[#b57cff]" />
              <span>Cohortly Studio</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('scorer')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#1f5a43]/30 bg-white/85 dark:bg-[#0f2a20] hover:bg-white dark:hover:bg-[#153629] px-4 py-2 font-display text-[13px] font-semibold text-[#10241b] dark:text-[#faf6f0] transition-all"
          >
            <Activity className="h-3.5 w-3.5 text-[#0f2a20] dark:text-[#2fd6a1]" />
            <span>Scorer</span>
          </button>

          <button
            type="button"
            onClick={onOpenCopilot}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#1f5a43]/25 bg-white/70 dark:bg-[#0f2a20]/80 hover:border-[#8a3ffc]/50 px-3.5 py-2 font-display text-[13px] font-semibold text-[#264236] dark:text-[#efe3d4] hover:text-[#7e22ce] transition-all"
          >
            <Bot className="h-3.5 w-3.5 text-[#8a3ffc]" />
            <span>Copilot</span>
          </button>
        </div>
      </div>

      {/* Page 1 Technical Spec Footnotes */}
      <div className="relative z-10 mt-5 pt-3.5 border-t border-[#1f5a43]/15 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 font-metric text-[10px] font-semibold tracking-wider text-[#264236] dark:text-[#9ebfb2]">
          <span className="text-[#0f2a20] dark:text-[#b57cff] font-bold">ARCHITECTURE:</span>
          <span>Calibrated XGBoost</span>
          <span>•</span>
          <span>TreeSHAP Drivers</span>
          <span>•</span>
          <span>KM Greenwood CI</span>
          <span>•</span>
          <span>Isolation Forest</span>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('model')}
          className="inline-flex items-center gap-1 font-metric text-[10.5px] font-bold text-[#7e22ce] dark:text-[#b57cff] hover:underline"
        >
          <Sparkles className="h-3 w-3" />
          <span>Model ML &amp; ROI →</span>
        </button>
      </div>
    </section>
  );
}
