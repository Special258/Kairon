import { useEffect, useState } from 'react';
import { Calculator, DollarSign } from 'lucide-react';
import { simulateThresholdRoi } from '../../services/api';
import { ThresholdRoiCurvePoint, ThresholdRoiResponse } from '../../types';
import { formatCurrency, formatPercent } from '../../utils/formatters';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Skeleton,
  showToast,
} from '../ui';

const PRESET_SCENARIOS = [
  { label: 'SMB ($1,200 / $150)', customerValue: 1200, offerCost: 150 },
  { label: 'Mid-Market ($5,000 / $350)', customerValue: 5000, offerCost: 350 },
  { label: 'Enterprise ($12,000 / $800)', customerValue: 12000, offerCost: 800 },
];

export function ThresholdRoiSimulatorSection() {
  const [customerValue, setCustomerValue] = useState<number>(1200);
  const [offerCost, setOfferCost] = useState<number>(150);
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<ThresholdRoiResponse | null>(null);
  const [hoveredPt, setHoveredPt] = useState<ThresholdRoiCurvePoint | null>(null);

  const runSimulation = async (cv: number, oc: number) => {
    if (cv <= 0 || oc <= 0) {
      showToast('Enter positive USD values for customer value and offer cost', 'error');
      return;
    }
    setLoading(true);
    try {
      const data = await simulateThresholdRoi({
        customer_value_usd: cv,
        retention_offer_cost_usd: oc,
      });
      setResult(data);
      setHoveredPt(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to compute threshold ROI', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runSimulation(1200, 150);
  }, []);

  const curve = result?.cost_curve ?? [];
  const maxCostAcct = Math.max(1, ...curve.map((p) => p.cost_per_account_usd));
  const minCostAcct = Math.min(...curve.map((p) => p.cost_per_account_usd), 0);
  const chartW = 640;
  const chartH = 210;
  const padL = 52;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const toX = (t: number) => padL + ((t - 0.05) / 0.85) * plotW;
  const toY = (c: number) =>
    padT + plotH - ((c - minCostAcct) / Math.max(1, maxCostAcct - minCostAcct)) * plotH;

  const polylinePts = curve.map((pt) => `${toX(pt.threshold).toFixed(1)},${toY(pt.cost_per_account_usd).toFixed(1)}`).join(' ');

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-accent" />
            Cost-based threshold &amp; ROI simulator
          </CardTitle>
          <CardDescription>
            Calibrate your churn decision cutoff to real intervention economics across{' '}
            {result ? result.evaluated_sample_count.toLocaleString() : '1,409'} held-out test accounts
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PRESET_SCENARIOS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setCustomerValue(preset.customerValue);
                setOfferCost(preset.offerCost);
                void runSimulation(preset.customerValue, preset.offerCost);
              }}
              className="rounded-md border border-border bg-subtle/40 px-2.5 py-1 text-[11px] font-medium text-secondary hover:text-ink hover:border-accent/40 transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Cost matrix inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <Input
            label="Missed churner loss (FN, $)"
            type="number"
            min={1}
            step={50}
            value={customerValue}
            onChange={(e) => setCustomerValue(Math.max(1, Number(e.target.value)))}
          />
          <Input
            label="Retention offer cost (FP, $)"
            type="number"
            min={1}
            step={10}
            value={offerCost}
            onChange={(e) => setOfferCost(Math.max(1, Number(e.target.value)))}
          />
          <Button
            variant="primary"
            leftIcon={<Calculator className="h-4 w-4" />}
            loading={loading}
            onClick={() => void runSimulation(customerValue, offerCost)}
          >
            Optimize threshold ROI
          </Button>
        </div>

        {loading && !result ? (
          <Skeleton className="h-56 w-full" />
        ) : result ? (
          <>
            {/* ROI KPI Summary */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-lg border border-border bg-subtle/40 p-3">
                <p className="text-xs text-muted">Optimal threshold</p>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-metric text-xl font-semibold text-accent">
                    {(result.optimal_threshold * 100).toFixed(0)}%
                  </span>
                  <span className="text-[11px] text-secondary font-metric">
                    Bayes {(result.bayes_theoretical_threshold * 100).toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-subtle/40 p-3">
                <p className="text-xs text-muted">Expected savings vs 50%</p>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-metric text-xl font-semibold text-risk-low">
                    {formatCurrency(result.expected_savings_vs_050_usd)}
                  </span>
                  <Badge tone="low">-{result.savings_pct_vs_050}%</Badge>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-subtle/40 p-3">
                <p className="text-xs text-muted">Recall / Precision @ cutoff</p>
                <p className="font-metric text-base font-semibold text-ink mt-1.5">
                  {formatPercent(result.recall_at_optimal * 100, 1)} /{' '}
                  {formatPercent(result.precision_at_optimal * 100, 1)}
                </p>
              </div>

              <div className="rounded-lg border border-border bg-subtle/40 p-3">
                <p className="text-xs text-muted">Optimal cost / account</p>
                <p className="font-metric text-base font-semibold text-ink mt-1.5">
                  {formatCurrency(result.cost_per_account_usd)}
                </p>
              </div>
            </div>

            {/* Interactive SVG Threshold Cost Curve */}
            <div className="rounded-lg border border-border bg-surface p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-secondary">
                  Expected Cost per Account vs. Decision Threshold
                </span>
                {hoveredPt ? (
                  <span className="font-metric text-[11px] text-ink">
                    Cutoff {(hoveredPt.threshold * 100).toFixed(0)}% •{' '}
                    {formatCurrency(hoveredPt.cost_per_account_usd)}/acct • Recall{' '}
                    {formatPercent(hoveredPt.recall * 100, 1)} • FN {hoveredPt.false_negatives} / FP{' '}
                    {hoveredPt.false_positives}
                  </span>
                ) : (
                  <span className="font-metric text-[11px] text-muted">
                    Naive 50% cost: {formatCurrency(result.naive_050_cost_usd)} → Optimal:{' '}
                    {formatCurrency(result.min_total_cost_usd)}
                  </span>
                )}
              </div>

              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full h-auto overflow-visible"
                role="img"
                aria-label="Business cost curve across classification thresholds"
              >
                {/* Horizontal gridlines */}
                {[0, 0.5, 1].map((frac) => {
                  const val = minCostAcct + frac * (maxCostAcct - minCostAcct);
                  const y = toY(val);
                  return (
                    <g key={frac}>
                      <line
                        x1={padL}
                        x2={chartW - padR}
                        y1={y}
                        y2={y}
                        stroke="var(--border)"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="var(--text-muted)"
                        fontSize="10"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        ${Math.round(val)}
                      </text>
                    </g>
                  );
                })}

                {/* X-axis ticks */}
                {[0.1, 0.25, 0.5, 0.75, 0.9].map((t) => (
                  <text
                    key={t}
                    x={toX(t)}
                    y={chartH - 10}
                    textAnchor="middle"
                    fill="var(--text-muted)"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {(t * 100).toFixed(0)}%
                  </text>
                ))}

                {/* Optimal & Naive 50% vertical markers */}
                <line
                  x1={toX(result.optimal_threshold)}
                  x2={toX(result.optimal_threshold)}
                  y1={padT}
                  y2={chartH - padB}
                  stroke="var(--accent)"
                  strokeWidth="1.75"
                  strokeDasharray="4 3"
                />
                <line
                  x1={toX(0.5)}
                  x2={toX(0.5)}
                  y1={padT}
                  y2={chartH - padB}
                  stroke="var(--risk-critical)"
                  strokeWidth="1.25"
                  strokeDasharray="2 3"
                />

                {/* Cost Curve Path */}
                {polylinePts && (
                  <polyline
                    fill="none"
                    stroke="var(--amethyst)"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    points={polylinePts}
                  />
                )}

                {/* Interactive hover nodes */}
                {curve.map((pt) => {
                  const isOpt = Math.abs(pt.threshold - result.optimal_threshold) < 0.005;
                  return (
                    <circle
                      key={pt.threshold}
                      cx={toX(pt.threshold)}
                      cy={toY(pt.cost_per_account_usd)}
                      r={isOpt ? 5 : 3.5}
                      fill={isOpt ? 'var(--accent)' : 'var(--amethyst)'}
                      stroke="var(--bg-surface)"
                      strokeWidth="1.5"
                      className="cursor-pointer transition-transform"
                      onMouseEnter={() => setHoveredPt(pt)}
                    />
                  );
                })}
              </svg>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
