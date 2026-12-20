import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookmarkPlus,
  FileText,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { usePredictionHistoryQuery, useScoreAndSaveMutation } from '../../hooks/useKaironData';
import { resolveCustomerProblem, simulateWhatIf } from '../../services/api';
import { ThresholdRoiSimulatorSection } from './ThresholdRoiSimulatorSection';
import {
  AIAssistantResolution,
  CustomerProfile,
  PredictionResponse,
  WhatIfSimulationResponse,
} from '../../types';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../../utils/formatters';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  RiskBadge,
  Select,
  Tabs,
  showToast,
} from '../ui';

export const DEFAULT_SCORER_PROFILE: CustomerProfile = {
  customer_id: '',
  company_name: '',
  tenure_months: 0,
  monthly_charges: 0,
  contract_type: 'One-Year',
  payment_method: 'Credit Card',
  support_tickets_90d: 0,
  feature_adoption_rate: 0,
  late_payments_count: 0,
  nps_score: 0,
  has_tech_support: false,
  usage_trend_pct: 0,
};

export function ScorerSandboxView({
  initialProfile,
}: {
  initialProfile?: CustomerProfile | null;
}) {
  const [tab, setTab] = useState<'scorer' | 'whatif'>('scorer');
  const [profile, setProfile] = useState<CustomerProfile>(
    initialProfile || DEFAULT_SCORER_PROFILE
  );
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);

  // What-If Scenario state
  const [simulated, setSimulated] = useState<CustomerProfile>({
    ...(initialProfile || DEFAULT_SCORER_PROFILE),
  });
  const [simResult, setSimResult] = useState<WhatIfSimulationResponse | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  // Retention Brief (AI Resolution endpoint)
  const [brief, setBrief] = useState<AIAssistantResolution | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);

  const scoreMutation = useScoreAndSaveMutation();
  const historyQuery = usePredictionHistoryQuery(true, 6);

  useEffect(() => {
    if (initialProfile) {
      setProfile(initialProfile);
      setSimulated({
        ...initialProfile,
        contract_type:
          initialProfile.contract_type === 'Month-to-Month'
            ? 'One-Year'
            : initialProfile.contract_type,
        has_tech_support: true,
        feature_adoption_rate: Math.min(100, Math.max(70, initialProfile.feature_adoption_rate + 20)),
        support_tickets_90d: Math.max(0, initialProfile.support_tickets_90d - 2),
        usage_trend_pct: Math.max(8, initialProfile.usage_trend_pct + 15),
      });
    }
  }, [initialProfile]);

  async function handleRunScore(persist: boolean) {
    if (profile.monthly_charges <= 0) {
      showToast('Enter Monthly Recurring Charges (> 0) for the business record before scoring.', 'error');
      return;
    }
    try {
      const res = await scoreMutation.mutateAsync({ profile, persist });
      setPrediction(res);
      if (persist) {
        showToast(
          `Saved ${profile.company_name || profile.customer_id || 'account'} to portfolio`,
          'success'
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Scoring failed', 'error');
    }
  }

  async function handleRunSimulation() {
    if (profile.monthly_charges <= 0 || simulated.monthly_charges <= 0) {
      showToast('Enter Monthly Recurring Charges (> 0) for baseline and proposed terms.', 'error');
      return;
    }
    setSimLoading(true);
    try {
      const res = await simulateWhatIf(profile, simulated);
      setSimResult(res);
    } catch (err: any) {
      showToast(err?.message || 'Simulation failed', 'error');
    } finally {
      setSimLoading(false);
    }
  }

  async function handleGenerateBrief() {
    if (profile.monthly_charges <= 0) {
      showToast('Enter account telemetry (Monthly Recurring Charges > 0) before generating a brief.', 'error');
      return;
    }
    setBriefLoading(true);
    try {
      const res = await resolveCustomerProblem({
        problem_type: 'custom',
        custom_query: `Analyze churn risks for ${profile.company_name || 'this account'} (${profile.contract_type}, ${profile.support_tickets_90d} tickets, NPS ${profile.nps_score}, adoption ${profile.feature_adoption_rate}%)`,
        profile,
      });
      setBrief(res);
    } catch (err: any) {
      showToast(err?.message || 'Could not generate intervention brief', 'error');
    } finally {
      setBriefLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-lg font-bold text-ink">
            Risk Scorer &amp; What-If Sandbox
          </h2>
          <p className="text-[13.5px] text-secondary mt-0.5">
            Score single customer telemetry against the active scikit-learn pipeline or model contract/adoption interventions.
          </p>
        </div>

        <Tabs
          value={tab}
          onChange={(v) => setTab(v as 'scorer' | 'whatif')}
          items={[
            { id: 'scorer', label: 'Live Scorer', icon: <Activity className="h-3.5 w-3.5" /> },
            {
              id: 'whatif',
              label: 'What-If Simulator',
              icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
            },
          ]}
        />
      </div>

      {tab === 'scorer' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Form Column */}
          <Card className="lg:col-span-7">
            <CardHeader>
              <div>
                <CardTitle>Customer profile inputs</CardTitle>
                <CardDescription>
                  Values pass directly to POST /api/predict and optional SQLite portfolio save
                </CardDescription>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setProfile(DEFAULT_SCORER_PROFILE);
                  setPrediction(null);
                }}
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              >
                Reset
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Input
                  label="Company name"
                  value={profile.company_name || ''}
                  onChange={(e) => setProfile({ ...profile, company_name: e.target.value })}
                  placeholder="e.g. Northwind Logistics"
                />
                <Input
                  label="Customer ID"
                  value={profile.customer_id || ''}
                  onChange={(e) => setProfile({ ...profile, customer_id: e.target.value })}
                  placeholder="e.g. NW-409"
                />
                <Select
                  label="Contract term"
                  value={profile.contract_type}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      contract_type: e.target.value as CustomerProfile['contract_type'],
                    })
                  }
                  options={[
                    { value: 'Month-to-Month', label: 'Month-to-Month' },
                    { value: 'One-Year', label: 'One-Year' },
                    { value: 'Two-Year', label: 'Two-Year' },
                  ]}
                />
                <Select
                  label="Payment method"
                  value={profile.payment_method}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      payment_method: e.target.value as CustomerProfile['payment_method'],
                    })
                  }
                  options={[
                    { value: 'Electronic Check', label: 'Electronic Check' },
                    { value: 'Credit Card', label: 'Credit Card' },
                    { value: 'Bank Transfer', label: 'Bank Transfer' },
                    { value: 'Manual Invoice', label: 'Manual Invoice' },
                  ]}
                />
                <Input
                  label="Monthly recurring charges ($)"
                  type="number"
                  min={1}
                  value={profile.monthly_charges}
                  onChange={(e) =>
                    setProfile({ ...profile, monthly_charges: Number(e.target.value) || 0 })
                  }
                />
                <Input
                  label="Tenure (months)"
                  type="number"
                  min={0}
                  max={120}
                  value={profile.tenure_months}
                  onChange={(e) =>
                    setProfile({ ...profile, tenure_months: Number(e.target.value) || 0 })
                  }
                />
                <Input
                  label="Support tickets (90d)"
                  type="number"
                  min={0}
                  max={50}
                  value={profile.support_tickets_90d}
                  onChange={(e) =>
                    setProfile({ ...profile, support_tickets_90d: Number(e.target.value) || 0 })
                  }
                />
                <Input
                  label="Feature adoption (%)"
                  type="number"
                  min={0}
                  max={100}
                  value={profile.feature_adoption_rate}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      feature_adoption_rate: Number(e.target.value) || 0,
                    })
                  }
                />
                <Input
                  label="NPS score (0–10)"
                  type="number"
                  min={0}
                  max={10}
                  value={profile.nps_score}
                  onChange={(e) =>
                    setProfile({ ...profile, nps_score: Number(e.target.value) || 0 })
                  }
                />
                <Input
                  label="Late payments (12m)"
                  type="number"
                  min={0}
                  max={24}
                  value={profile.late_payments_count}
                  onChange={(e) =>
                    setProfile({ ...profile, late_payments_count: Number(e.target.value) || 0 })
                  }
                />
                <Input
                  label="Usage trend (%)"
                  type="number"
                  min={-100}
                  max={200}
                  value={profile.usage_trend_pct}
                  onChange={(e) =>
                    setProfile({ ...profile, usage_trend_pct: Number(e.target.value) || 0 })
                  }
                />
                <Select
                  label="Dedicated tech support"
                  value={profile.has_tech_support ? 'yes' : 'no'}
                  onChange={(e) =>
                    setProfile({ ...profile, has_tech_support: e.target.value === 'yes' })
                  }
                  options={[
                    { value: 'yes', label: 'Enabled' },
                    { value: 'no', label: 'Not included' },
                  ]}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-border">
                <Button
                  variant="secondary"
                  loading={scoreMutation.isPending}
                  onClick={() => handleRunScore(false)}
                  rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                >
                  Score risk only
                </Button>
                <Button
                  variant="primary"
                  loading={scoreMutation.isPending}
                  onClick={() => handleRunScore(true)}
                  leftIcon={<BookmarkPlus className="h-3.5 w-3.5" />}
                >
                  Score &amp; save to portfolio
                </Button>
                <Button
                  variant="ghost"
                  loading={briefLoading}
                  onClick={handleGenerateBrief}
                  leftIcon={<FileText className="h-3.5 w-3.5" />}
                >
                  Generate outreach brief
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Prediction Result Column */}
          <div className="lg:col-span-5 space-y-4">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Prediction output</CardTitle>
                  <CardDescription>
                    {prediction
                      ? `${prediction.model_name} (v${prediction.model_version})`
                      : 'Submit profile inputs to compute calibrated churn score'}
                  </CardDescription>
                </div>
                {prediction && (
                  <RiskBadge
                    tier={prediction.risk_tier}
                    probability={prediction.churn_probability}
                  />
                )}
              </CardHeader>
              <CardContent>
                {prediction ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-md border border-border bg-subtle/40 p-3">
                        <div className="text-[11px] text-muted">Annual ARR at risk</div>
                        <div className="mt-1 font-metric text-lg font-semibold text-risk-critical">
                          {formatCompactCurrency(prediction.revenue_at_risk)}
                        </div>
                      </div>
                      <div className="rounded-md border border-border bg-subtle/40 p-3">
                        <div className="text-[11px] text-muted">Estimated CLV</div>
                        <div className="mt-1 font-metric text-lg font-semibold text-ink">
                          {formatCompactCurrency(prediction.estimated_clv)}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-wider text-secondary">
                        Feature attribution
                      </div>
                      {prediction.top_drivers.slice(0, 5).map((drv) => (
                        <div
                          key={drv.feature_name}
                          className="flex items-center justify-between rounded border border-border px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="font-medium text-ink truncate">
                              {drv.display_name}
                            </div>
                            <div className="text-[11px] text-muted truncate">
                              Current: {String(drv.current_value)} • Target: {String(drv.benchmark_value)}
                            </div>
                          </div>
                          <span
                            className={`font-metric font-semibold shrink-0 ${
                              drv.impact_type === 'risk_increasing'
                                ? 'text-risk-critical'
                                : 'text-risk-low'
                            }`}
                          >
                            {drv.impact_type === 'risk_increasing' ? '+' : '-'}
                            {Math.abs(drv.impact_score).toFixed(1)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted py-6 text-center">
                    No score calculated yet. Click <strong>Score risk only</strong> or{' '}
                    <strong>Score &amp; save to portfolio</strong>.
                  </p>
                )}
              </CardContent>
            </Card>

            {(historyQuery.data || []).length > 0 && (
              <Card>
                <CardHeader className="py-3">
                  <div>
                    <CardTitle className="text-xs">Recent SQLite Predictions</CardTitle>
                    <CardDescription>Latest persisted scores from prediction_history</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="py-3 space-y-2">
                  {(historyQuery.data || []).slice(0, 4).map((h: any) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between gap-2 rounded border border-border bg-subtle/40 px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-medium text-ink truncate">
                        {h.company_name || h.customer_id || 'Account'}
                      </span>
                      <span className="font-metric text-[11px] text-secondary shrink-0">
                        {formatPercent(Number(h.churn_probability) || 0, 1)} • {h.risk_tier}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {brief && (
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>{brief.problem_title}</CardTitle>
                    <CardDescription>{brief.diagnosis_summary}</CardDescription>
                  </div>
                  <Badge tone="accent">{brief.severity}</Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="rounded-md border border-border bg-subtle/40 p-3 space-y-1">
                    <div className="font-semibold text-ink">
                      Draft email: {brief.executive_outreach_draft.subject}
                    </div>
                    <p className="text-secondary whitespace-pre-line leading-relaxed">
                      {brief.executive_outreach_draft.body}
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-7">
            <CardHeader>
              <div>
                <CardTitle>Intervention parameters</CardTitle>
                <CardDescription>
                  Compare current baseline against proposed retention levers via POST /api/simulate
                </CardDescription>
              </div>
              <Button
                variant="primary"
                size="sm"
                loading={simLoading}
                onClick={handleRunSimulation}
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Run simulation
              </Button>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Proposed contract term"
                value={simulated.contract_type}
                onChange={(e) =>
                  setSimulated({
                    ...simulated,
                    contract_type: e.target.value as CustomerProfile['contract_type'],
                  })
                }
                options={[
                  { value: 'Month-to-Month', label: 'Month-to-Month' },
                  { value: 'One-Year', label: 'One-Year' },
                  { value: 'Two-Year', label: 'Two-Year' },
                ]}
              />
              <Select
                label="Dedicated technical support"
                value={simulated.has_tech_support ? 'yes' : 'no'}
                onChange={(e) =>
                  setSimulated({ ...simulated, has_tech_support: e.target.value === 'yes' })
                }
                options={[
                  { value: 'yes', label: 'Include dedicated TAM' },
                  { value: 'no', label: 'Standard queue' },
                ]}
              />
              <Input
                label="Target feature adoption (%)"
                type="number"
                min={0}
                max={100}
                value={simulated.feature_adoption_rate}
                onChange={(e) =>
                  setSimulated({
                    ...simulated,
                    feature_adoption_rate: Number(e.target.value) || 0,
                  })
                }
              />
              <Input
                label="Proposed monthly rate ($)"
                type="number"
                min={1}
                value={simulated.monthly_charges}
                onChange={(e) =>
                  setSimulated({ ...simulated, monthly_charges: Number(e.target.value) || 0 })
                }
              />
              <Input
                label="Target 90d ticket volume"
                type="number"
                min={0}
                max={50}
                value={simulated.support_tickets_90d}
                onChange={(e) =>
                  setSimulated({
                    ...simulated,
                    support_tickets_90d: Number(e.target.value) || 0,
                  })
                }
              />
              <Input
                label="Projected usage trend (%)"
                type="number"
                min={-100}
                max={200}
                value={simulated.usage_trend_pct}
                onChange={(e) =>
                  setSimulated({ ...simulated, usage_trend_pct: Number(e.target.value) || 0 })
                }
              />
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>Simulated impact</CardTitle>
                <CardDescription>Baseline vs. intervention forecast</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {simResult ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-md border border-border bg-subtle/40 p-3">
                      <div className="text-[11px] text-muted">Baseline probability</div>
                      <div className="mt-1 font-metric text-lg font-semibold text-ink">
                        {formatPercent(simResult.baseline_prediction.churn_probability)}
                      </div>
                    </div>
                    <div className="rounded-md border border-risk-low-border bg-risk-low-bg p-3">
                      <div className="text-[11px] text-risk-low">Post-intervention</div>
                      <div className="mt-1 font-metric text-lg font-semibold text-risk-low">
                        {formatPercent(simResult.simulated_prediction.churn_probability)}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-md border border-border p-3 flex items-center justify-between text-xs">
                    <span className="text-secondary">Annualized revenue protected</span>
                    <span className="font-metric text-base font-semibold text-risk-low">
                      {formatCurrency(simResult.revenue_saved)}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-secondary">
                      Key interventions verified
                    </div>
                    {simResult.key_interventions_identified.map((item, idx) => (
                      <div key={idx} className="text-xs text-ink flex items-start gap-2">
                        <span className="text-accent font-metric">•</span>
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted py-6 text-center">
                  Adjust target levers and click <strong>Run simulation</strong>.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
      {tab === 'whatif' && <ThresholdRoiSimulatorSection />}
    </div>
  );
}
