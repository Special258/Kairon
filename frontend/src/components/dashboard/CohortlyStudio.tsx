import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { PlanFilter, PortfolioAnalytics } from '../../hooks/useKaironData';
import { fetchSurvivalCurves } from '../../services/api';
import { ScoredAccountRecord } from '../../services/userData';
import { CustomerProfile, SurvivalCurvesResponse } from '../../types';
import { formatCompactCurrency, formatPercent } from '../../utils/formatters';
import { Button } from '../ui';
import { SurvivalRiver, WorkspaceActivationStepper } from '../atlas';

type ContractTerm = 'Month-to-Month' | 'One-Year' | 'Two-Year';

const CONTRACT_TERMS: ContractTerm[] = ['Month-to-Month', 'One-Year', 'Two-Year'];

export interface CohortlyStudioProps {
  analytics: PortfolioAnalytics;
  accounts: ScoredAccountRecord[];
  activePlan: PlanFilter;
  onSelectPlan: (plan: ContractTerm) => void;
  onUploadCsv: () => void;
  onDownloadTemplate: () => void;
  onScoreSingle: (profile?: CustomerProfile) => void;
  onOpenSurvivalLens: () => void;
  onOpenLedgerLens: () => void;
}

export function CohortlyStudio({
  analytics,
  accounts,
  activePlan,
  onSelectPlan,
  onUploadCsv,
  onDownloadTemplate,
  onScoreSingle,
  onOpenSurvivalLens,
  onOpenLedgerLens,
}: CohortlyStudioProps) {
  const [survival, setSurvival] = useState<SurvivalCurvesResponse | null>(null);
  const [selectedContract, setSelectedContract] = useState<ContractTerm>('Month-to-Month');
  const [selectedTenure, setSelectedTenure] = useState<string>('0–6m');

  useEffect(() => {
    let cancelled = false;
    void fetchSurvivalCurves()
      .then((res) => {
        if (!cancelled) setSurvival(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [analytics.totalAccounts]);

  const hasLiveAccounts = analytics.totalAccounts > 0;

  // Compute live contract cohort summaries from user's uploaded accounts
  const livePlanSummaries = useMemo(() => {
    return CONTRACT_TERMS.map((term) => {
      const slice = accounts.filter((a) => (a.profile?.contract_type || 'One-Year') === term);
      const count = slice.length;
      const arr = slice.reduce((s, a) => s + a.monthly_charges * 12, 0);
      const arrAtRisk = slice.reduce((s, a) => s + a.revenue_at_risk, 0);
      const avgRisk = count > 0 ? slice.reduce((s, a) => s + a.churn_probability, 0) / count : 0;
      const kmSeg = survival?.segments.find((s) => s.segment === term);
      return {
        term,
        count,
        arr,
        arrAtRisk,
        avgRisk,
        survival12m: kmSeg?.survival_12m_pct ?? null,
        survival24m: kmSeg?.survival_24m_pct ?? null,
        medianMonths: kmSeg?.median_survival_months ?? null,
        sampleProfile: slice[0]?.profile,
      };
    });
  }, [accounts, survival]);

  // Keep selected contract valid & informative
  const activeSummary =
    livePlanSummaries.find((p) => p.term === selectedContract) || livePlanSummaries[0];

  const matrixCell = useMemo(() => {
    const row = analytics.cohortMatrix.find((r) => r.tenureBucket === selectedTenure);
    return row ? row.contracts[selectedContract] : null;
  }, [analytics.cohortMatrix, selectedTenure, selectedContract]);

  function getCohortTone(riskPct: number, hasData: boolean) {
    if (!hasData) {
      return {
        card: 'border-[#ded0bc] bg-[#fdfaf5]/85 text-[#72688e]',
        pill: 'bg-[#ede3d3] text-[#264236]',
        bar: '#72688e',
      };
    }
    if (riskPct >= 55) {
      return {
        card: 'border-[#8a3ffc]/40 bg-[#f3e8ff]/75 text-[#581c87]',
        pill: 'bg-[#8a3ffc] text-[#faf6f0]',
        bar: '#8a3ffc',
      };
    }
    if (riskPct >= 30) {
      return {
        card: 'border-[#0f2a20]/35 bg-[#ede3d3] text-[#10241b]',
        pill: 'bg-[#0f2a20] text-[#faf6f0]',
        bar: '#0f2a20',
      };
    }
    return {
      card: 'border-[#0f2a20]/25 bg-[#e6efe9]/80 text-[#0f2a20]',
      pill: 'bg-[#0f2a20]/15 text-[#0f2a20]',
      bar: '#1f5a43',
    };
  }

  return (
    <section
      id="kairon-cohortly-studio"
      className="relative overflow-hidden rounded-[26px] border-2 border-[#0f2a20] bg-gradient-to-br from-[#faf6f0] via-[#f4ede2] to-[#eae0cf] dark:from-[#2d2546] dark:via-[#06130e] dark:to-[#1d1730] p-5 sm:p-7 shadow-card space-y-6"
      aria-label="Cohortly Intelligence Studio"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#0f2a20]/15 pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#8a3ffc]" />
            <span className="font-metric text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#7e22ce] dark:text-[#b57cff]">
              COHORTLY · RETHOUGHT COHORT INTELLIGENCE
            </span>
            <span className="font-metric text-[10px] rounded-full border border-[#1f5a43]/40 bg-[#0f2a20] px-2.5 py-0.5 font-semibold text-[#faf6f0]">
              {hasLiveAccounts
                ? `LIVE PORTFOLIO (${analytics.totalAccounts} ACCTS)`
                : `REF BASELINE (${survival ? survival.reference_rows.toLocaleString() : '7,043'} TELCO COHORTS)`}
            </span>
          </div>
          <h3 className="font-editorial text-xl sm:text-2xl font-bold text-[#10241b] dark:text-[#faf6f0]">
            Cohort Retention Matrix &amp;{' '}
            <span className="italic text-[#7e22ce] dark:text-[#b57cff]">
              Survival Spotlight
            </span>
          </h3>
          <p className="text-[13px] text-[#264236] dark:text-[#efe3d4]">
            {hasLiveAccounts
              ? 'Click any contract lane or tenure cell below to filter your workspace and inspect KM survival uplift.'
              : 'Exploring calibrated reference cohorts right now. Upload your business CSV to replace reference baselines with your live customer cohorts.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenSurvivalLens}
            className="rounded-full"
          >
            Full KM Curves
          </Button>
          {hasLiveAccounts && (
            <Button
              variant="primary"
              size="sm"
              onClick={onOpenLedgerLens}
              rightIcon={<ArrowUpRight className="h-3.5 w-3.5" />}
              className="rounded-full"
            >
              Inspect Cohort Ledger
            </Button>
          )}
        </div>
      </div>

      {/* Main 8 / 4 Split or Retention Atlas Survival River when baseline */}
      {!hasLiveAccounts ? (
        <div className="space-y-5">
          <SurvivalRiver onSimulateWhatIf={() => onScoreSingle()} />
          <WorkspaceActivationStepper
            title="Load your customer ledger to activate live Cohortly cells"
            description="ZERO PLACEHOLDER RECORDS · READY FOR YOUR BUSINESS CSV"
            requiredFields={['monthly_charges', 'contract_type', 'tenure_months', 'support_tickets_90d', 'nps_score']}
            onUploadCsv={onUploadCsv}
            onDownloadTemplate={onDownloadTemplate}
            onScoreSingle={() => onScoreSingle()}
          />
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left 8 Columns: Interactive Contract Cohorts + Tenure Heatmap Grid */}
        <div className="lg:col-span-8 space-y-4">
          {/* 3 Contract Cohort Strip Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {livePlanSummaries.map((item) => {
              const isSelected = selectedContract === item.term;
              const isPlanFiltered = activePlan === item.term;
              const riskDisplay = hasLiveAccounts
                ? item.avgRisk
                : item.survival12m !== null
                ? Math.max(0, 100 - item.survival12m)
                : 0;

              return (
                <button
                  key={item.term}
                  type="button"
                  onClick={() => {
                    setSelectedContract(item.term);
                    if (hasLiveAccounts) onSelectPlan(item.term);
                  }}
                  className={`text-left rounded-2xl border p-4 transition-all space-y-2.5 ${
                    isSelected || isPlanFiltered
                      ? 'border-2 border-[#0f2a20] bg-white dark:bg-[#0f2a20] shadow-card -translate-y-0.5'
                      : 'border-[#ded0bc] bg-white/75 dark:bg-[#2c2447]/70 hover:border-[#8a3ffc]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-[#10241b] dark:text-[#faf6f0] truncate">
                      {item.term}
                    </span>
                    <span
                      className={`font-metric text-[10px] font-bold rounded-full px-2 py-0.5 ${
                        isSelected
                          ? 'bg-[#8a3ffc] text-[#faf6f0]'
                          : 'bg-[#ede3d3] text-[#0f2a20]'
                      }`}
                    >
                      {hasLiveAccounts
                        ? `${item.count} accts`
                        : item.survival12m !== null
                        ? `${item.survival12m.toFixed(0)}% 12M`
                        : 'KM'}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-xl font-bold text-[#10241b] dark:text-[#faf6f0] tabular-nums">
                      {hasLiveAccounts
                        ? formatCompactCurrency(item.arrAtRisk)
                        : `${riskDisplay.toFixed(1)}%`}
                    </span>
                    <span className="font-metric text-[10.5px] text-[#72688e] dark:text-[#b7d4c7]">
                      {hasLiveAccounts ? 'ARR at risk' : '12M est. attrition'}
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-[#ede3d3] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(100, Math.max(8, riskDisplay))}%`,
                        backgroundColor: isSelected ? '#8a3ffc' : '#0f2a20',
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Interactive Cohort Matrix */}
          <div className="rounded-2xl border border-[#ded0bc] bg-white/85 dark:bg-[#26203b]/90 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-metric text-[10.5px] font-bold uppercase tracking-wider text-[#0f2a20] dark:text-[#b57cff]">
                  Tenure × Contract Risk Grid (Click any cell to inspect)
                </span>
                <span className="font-metric text-[10.5px] text-[#72688e]">
                  Mean churn prob (%)
                </span>
              </div>

              <div className="space-y-2">
                {analytics.cohortMatrix.map((row) => (
                  <div
                    key={row.tenureBucket}
                    className="grid grid-cols-12 gap-2 items-center"
                  >
                    <div className="col-span-3 sm:col-span-2 font-metric text-xs font-bold text-[#10241b] dark:text-[#faf6f0]">
                      {row.tenureBucket}
                    </div>
                    <div className="col-span-9 sm:col-span-10 grid grid-cols-3 gap-2">
                      {CONTRACT_TERMS.map((term) => {
                        const cell = row.contracts[term];
                        const tone = getCohortTone(cell.avgRisk, cell.count > 0);
                        const isPicked =
                          selectedTenure === row.tenureBucket && selectedContract === term;
                        return (
                          <button
                            key={`${row.tenureBucket}-${term}`}
                            type="button"
                            onClick={() => {
                              setSelectedTenure(row.tenureBucket);
                              setSelectedContract(term);
                              if (cell.count > 0) onSelectPlan(term);
                            }}
                            className={`rounded-xl border px-3 py-2 text-left transition-all ${tone.card} ${
                              isPicked ? 'ring-2 ring-[#8a3ffc]' : 'hover:brightness-95'
                            }`}
                          >
                            {cell.count > 0 ? (
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-display text-sm font-bold tabular-nums">
                                  {formatPercent(cell.avgRisk, 0)}
                                </span>
                                <span
                                  className={`font-metric text-[9.5px] rounded-full px-1.5 py-0.5 font-semibold ${tone.pill}`}
                                >
                                  {cell.count}
                                </span>
                              </div>
                            ) : (
                              <span className="font-metric text-[11px] opacity-55">—</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
        </div>

        {/* Right 4 Columns: Velvet Slate-Plum Cohortly Spotlight Inspector */}
        <div className="lg:col-span-4 rounded-2xl border border-[#1f5a43]/60 bg-gradient-to-br from-[#352b54] via-[#2b2345] to-[#06130e] text-[#faf6f0] p-5 flex flex-col justify-between gap-4 shadow-card">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-metric text-[10px] font-bold uppercase tracking-[0.14em] text-[#e9d5ff]">
                COHORTLY SPOTLIGHT
              </span>
              <Sparkles className="h-3.5 w-3.5 text-[#b57cff]" />
            </div>

            <div>
              <div className="font-editorial text-xl font-bold text-[#faf6f0] leading-snug">
                {selectedContract} Cohort
              </div>
              <div className="font-metric text-[11px] text-[#b7d4c7] mt-0.5">
                {hasLiveAccounts
                  ? `Focus window: ${selectedTenure} tenure • ${
                      matrixCell ? `${matrixCell.count} accounts` : `${activeSummary.count} total`
                    }`
                  : 'Reference KM Greenwood survival benchmark'}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="rounded-xl border border-[#faf6f0]/15 bg-[#06130e]/75 p-3">
                <div className="font-metric text-[9.5px] uppercase text-[#b7d4c7]">
                  12M KM Survival
                </div>
                <div className="font-display text-lg font-bold text-[#faf6f0] tabular-nums mt-0.5">
                  {activeSummary.survival12m !== null
                    ? `${activeSummary.survival12m.toFixed(1)}%`
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-[#faf6f0]/15 bg-[#06130e]/75 p-3">
                <div className="font-metric text-[9.5px] uppercase text-[#b7d4c7]">
                  {hasLiveAccounts ? 'Cell Mean Risk' : '24M KM Survival'}
                </div>
                <div className="font-display text-lg font-bold text-[#e9d5ff] tabular-nums mt-0.5">
                  {hasLiveAccounts
                    ? formatPercent(
                        matrixCell && matrixCell.count > 0
                          ? matrixCell.avgRisk
                          : activeSummary.avgRisk,
                        1,
                      )
                    : activeSummary.survival24m !== null
                    ? `${activeSummary.survival24m.toFixed(1)}%`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#b57cff]/30 bg-[#261f3e]/85 p-3 text-xs text-[#e3d8c8] leading-relaxed">
              {selectedContract === 'Month-to-Month' ? (
                <span className="flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 text-[#b57cff] shrink-0 mt-0.5" />
                  <span>
                    Highest early hazard cohort. Converting Month-to-Month accounts to annual commitments yields the steepest churn reduction.
                  </span>
                </span>
              ) : (
                <span className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#b57cff] shrink-0 mt-0.5" />
                  <span>
                    Locked contract stability. Focus playbooks on usage drops and support ticket spikes flagged by Isolation Forest.
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#faf6f0]/15">
            <button
              type="button"
              onClick={() => onScoreSingle(activeSummary.sampleProfile)}
              className="w-full rounded-full bg-[#faf6f0] hover:bg-[#e9d5ff] px-4 py-2 font-display text-xs font-bold text-[#0b1e16] transition-colors flex items-center justify-center gap-1.5"
            >
              <span>Simulate {selectedContract} in What-If</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#8a3ffc]" />
            </button>
          </div>
        </div>
      </div>
      )}
    </section>
  );
}
