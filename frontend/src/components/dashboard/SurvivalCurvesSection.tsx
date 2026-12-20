import { useEffect, useState } from 'react';
import { Activity, AlertTriangle } from 'lucide-react';
import { PortfolioAnalytics } from '../../hooks/useKaironData';
import { fetchPortfolioAnomalies, fetchSurvivalCurves } from '../../services/api';
import { PortfolioAnomaliesResponse, SurvivalCurvesResponse } from '../../types';
import { formatCompactCurrency } from '../../utils/formatters';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '../ui';

const SEGMENT_COLORS: Record<string, string> = {
  'Month-to-Month': '#8a3ffc',
  'One-Year': '#1f5a43',
  'Two-Year': '#10241b',
};

export function SurvivalCurvesSection({
  accountCount,
  analytics,
}: {
  accountCount: number;
  analytics: PortfolioAnalytics;
}) {
  const [survival, setSurvival] = useState<SurvivalCurvesResponse | null>(null);
  const [anomalies, setAnomalies] = useState<PortfolioAnomaliesResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      fetchSurvivalCurves().catch(() => null),
      accountCount > 0 ? fetchPortfolioAnomalies().catch(() => null) : Promise.resolve(null),
    ])
      .then(([survRes, anomRes]) => {
        if (!cancelled) {
          setSurvival(survRes);
          setAnomalies(anomRes);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accountCount]);

  if (accountCount <= 0) return null;

  const f = analytics.futureForecast;
  const W = 620;
  const H = 200;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const toX = (m: number) => padL + (m / 72) * plotW;
  const toY = (pct: number) => padT + plotH - (pct / 100) * plotH;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Kaplan-Meier Survival Curves Card */}
      <Card className="lg:col-span-7">
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-accent" />
              Kaplan-Meier Survival Curves by Contract Term
            </CardTitle>
            <CardDescription>
              Non-parametric customer retention trajectories ({survival?.estimator || 'lifelines Greenwood 95% CI'})
            </CardDescription>
          </div>
          {survival && <Badge tone="neutral">{survival.reference_rows.toLocaleString()} ref cohorts</Badge>}
        </CardHeader>

        <CardContent className="space-y-4">
          {loading && !survival ? (
            <Skeleton className="h-52 w-full" />
          ) : survival ? (
            <>
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible">
                {[0, 25, 50, 75, 100].map((tick) => {
                  const y = toY(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={padL}
                        x2={W - padR}
                        y1={y}
                        y2={y}
                        stroke="var(--border-default)"
                        strokeDasharray={tick === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="var(--text-muted)"
                        fontSize="11"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {tick}%
                      </text>
                    </g>
                  );
                })}
                {[0, 12, 24, 36, 48, 60, 72].map((m) => (
                  <text
                    key={m}
                    x={toX(m)}
                    y={H - 8}
                    textAnchor="middle"
                    fill="var(--text-muted)"
                    fontSize="11"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {m}m
                  </text>
                ))}
                {survival.segments.map((seg) => {
                  const strokeColor = SEGMENT_COLORS[seg.segment] || 'var(--accent)';
                  const pts = seg.curve_points
                    .map((p) => `${toX(p.month).toFixed(1)},${toY(p.survival_pct).toFixed(1)}`)
                    .join(' ');
                  return (
                    <polyline
                      key={seg.segment}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      points={pts}
                    />
                  );
                })}
              </svg>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {survival.segments.map((seg) => (
                  <div
                    key={seg.segment}
                    className="rounded-lg border border-border bg-subtle/30 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center gap-2 font-semibold text-ink">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: SEGMENT_COLORS[seg.segment] }}
                      />
                      <span>{seg.segment}</span>
                    </div>
                    <p className="font-metric text-secondary">
                      12M survival: <strong className="text-ink">{seg.survival_12m_pct}%</strong>
                    </p>
                    <p className="font-metric text-xs text-muted">
                      95% CI: [{seg.survival_12m_ci_low_pct}% – {seg.survival_12m_ci_high_pct}%]
                    </p>
                  </div>
                ))}
              </div>

              {typeof f.retainedArr12m === 'number' && (
                <p className="text-xs text-muted font-metric">
                  Portfolio baseline retention estimates incorporate contract hazard horizons across 3M ({formatCompactCurrency(f.retainedArr3m)}), 6M ({formatCompactCurrency(f.retainedArr6m)}), and 12M ({formatCompactCurrency(f.retainedArr12m)}).
                </p>
              )}
            </>
          ) : null}
        </CardContent>
      </Card>

      {/* Isolation Forest Early-Warning Card */}
      <Card className="lg:col-span-5">
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-risk-moderate" />
              Early-Warning Anomalies
            </CardTitle>
            <CardDescription>
              Isolation Forest multivariate outliers &amp; usage-contraction signals
            </CardDescription>
          </div>
          {anomalies && (
            <Badge tone={anomalies.early_warning_count > 0 ? 'moderate' : 'low'}>
              {anomalies.early_warning_count} flagged
            </Badge>
          )}
        </CardHeader>

        <CardContent className="space-y-3">
          {loading && !anomalies ? (
            <Skeleton className="h-44 w-full" />
          ) : anomalies && anomalies.flagged_accounts.length > 0 ? (
            <div className="space-y-2.5">
              {anomalies.flagged_accounts.slice(0, 4).map((item) => (
                <div
                  key={item.customer_id}
                  className="rounded-xl border border-risk-moderate-border/60 bg-risk-moderate-bg/35 p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-[13px] font-bold text-ink truncate">
                      {item.company_name} ({item.customer_id})
                    </span>
                    <span className="font-metric text-risk-moderate font-semibold shrink-0 rounded-md border border-risk-moderate-border/60 bg-surface px-2 py-0.5">
                      Score {item.anomaly_score.toFixed(0)}
                    </span>
                  </div>
                  <p className="text-secondary leading-relaxed">{item.early_warning_reason}</p>
                  <div className="flex items-center justify-between font-metric text-muted pt-0.5">
                    <span>Risk: {item.churn_probability.toFixed(1)}%</span>
                    <span>Exposure: {formatCompactCurrency(item.revenue_at_risk)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-subtle/20 p-5 text-center space-y-1.5">
              <p className="text-sm font-semibold text-ink">No multivariate anomalies detected</p>
              <p className="text-xs text-secondary leading-relaxed">
                All active accounts are operating inside normal Isolation Forest tenure/spend/adoption bounds without sharp usage contractions.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
