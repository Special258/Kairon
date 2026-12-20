import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bot,
  Building2,
  Cpu,
  FileSpreadsheet,
  Layers,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { ScoredAccountRecord } from '../../services/userData';
import { CustomerProfile } from '../../types';
import { DashboardView, PortfolioAnalytics } from '../../hooks/useKaironData';
import { formatCompactCurrency, formatPercent } from '../../utils/formatters';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, RiskBadge } from '../ui';
import {
  CommandOrbit,
  ModelTrustPanel,
  OrbitAccountPoint,
  WorkspaceActivationStepper,
} from '../atlas';

/* ==========================================================================
   1. SHADCNSPACE STATISTICS-01 BENTO (6 + 3 + 3 HERO + 2 SECONDARY STAT CARDS)
   ========================================================================== */
export interface ShadcnStatisticsBentoProps {
  userName: string;
  workspaceName: string;
  analytics: PortfolioAnalytics;
  earlyWarningCount: number;
  rocAuc?: number;
  orbitAccounts?: OrbitAccountPoint[];
  onSelectAccount?: (id: string) => void;
  onNavigate: (view: DashboardView) => void;
  onOpenCopilot: () => void;
  onJumpToCohortly: () => void;
  onJumpToSurvival: () => void;
}

export function ShadcnStatisticsBento({
  userName,
  workspaceName,
  analytics,
  earlyWarningCount,
  rocAuc = 0.8404,
  orbitAccounts = [],
  onSelectAccount,
  onNavigate,
  onOpenCopilot,
  onJumpToCohortly,
  onJumpToSurvival,
}: ShadcnStatisticsBentoProps) {
  const firstName = (userName || 'Lead').split(' ')[0];
  const hasAccounts = analytics.totalAccounts > 0;

  return (
    <div className="grid grid-cols-12 gap-5 items-stretch">
      {/* Left 6 Cols: ShadcnSpace Statistics-01 Hero Welcome Card with Split Vertical Divider + Artwork */}
      <div className="col-span-12 xl:col-span-6 flex" data-tour="hero-studio">
        <div className="relative w-full overflow-hidden rounded-[22px] border border-[#0f2a20]/25 bg-gradient-to-br from-[#faf6f0] via-[#f4ece0] to-[#eae0cf] dark:from-[#2d2546] dark:via-[#06130e] dark:to-[#06130e] p-6 sm:p-7 shadow-card flex flex-col justify-between gap-6 transition-transform duration-300 hover:-translate-y-0.5">
          {/* Decorative Corner Architectural Artwork (ShadcnSpace statistics-01 anchor) */}
          <div
            className="pointer-events-none hidden sm:block absolute bottom-0 right-0 w-44 h-40 overflow-hidden opacity-30 dark:opacity-25 select-none"
            aria-hidden="true"
            style={{
              WebkitMaskImage:
                'radial-gradient(ellipse at 92% 92%, rgba(0,0,0,0.95) 20%, transparent 75%)',
              maskImage:
                'radial-gradient(ellipse at 92% 92%, rgba(0,0,0,0.95) 20%, transparent 75%)',
            }}
          >
            <img
              src="/images/kairon-hero.jpg"
              alt=""
              className="h-full w-full object-cover object-center"
            />
          </div>

          <div className="relative z-10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 font-metric text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#7e22ce] dark:text-[#b57cff]">
                <span className="h-2 w-2 rounded-full bg-[#8a3ffc] animate-pulse" />
                <span>KAIRON INTELLIGENCE · {workspaceName}</span>
              </div>
              <span className="font-metric text-[10.5px] font-semibold rounded-full bg-[#0f2a20] text-[#faf6f0] px-2.5 py-0.5">
                XGBoost {(rocAuc * 100).toFixed(1)}% AUC
              </span>
            </div>

            <div className="space-y-1.5 max-w-xl">
              <h2 className="font-editorial text-2xl sm:text-[28px] font-bold text-[#10241b] dark:text-[#faf6f0] leading-tight">
                {hasAccounts ? (
                  <>
                    Welcome back, {firstName}.{' '}
                    <span className="italic text-[#7e22ce] dark:text-[#b57cff]">
                      Protect renewal ARR
                    </span>
                  </>
                ) : (
                  <>
                    Ready, {firstName}.{' '}
                    <span className="italic text-[#7e22ce] dark:text-[#b57cff]">
                      Predict customer churn
                    </span>{' '}
                    90 days ahead
                  </>
                )}
              </h2>
              <p className="text-[13.5px] text-[#264236] dark:text-[#efe3d4] leading-relaxed">
                {hasAccounts
                  ? `Tracking ${analytics.totalAccounts} accounts (${formatCompactCurrency(
                      analytics.totalARR,
                    )} ARR) with TreeSHAP attribution and Kaplan-Meier horizons.`
                  : 'Upload any customer or SaaS CSV to activate calibrated churn tiers, Cohortly survival curves, and per-account retention playbooks.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                data-tour="upload-cta"
                variant="primary"
                size="sm"
                onClick={() => onNavigate('batch')}
                leftIcon={<FileSpreadsheet className="h-3.5 w-3.5 text-[#b57cff]" />}
                className="rounded-full"
              >
                Upload CSV
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={onJumpToCohortly}
                leftIcon={<Layers className="h-3.5 w-3.5 text-[#7e22ce]" />}
                className="rounded-full"
              >
                Cohortly Studio
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={onOpenCopilot}
                leftIcon={<Bot className="h-3.5 w-3.5 text-[#8a3ffc]" />}
                className="rounded-full"
              >
                Ask Copilot
              </Button>
            </div>
          </div>

          {/* ShadcnSpace Split Dual-Metrics with Vertical Separator */}
          <div className="relative z-10 flex flex-wrap items-center gap-6 pt-3 border-t border-[#0f2a20]/12">
            <div>
              <p className="font-metric text-[11px] uppercase tracking-wider text-[#72688e] dark:text-[#b7d4c7]">
                {hasAccounts ? 'Projected 12M Retained' : 'Training Benchmark'}
              </p>
              <div className="mt-1 flex items-center gap-2">
                <p className="font-display text-2xl font-bold text-[#10241b] dark:text-[#faf6f0] tabular-nums">
                  {hasAccounts
                    ? formatCompactCurrency(analytics.futureForecast.retainedArr12m)
                    : '7,043 Rows'}
                </p>
                <Badge tone="amethyst">
                  {hasAccounts
                    ? formatPercent(analytics.futureForecast.projectedNetRetentionPct, 1)
                    : 'Telco Real'}
                </Badge>
              </div>
            </div>

            <div className="hidden sm:block h-11 w-px bg-border" aria-hidden="true" />

            <div>
              <p className="font-metric text-[11px] uppercase tracking-wider text-[#72688e] dark:text-[#b7d4c7]">
                {hasAccounts ? 'Playbook Uplift' : 'Decision Cutoff'}
              </p>
              <div className="mt-1 flex items-center gap-2">
                <p className="font-display text-2xl font-bold text-[#10241b] dark:text-[#faf6f0] tabular-nums">
                  {hasAccounts
                    ? `+${formatCompactCurrency(analytics.futureForecast.recoverableArrWithPlaybooks)}`
                    : '9.0% Risk'}
                </p>
                <Badge tone="accent">
                  {hasAccounts ? `${earlyWarningCount} anomalies` : 'Cost-Optimal'}
                </Badge>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right 6 Cols: Retention Atlas Command Orbit + Merged Model Trust Panel */}
      <div className="col-span-12 xl:col-span-6 flex flex-col gap-4 justify-between">
        <CommandOrbit
          accounts={orbitAccounts}
          onUploadCsv={() => onNavigate('batch')}
          onSelectAccount={onSelectAccount}
        />
        <ModelTrustPanel
          aucPercent={Number((rocAuc * 100).toFixed(1))}
          onScoreProfile={() => onNavigate(hasAccounts ? 'accounts' : 'scorer')}
          onOpenFairness={hasAccounts ? onJumpToSurvival : () => onNavigate('model')}
        />
      </div>
    </div>
  );
}

/* ==========================================================================
   2. SHADCNSPACE STATISTICS-02 UNIFIED 4-BAY HORIZONTAL STRIP
   ========================================================================== */
export function ShadcnSegmentedKpiStrip({
  analytics,
  riskDeltaPts,
  rocAuc = 0.8404,
}: {
  analytics: PortfolioAnalytics;
  riskDeltaPts: number | null;
  rocAuc?: number;
}) {
  const hasAccounts = analytics.totalAccounts > 0;
  const cells = hasAccounts
    ? [
        {
          title: 'Monitored ARR',
          value: formatCompactCurrency(analytics.totalARR),
          sub: `${formatCompactCurrency(analytics.totalMRR)}/mo MRR`,
          badge: `${analytics.totalAccounts} accts`,
          tone: 'accent' as const,
          icon: <BarChart3 className="h-4 w-4" />,
        },
        {
          title: 'Weighted Churn Risk',
          value: formatPercent(analytics.weightedChurnPct, 1),
          sub: `Unweighted mean ${formatPercent(analytics.avgChurnPct, 1)}`,
          badge:
            riskDeltaPts !== null
              ? `${riskDeltaPts >= 0 ? '+' : ''}${riskDeltaPts.toFixed(1)} pts`
              : 'Scored',
          tone:
            riskDeltaPts !== null && riskDeltaPts > 1
              ? ('critical' as const)
              : ('amethyst' as const),
          icon: <TrendingUp className="h-4 w-4" />,
        },
        {
          title: 'Critical / High Queue',
          value: String(analytics.highCriticalCount),
          sub: `${analytics.riskCounts.Critical} crit · ${analytics.riskCounts.High} high`,
          badge: 'Action needed',
          tone: analytics.highCriticalCount > 0 ? ('high' as const) : ('accent' as const),
          icon: <ShieldAlert className="h-4 w-4" />,
        },
        {
          title: '3M / 6M Retained',
          value: formatCompactCurrency(analytics.futureForecast.retainedArr6m),
          sub: `3M est. ${formatCompactCurrency(analytics.futureForecast.retainedArr3m)}`,
          badge: 'KM Forecast',
          tone: 'amethyst' as const,
          icon: <Sparkles className="h-4 w-4" />,
        },
      ]
    : [
        {
          title: 'Model Accuracy (AUC)',
          value: `${(rocAuc * 100).toFixed(1)}%`,
          sub: 'Held-out validation split',
          badge: 'Verified',
          tone: 'amethyst' as const,
          icon: <Cpu className="h-4 w-4" />,
        },
        {
          title: 'Schema Alias Engine',
          value: '12 Features',
          sub: 'Auto-maps CRM & billing headers',
          badge: 'Pandera Gate',
          tone: 'accent' as const,
          icon: <FileSpreadsheet className="h-4 w-4" />,
        },
        {
          title: 'Local Attribution',
          value: 'TreeSHAP',
          sub: 'Directional factor breakdown',
          badge: 'Per-Account',
          tone: 'amethyst' as const,
          icon: <Activity className="h-4 w-4" />,
        },
        {
          title: 'Portfolio State',
          value: '0 Accounts',
          sub: 'Zero placeholder data preloaded',
          badge: 'Private SQLite',
          tone: 'neutral' as const,
          icon: <ShieldCheck className="h-4 w-4" />,
        },
      ];

  return (
    <Card className="p-0 overflow-hidden">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 xl:divide-x divide-border">
        {cells.map((cell) => (
          <div key={cell.title} className="p-5 sm:p-6 flex flex-col justify-between gap-2.5">
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-display text-sm font-medium text-secondary">{cell.title}</h4>
              <div className="h-9 w-9 rounded-full border border-border bg-subtle/60 flex items-center justify-center text-ink shrink-0">
                {cell.icon}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="font-display text-2xl font-bold text-ink tabular-nums">
                {cell.value}
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs text-muted">{cell.sub}</span>
                <Badge tone={cell.tone}>{cell.badge}</Badge>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

/* ==========================================================================
   3. SHADCNSPACE TOP-PRODUCT-TABLE / EMPTY-STATE-01 CARD (8 COLS)
   ========================================================================== */
export function ShadcnPriorityAccountsCard({
  accounts,
  onSelectAccount,
  onSimulateAccount,
  onUploadCsv,
  onDownloadTemplate,
  onScoreSingle,
  onOpenFullLedger,
}: {
  accounts: ScoredAccountRecord[];
  onSelectAccount: (id: string) => void;
  onSimulateAccount: (profile: CustomerProfile) => void;
  onUploadCsv: () => void;
  onDownloadTemplate: () => void;
  onScoreSingle: () => void;
  onOpenFullLedger: () => void;
}) {
  const [tableSearch, setTableSearch] = useState('');

  const topRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = q
      ? accounts.filter(
          (a) =>
            a.company_name.toLowerCase().includes(q) ||
            a.customer_id.toLowerCase().includes(q) ||
            a.risk_tier.toLowerCase().includes(q),
        )
      : accounts;
    return list.slice(0, 6);
  }, [accounts, tableSearch]);

  if (accounts.length === 0) {
    return (
      <WorkspaceActivationStepper
        title="Upload your business CSV to populate priority accounts"
        description="No synthetic or demo customer rows exist in your vault. Import any CRM or billing export to score risk, compute TreeSHAP drivers, and populate this intervention table."
        requiredFields={['monthly_charges', 'contract_type', 'tenure_months', 'nps_score']}
        onUploadCsv={onUploadCsv}
        onDownloadTemplate={onDownloadTemplate}
        onScoreSingle={onScoreSingle}
      />
    );
  }

  return (
    <Card className="h-full overflow-hidden flex flex-col justify-between">
      <CardHeader className="flex-col sm:flex-row sm:items-center gap-3">
        <div>
          <CardTitle>Priority Intervention Queue</CardTitle>
          <CardDescription>
            Highest ARR-at-risk accounts ranked by calibrated churn probability
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted" />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Filter accounts..."
              className="h-8 w-40 sm:w-48 rounded-xl border border-border bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-muted focus:outline-none focus:border-[#8a3ffc]"
            />
          </div>
          <Button variant="ghost" size="sm" onClick={onOpenFullLedger}>
            Full Ledger →
          </Button>
        </div>
      </CardHeader>

      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border bg-subtle/40 font-metric text-[11px] uppercase tracking-wider text-muted">
              <th className="py-3 px-5">Account</th>
              <th className="py-3 px-3">Plan &amp; MRR</th>
              <th className="py-3 px-3">ARR at Risk</th>
              <th className="py-3 px-3">Churn Prob</th>
              <th className="py-3 px-3">Tier</th>
              <th className="py-3 px-5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-[13px]">
            {topRows.map((acc) => {
              const probPct = Math.round(acc.churn_probability);
              const barColor =
                acc.risk_tier === 'Critical'
                  ? 'bg-risk-critical'
                  : acc.risk_tier === 'High'
                  ? 'bg-risk-high'
                  : acc.risk_tier === 'Moderate'
                  ? 'bg-risk-moderate'
                  : 'bg-[#7e22ce]';
              return (
                <tr
                  key={acc.id}
                  onClick={() => onSelectAccount(acc.id)}
                  className="hover:bg-subtle/45 cursor-pointer transition-colors"
                >
                  <td className="py-3 px-5">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-9 w-9 rounded-xl border border-border bg-[#e6efe9] dark:bg-[#38215c] text-[#0f2a20] dark:text-[#e9d5ff] font-metric text-xs font-bold flex items-center justify-center shrink-0">
                        {(acc.company_name || 'AC').slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="font-display font-semibold text-ink truncate">
                          {acc.company_name}
                        </div>
                        <div className="font-metric text-[11px] text-muted truncate">
                          {acc.customer_id}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-medium text-ink">
                      {acc.profile?.contract_type || 'One-Year'}
                    </div>
                    <div className="font-metric text-[11px] text-muted">
                      {formatCompactCurrency(acc.monthly_charges)}/mo
                    </div>
                  </td>
                  <td className="py-3 px-3 font-metric font-bold text-ink tabular-nums whitespace-nowrap">
                    {formatCompactCurrency(acc.revenue_at_risk)}
                  </td>
                  <td className="py-3 px-3 min-w-[120px]">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-subtle overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${Math.min(100, Math.max(6, probPct))}%` }}
                        />
                      </div>
                      <span className="font-metric text-xs font-semibold tabular-nums text-ink">
                        {probPct}%
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <RiskBadge tier={acc.risk_tier} />
                  </td>
                  <td
                    className="py-3 px-5 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSimulateAccount(acc.profile)}
                        className="rounded-lg border border-border bg-surface px-2.5 py-1 font-metric text-[11px] font-semibold text-secondary hover:border-[#8a3ffc] hover:text-ink"
                      >
                        What-If
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectAccount(acc.id)}
                        className="rounded-lg bg-[#0f2a20] px-2.5 py-1 font-metric text-[11px] font-semibold text-[#faf6f0] hover:brightness-110 inline-flex items-center gap-1"
                      >
                        SHAP
                        <ArrowUpRight className="h-3 w-3 text-[#b57cff]" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/* ==========================================================================
   4. SHADCNSPACE SALESBYCOUNTRYWIDGET-INSPIRED RANKED COHORT/SEGMENT LIST (4 COLS)
   ========================================================================== */
export function ShadcnSegmentRankWidget({
  analytics,
  activeSegment,
  activePlan,
  onSelectSegment,
  onSelectPlan,
}: {
  analytics: PortfolioAnalytics;
  activeSegment: string;
  activePlan: string;
  onSelectSegment: (segment: 'Enterprise' | 'Mid-Market' | 'SMB') => void;
  onSelectPlan: (plan: 'Month-to-Month' | 'One-Year' | 'Two-Year') => void;
}) {
  const [mode, setMode] = useState<'segment' | 'contract'>('segment');
  const hasAccounts = analytics.totalAccounts > 0;
  const totalArr = Math.max(1, analytics.totalARR);

  const contractBreakdown = useMemo(() => {
    const terms: Array<'Month-to-Month' | 'One-Year' | 'Two-Year'> = [
      'Month-to-Month',
      'One-Year',
      'Two-Year',
    ];
    return terms.map((plan) => {
      let count = 0;
      let weightedSum = 0;
      for (const row of analytics.cohortMatrix) {
        const c = row.contracts[plan];
        if (c && c.count > 0) {
          count += c.count;
          weightedSum += c.avgRisk * c.count;
        }
      }
      return {
        plan,
        count,
        avgRisk: count > 0 ? weightedSum / count : 0,
      };
    });
  }, [analytics.cohortMatrix]);

  return (
    <Card className="h-full flex flex-col justify-between">
      <CardHeader className="pb-3">
        <div>
          <CardTitle>
            {mode === 'segment' ? 'Exposure by Segment' : 'Exposure by Contract'}
          </CardTitle>
          <CardDescription>
            {hasAccounts ? 'Click any row to cross-filter' : 'Reference benchmark tiers'}
          </CardDescription>
        </div>
        <div className="inline-flex rounded-xl border border-border bg-subtle/70 p-0.5 font-metric text-[10.5px]">
          <button
            type="button"
            onClick={() => setMode('segment')}
            className={`rounded-lg px-2 py-1 font-semibold transition-colors ${
              mode === 'segment' ? 'bg-surface text-ink shadow-subtle' : 'text-muted hover:text-ink'
            }`}
          >
            Segment
          </button>
          <button
            type="button"
            onClick={() => setMode('contract')}
            className={`rounded-lg px-2 py-1 font-semibold transition-colors ${
              mode === 'contract'
                ? 'bg-surface text-ink shadow-subtle'
                : 'text-muted hover:text-ink'
            }`}
          >
            Contract
          </button>
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5 flex-1 flex flex-col justify-center">
        {mode === 'segment'
          ? analytics.segmentBreakdown.map((seg) => {
              const isSelected = activeSegment === seg.segment;
              const sharePct = hasAccounts ? Math.round(((seg.mrr * 12) / totalArr) * 100) : 0;
              return (
                <button
                  key={seg.segment}
                  type="button"
                  onClick={() => onSelectSegment(seg.segment)}
                  className={`w-full rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-all ${
                    isSelected
                      ? 'border-[#8a3ffc] bg-[#f3e8ff]/55 dark:bg-[#38215c]/60'
                      : 'border-border bg-surface hover:border-[#0f2a20]/40 hover:translate-x-0.5'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-full border border-border bg-subtle/70 flex items-center justify-center text-[#7e22ce] dark:text-[#b57cff] shrink-0">
                      <Building2 className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="font-display text-sm font-semibold text-ink truncate">
                        {seg.segment}
                      </div>
                      <div className="font-metric text-[11px] text-muted truncate">
                        {hasAccounts
                          ? `${seg.count} accts · ${formatPercent(seg.avgRisk, 0)} risk`
                          : 'Awaiting CSV upload'}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <div className="font-display text-sm font-bold text-ink tabular-nums">
                      {hasAccounts ? formatCompactCurrency(seg.arrAtRisk) : '—'}
                    </div>
                    <Badge tone={sharePct >= 40 ? 'amethyst' : 'neutral'}>{sharePct}% ARR</Badge>
                  </div>
                </button>
              );
            })
          : contractBreakdown.map((p) => {
              const isSelected = activePlan === p.plan;
              return (
                <button
                  key={p.plan}
                  type="button"
                  onClick={() => onSelectPlan(p.plan)}
                  className={`w-full rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-all ${
                    isSelected
                      ? 'border-[#8a3ffc] bg-[#f3e8ff]/55 dark:bg-[#38215c]/60'
                      : 'border-border bg-surface hover:border-[#0f2a20]/40 hover:translate-x-0.5'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-full border border-border bg-subtle/70 flex items-center justify-center text-[#0f2a20] dark:text-[#b57cff] shrink-0">
                      <AlertTriangle className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="font-display text-sm font-semibold text-ink truncate">
                        {p.plan}
                      </div>
                      <div className="font-metric text-[11px] text-muted truncate">
                        {hasAccounts ? `${p.count} accounts` : 'KM cohort lane'}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <div className="font-display text-sm font-bold text-ink tabular-nums">
                      {hasAccounts ? formatPercent(p.avgRisk, 1) : '—'}
                    </div>
                    <Badge tone={p.avgRisk >= 45 ? 'critical' : 'accent'}>Risk</Badge>
                  </div>
                </button>
              );
            })}
      </CardContent>
    </Card>
  );
}
