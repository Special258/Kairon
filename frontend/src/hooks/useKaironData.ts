import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteAccountFromDb,
  fetchAccountsFromDb,
  fetchDatasetSummary,
  fetchHealth,
  fetchModelMetrics,
  fetchNotesFromDb,
  fetchPredictionHistory,
  fetchWorkflowsFromDb,
  fetchWorkspaceFromDb,
  predictCustomer,
  saveAccountToDb,
  saveNoteToDb,
  saveWorkflowToDb,
  saveWorkspaceToDb,
  triggerModelRetrain,
  uploadBatchCSV,
} from '../services/api';
import { ScoredAccountRecord } from '../services/userData';
import { CustomerProfile } from '../types';
import { getSegmentFromMrr } from '../utils/formatters';

export type DashboardView =
  | 'overview'
  | 'accounts'
  | 'scorer'
  | 'batch'
  | 'workflows'
  | 'model'
  | 'settings';

export type DateRangeFilter = 'all' | '7d' | '30d' | '90d';
export type SegmentFilter = 'all' | 'Enterprise' | 'Mid-Market' | 'SMB';
export type PlanFilter = 'all' | 'Month-to-Month' | 'One-Year' | 'Two-Year';
export type RiskFilter = 'all' | 'Low' | 'Moderate' | 'High' | 'Critical';

export interface DashboardFilters {
  dateRange: DateRangeFilter;
  segment: SegmentFilter;
  plan: PlanFilter;
  risk: RiskFilter;
  q: string;
}

const VALID_VIEWS: DashboardView[] = [
  'overview',
  'accounts',
  'scorer',
  'batch',
  'workflows',
  'model',
  'settings',
];

function readUrlState(): { view: DashboardView; filters: DashboardFilters } {
  const params = new URLSearchParams(window.location.search);
  const rawView = params.get('view') as DashboardView | null;
  const view: DashboardView = rawView && VALID_VIEWS.includes(rawView) ? rawView : 'overview';

  const rangeParam = params.get('range');
  const dateRange: DateRangeFilter =
    rangeParam === '7d' || rangeParam === '30d' || rangeParam === '90d' ? rangeParam : 'all';

  const segParam = params.get('segment');
  const segment: SegmentFilter =
    segParam === 'Enterprise' || segParam === 'Mid-Market' || segParam === 'SMB'
      ? segParam
      : 'all';

  const planParam = params.get('plan');
  const plan: PlanFilter =
    planParam === 'Month-to-Month' || planParam === 'One-Year' || planParam === 'Two-Year'
      ? planParam
      : 'all';

  const riskParam = params.get('risk');
  const risk: RiskFilter =
    riskParam === 'Low' ||
    riskParam === 'Moderate' ||
    riskParam === 'High' ||
    riskParam === 'Critical'
      ? riskParam
      : 'all';

  const q = params.get('q') || '';
  return { view, filters: { dateRange, segment, plan, risk, q } };
}

export function useDashboardUrlState() {
  const [state, setState] = useState(readUrlState);

  useEffect(() => {
    const onPop = () => setState(readUrlState());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const syncUrl = useCallback((nextView: DashboardView, nextFilters: DashboardFilters) => {
    const params = new URLSearchParams();
    if (nextView !== 'overview') params.set('view', nextView);
    if (nextFilters.dateRange !== 'all') params.set('range', nextFilters.dateRange);
    if (nextFilters.segment !== 'all') params.set('segment', nextFilters.segment);
    if (nextFilters.plan !== 'all') params.set('plan', nextFilters.plan);
    if (nextFilters.risk !== 'all') params.set('risk', nextFilters.risk);
    if (nextFilters.q.trim()) params.set('q', nextFilters.q.trim());

    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, []);

  const setView = useCallback(
    (nextView: DashboardView) => {
      setState((prev) => {
        syncUrl(nextView, prev.filters);
        return { ...prev, view: nextView };
      });
    },
    [syncUrl]
  );

  const setFilters = useCallback(
    (updater: Partial<DashboardFilters> | ((prev: DashboardFilters) => DashboardFilters)) => {
      setState((prev) => {
        const nextFilters =
          typeof updater === 'function' ? updater(prev.filters) : { ...prev.filters, ...updater };
        syncUrl(prev.view, nextFilters);
        return { ...prev, filters: nextFilters };
      });
    },
    [syncUrl]
  );

  const resetFilters = useCallback(() => {
    const empty: DashboardFilters = {
      dateRange: 'all',
      segment: 'all',
      plan: 'all',
      risk: 'all',
      q: '',
    };
    setState((prev) => {
      syncUrl(prev.view, empty);
      return { ...prev, filters: empty };
    });
  }, [syncUrl]);

  return {
    view: state.view,
    filters: state.filters,
    setView,
    setFilters,
    resetFilters,
  };
}

export function normalizeAccountRecord(raw: any): ScoredAccountRecord {
  const mrr = Number(raw?.monthly_charges) || 0;
  const prob = Number(raw?.churn_probability) || 0;
  const profile: CustomerProfile = {
    customer_id: String(raw?.customer_id || raw?.profile?.customer_id || ''),
    company_name: String(raw?.company_name || raw?.profile?.company_name || 'Unnamed Account'),
    tenure_months: Number(raw?.profile?.tenure_months ?? 12),
    monthly_charges: mrr,
    contract_type: raw?.profile?.contract_type || 'One-Year',
    payment_method: raw?.profile?.payment_method || 'Credit Card',
    support_tickets_90d: Number(raw?.profile?.support_tickets_90d ?? 1),
    feature_adoption_rate: Number(raw?.profile?.feature_adoption_rate ?? 65),
    late_payments_count: Number(raw?.profile?.late_payments_count ?? 0),
    nps_score: Number(raw?.profile?.nps_score ?? 8),
    has_tech_support: Boolean(raw?.profile?.has_tech_support ?? true),
    usage_trend_pct: Number(raw?.profile?.usage_trend_pct ?? 0),
  };

  return {
    id: String(raw?.id || `acc-${raw?.customer_id || Date.now()}`),
    customer_id: profile.customer_id || String(raw?.id || ''),
    company_name: profile.company_name || 'Unnamed Account',
    monthly_charges: mrr,
    churn_probability: prob,
    risk_tier:
      raw?.risk_tier === 'Critical' ||
      raw?.risk_tier === 'High' ||
      raw?.risk_tier === 'Moderate' ||
      raw?.risk_tier === 'Low'
        ? raw.risk_tier
        : prob >= 75
        ? 'Critical'
        : prob >= 50
        ? 'High'
        : prob >= 25
        ? 'Moderate'
        : 'Low',
    risk_color: String(raw?.risk_color || ''),
    revenue_at_risk: Number(raw?.revenue_at_risk ?? mrr * 12 * (prob / 100)),
    estimated_clv: Number(raw?.estimated_clv ?? mrr * 24),
    profile,
    created_at: String(raw?.created_at || new Date().toISOString()),
  };
}

export function deriveAccountKeyDrivers(acc: ScoredAccountRecord): string[] {
  const p = acc.profile || {};
  const chips: string[] = [];
  if (p.contract_type === 'Month-to-Month') chips.push('Month-to-Month');
  if (Number(p.support_tickets_90d) >= 4) chips.push(`${p.support_tickets_90d} support tickets`);
  if (Number(p.nps_score) <= 5) chips.push(`NPS ${p.nps_score}/10`);
  if (Number(p.feature_adoption_rate) < 45) chips.push(`Low adoption (${p.feature_adoption_rate}%)`);
  if (Number(p.usage_trend_pct) < -5) chips.push(`Usage ${p.usage_trend_pct}%`);
  if (Number(p.late_payments_count) >= 1) chips.push(`${p.late_payments_count} late pay`);
  if (Number(p.tenure_months) <= 6) chips.push(`New (${p.tenure_months}m tenure)`);

  if (chips.length === 0) {
    if (acc.risk_tier === 'Low') {
      if (p.contract_type === 'Two-Year' || p.contract_type === 'One-Year') {
        chips.push(p.contract_type);
      }
      if (Number(p.nps_score) >= 8) chips.push(`NPS ${p.nps_score}/10`);
    } else {
      chips.push(p.contract_type || 'Active contract');
    }
  }
  return chips.slice(0, 3);
}

export function filterAccounts(
  accounts: ScoredAccountRecord[],
  filters: DashboardFilters
): ScoredAccountRecord[] {
  const nowMs = Date.now();
  const rangeMs =
    filters.dateRange === '7d'
      ? 7 * 86400_000
      : filters.dateRange === '30d'
      ? 30 * 86400_000
      : filters.dateRange === '90d'
      ? 90 * 86400_000
      : null;

  const qLower = filters.q.trim().toLowerCase();

  return accounts.filter((acc) => {
    if (rangeMs !== null && acc.created_at) {
      const ts = Date.parse(acc.created_at);
      if (!Number.isNaN(ts) && nowMs - ts > rangeMs) return false;
    }

    if (filters.segment !== 'all' && getSegmentFromMrr(acc.monthly_charges) !== filters.segment) {
      return false;
    }

    const contract = acc.profile?.contract_type || 'One-Year';
    if (filters.plan !== 'all' && contract !== filters.plan) {
      return false;
    }

    if (filters.risk !== 'all' && acc.risk_tier !== filters.risk) {
      return false;
    }

    if (qLower) {
      const haystack = `${acc.company_name} ${acc.customer_id} ${contract} ${acc.risk_tier}`.toLowerCase();
      if (!haystack.includes(qLower)) return false;
    }

    return true;
  });
}

export interface PortfolioAnalytics {
  totalAccounts: number;
  totalMRR: number;
  totalARR: number;
  totalRevenueAtRisk: number;
  weightedChurnPct: number;
  avgChurnPct: number;
  highCriticalCount: number;
  riskCounts: Record<'Low' | 'Moderate' | 'High' | 'Critical', number>;
  riskMrr: Record<'Low' | 'Moderate' | 'High' | 'Critical', number>;
  cohortMatrix: Array<{
    tenureBucket: string;
    contracts: Record<'Month-to-Month' | 'One-Year' | 'Two-Year', { count: number; avgRisk: number }>;
  }>;
  segmentBreakdown: Array<{
    segment: 'Enterprise' | 'Mid-Market' | 'SMB';
    count: number;
    mrr: number;
    arrAtRisk: number;
    avgRisk: number;
  }>;
  futureForecast: {
    retainedArr3m: number;
    retainedArr6m: number;
    retainedArr12m: number;
    projectedLoss12m: number;
    recoverableArrWithPlaybooks: number;
    projectedNetRetentionPct: number;
  };
  trendPoints: Array<{ label: string; avgRisk: number; atRiskCount: number }>;
}

export function computePortfolioAnalytics(accounts: ScoredAccountRecord[]): PortfolioAnalytics {
  const totalAccounts = accounts.length;
  let totalMRR = 0;
  let totalRevenueAtRisk = 0;
  let sumProb = 0;
  let weightedNum = 0;

  const riskCounts: PortfolioAnalytics['riskCounts'] = {
    Low: 0,
    Moderate: 0,
    High: 0,
    Critical: 0,
  };
  const riskMrr: PortfolioAnalytics['riskMrr'] = {
    Low: 0,
    Moderate: 0,
    High: 0,
    Critical: 0,
  };

  for (const acc of accounts) {
    totalMRR += acc.monthly_charges;
    totalRevenueAtRisk += acc.revenue_at_risk;
    sumProb += acc.churn_probability;
    weightedNum += acc.monthly_charges * acc.churn_probability;
    riskCounts[acc.risk_tier] = (riskCounts[acc.risk_tier] || 0) + 1;
    riskMrr[acc.risk_tier] = (riskMrr[acc.risk_tier] || 0) + acc.monthly_charges;
  }

  const totalARR = totalMRR * 12;
  const avgChurnPct = totalAccounts > 0 ? sumProb / totalAccounts : 0;
  const weightedChurnPct = totalMRR > 0 ? weightedNum / totalMRR : avgChurnPct;
  const highCriticalCount = riskCounts.High + riskCounts.Critical;

  const tenureDefs = [
    { label: '0–6m', test: (t: number) => t <= 6 },
    { label: '7–12m', test: (t: number) => t >= 7 && t <= 12 },
    { label: '13–24m', test: (t: number) => t >= 13 && t <= 24 },
    { label: '25m+', test: (t: number) => t >= 25 },
  ];
  const contractTypes: Array<'Month-to-Month' | 'One-Year' | 'Two-Year'> = [
    'Month-to-Month',
    'One-Year',
    'Two-Year',
  ];

  const cohortMatrix = tenureDefs.map((tb) => {
    const contracts = {} as Record<
      'Month-to-Month' | 'One-Year' | 'Two-Year',
      { count: number; avgRisk: number }
    >;
    for (const c of contractTypes) {
      const slice = accounts.filter(
        (a) => tb.test(Number(a.profile?.tenure_months ?? 12)) && (a.profile?.contract_type || 'One-Year') === c
      );
      const count = slice.length;
      const avgRisk =
        count > 0 ? slice.reduce((s, a) => s + a.churn_probability, 0) / count : 0;
      contracts[c] = { count, avgRisk };
    }
    return { tenureBucket: tb.label, contracts };
  });

  const segmentList: Array<'Enterprise' | 'Mid-Market' | 'SMB'> = ['Enterprise', 'Mid-Market', 'SMB'];
  const segmentBreakdown = segmentList.map((segment) => {
    const slice = accounts.filter((a) => getSegmentFromMrr(a.monthly_charges) === segment);
    const count = slice.length;
    const mrr = slice.reduce((s, a) => s + a.monthly_charges, 0);
    const arrAtRisk = slice.reduce((s, a) => s + a.revenue_at_risk, 0);
    const avgRisk = count > 0 ? slice.reduce((s, a) => s + a.churn_probability, 0) / count : 0;
    return { segment, count, mrr, arrAtRisk, avgRisk };
  });

  // Forward-looking retention & playbook recovery horizon strictly from uploaded records
  let retainedArr3m = 0;
  let retainedArr6m = 0;
  let recoverableArrWithPlaybooks = 0;
  for (const acc of accounts) {
    const pFrac = Math.min(1, Math.max(0, acc.churn_probability / 100));
    retainedArr3m += acc.monthly_charges * 3 * (1 - pFrac * 0.25);
    retainedArr6m += acc.monthly_charges * 6 * (1 - pFrac * 0.5);
    const reductionFactor = acc.profile?.contract_type === 'Month-to-Month' ? 0.22 : 0.16;
    recoverableArrWithPlaybooks += acc.revenue_at_risk * reductionFactor;
  }
  const retainedArr12m = Math.max(0, totalARR - totalRevenueAtRisk);
  const projectedNetRetentionPct = totalARR > 0 ? (retainedArr12m / totalARR) * 100 : 0;
  const futureForecast = {
    retainedArr3m,
    retainedArr6m,
    retainedArr12m,
    projectedLoss12m: totalRevenueAtRisk,
    recoverableArrWithPlaybooks,
    projectedNetRetentionPct,
  };

  // Group accounts chronologically (or in scored order) into up to 6 trend buckets
  const sortedByDate = [...accounts].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
  );
  const trendPoints: PortfolioAnalytics['trendPoints'] = [];
  if (sortedByDate.length > 0) {
    const buckets = Math.min(6, sortedByDate.length);
    const size = Math.ceil(sortedByDate.length / buckets);
    for (let i = 0; i < buckets; i++) {
      const chunk = sortedByDate.slice(i * size, (i + 1) * size);
      if (chunk.length === 0) continue;
      const avgRisk = chunk.reduce((s, a) => s + a.churn_probability, 0) / chunk.length;
      const atRiskCount = chunk.filter(
        (a) => a.risk_tier === 'High' || a.risk_tier === 'Critical'
      ).length;
      trendPoints.push({
        label: `W${i + 1}`,
        avgRisk,
        atRiskCount,
      });
    }
  }

  return {
    totalAccounts,
    totalMRR,
    totalARR,
    totalRevenueAtRisk,
    weightedChurnPct,
    avgChurnPct,
    highCriticalCount,
    riskCounts,
    riskMrr,
    cohortMatrix,
    segmentBreakdown,
    futureForecast,
    trendPoints,
  };
}

export function useAccountsQuery(enabled: boolean) {
  return useQuery({
    queryKey: ['accounts'],
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const raw = await fetchAccountsFromDb();
      return (Array.isArray(raw) ? raw : []).map(normalizeAccountRecord);
    },
  });
}

export function useModelMetricsQuery(enabled: boolean) {
  return useQuery({
    queryKey: ['modelMetrics'],
    enabled,
    staleTime: 120_000,
    queryFn: fetchModelMetrics,
  });
}

export function useDatasetSummaryQuery(enabled: boolean) {
  return useQuery({
    queryKey: ['datasetSummary'],
    enabled,
    staleTime: 120_000,
    queryFn: fetchDatasetSummary,
  });
}

export function useHealthQuery() {
  return useQuery({
    queryKey: ['health'],
    staleTime: 60_000,
    queryFn: fetchHealth,
  });
}

export function useWorkspaceNameQuery(enabled: boolean) {
  return useQuery({
    queryKey: ['workspaceName'],
    enabled,
    staleTime: 120_000,
    queryFn: fetchWorkspaceFromDb,
  });
}

export function useAccountNotesQuery(accountId: string | null) {
  return useQuery({
    queryKey: ['accountNotes', accountId],
    enabled: Boolean(accountId),
    queryFn: () => (accountId ? fetchNotesFromDb(accountId) : Promise.resolve([])),
  });
}

export function useAddAccountNoteMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      accountId,
      note,
      authorName,
    }: {
      accountId: string;
      note: string;
      authorName: string;
    }) => {
      await saveNoteToDb(accountId, {
        id: `note-${Date.now()}`,
        note,
        author_name: authorName,
        created_at: new Date().toISOString(),
      });
    },
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ['accountNotes', vars.accountId] });
    },
  });
}

export function useScoreAndSaveMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      profile,
      persist,
    }: {
      profile: CustomerProfile;
      persist?: boolean;
    }) => {
      const prediction = await predictCustomer(profile);
      if (persist) {
        const cid =
          profile.customer_id?.trim() ||
          `ACC-${Math.floor(100 + Math.random() * 899)}`;
        await saveAccountToDb({
          id: `acc-${cid}-${Date.now()}`,
          customer_id: cid,
          company_name: profile.company_name?.trim() || cid,
          monthly_charges: profile.monthly_charges,
          churn_probability: prediction.churn_probability,
          risk_tier: prediction.risk_tier,
          risk_color: prediction.risk_color,
          revenue_at_risk: prediction.revenue_at_risk,
          estimated_clv: prediction.estimated_clv,
          profile,
        });
      }
      return prediction;
    },
    onSuccess: (_data, vars) => {
      if (vars.persist) {
        void qc.invalidateQueries({ queryKey: ['accounts'] });
      }
    },
  });
}

export function useDeleteAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (accountId: string) => {
      await deleteAccountFromDb(accountId);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['accounts'] });
    },
  });
}

export function useBatchUploadMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => uploadBatchCSV(file),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['predictionHistory'] });
    },
  });
}

export function useUpdateWorkspaceNameMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (workspaceName: string) => saveWorkspaceToDb(workspaceName),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['workspaceName'] });
    },
  });
}

export function useRetrainModelMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => triggerModelRetrain(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['modelMetrics'] });
      void qc.invalidateQueries({ queryKey: ['health'] });
    },
  });
}

export type WorkflowStatus = 'Suggested' | 'In progress' | 'Done';

export interface RetentionWorkflowEntry {
  accountId: string;
  status: WorkflowStatus;
  owner: string;
  actionTitle: string;
  outcome: string;
  updatedAt: string;
}

export function usePredictionHistoryQuery(enabled: boolean, limit = 15) {
  return useQuery({
    queryKey: ['predictionHistory', limit],
    enabled,
    staleTime: 30_000,
    queryFn: () => fetchPredictionHistory(limit),
  });
}

export function useRetentionWorkflows(accounts: ScoredAccountRecord[], defaultOwner: string) {
  const qc = useQueryClient();
  const storageKey = 'kairon_retention_workflows_v1';

  const workflowsQuery = useQuery({
    queryKey: ['workflows'],
    staleTime: 30_000,
    queryFn: fetchWorkflowsFromDb,
  });

  const [localFallback, setLocalFallback] = useState<Record<string, RetentionWorkflowEntry>>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const overrides: Record<string, RetentionWorkflowEntry> = useMemo(
    () => ({ ...localFallback, ...(workflowsQuery.data || {}) }),
    [localFallback, workflowsQuery.data]
  );

  const updateWorkflow = useCallback(
    (
      accountId: string,
      patch: Partial<Omit<RetentionWorkflowEntry, 'accountId'>>
    ) => {
      const existing = overrides[accountId] || {
        accountId,
        status: 'Suggested' as WorkflowStatus,
        owner: defaultOwner || 'CSM Lead',
        actionTitle: 'Executive retention check-in & contract review',
        outcome: '',
        updatedAt: new Date().toISOString(),
      };
      const merged: RetentionWorkflowEntry = {
        ...existing,
        ...patch,
        updatedAt: new Date().toISOString(),
      };

      setLocalFallback((prev) => {
        const next = { ...prev, [accountId]: merged };
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {}
        return next;
      });

      qc.setQueryData(['workflows'], (prev: Record<string, any> | undefined) => ({
        ...(prev || {}),
        [accountId]: merged,
      }));

      void saveWorkflowToDb(accountId, {
        status: merged.status,
        owner: merged.owner,
        actionTitle: merged.actionTitle,
        outcome: merged.outcome,
      }).then(() => {
        void qc.invalidateQueries({ queryKey: ['workflows'] });
      }).catch(() => {});
    },
    [defaultOwner, overrides, qc]
  );

  const items = useMemo(() => {
    return accounts
      .filter(
        (acc) =>
          acc.risk_tier === 'Critical' ||
          acc.risk_tier === 'High' ||
          Boolean(overrides[acc.id])
      )
      .map((acc) => {
        const entry = overrides[acc.id];
        const drivers = deriveAccountKeyDrivers(acc);
        const defaultAction =
          acc.profile?.contract_type === 'Month-to-Month'
            ? 'Propose annual commitment incentive'
            : Number(acc.profile?.support_tickets_90d) >= 3
            ? 'Escalate support queue & assign TAM'
            : 'Executive QBR & adoption workshop';

        return {
          account: acc,
          status: (entry?.status || 'Suggested') as WorkflowStatus,
          owner: entry?.owner || defaultOwner || 'Unassigned',
          actionTitle: entry?.actionTitle || defaultAction,
          outcome: entry?.outcome || '',
          drivers,
          updatedAt: entry?.updatedAt || acc.created_at,
        };
      })
      .sort((a, b) => b.account.revenue_at_risk - a.account.revenue_at_risk);
  }, [accounts, overrides, defaultOwner]);

  return { items, updateWorkflow };
}
