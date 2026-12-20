import { useEffect, useState } from 'react';
import { Layers } from 'lucide-react';
import { fetchPortfolioSegmentation } from '../../services/api';
import { PortfolioSegmentationResponse } from '../../types';
import { formatCurrency, formatPercent } from '../../utils/formatters';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '../ui';

export function CustomerSegmentationSection({ accountCount }: { accountCount: number }) {
  const [data, setData] = useState<PortfolioSegmentationResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (accountCount <= 0) {
      setData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchPortfolioSegmentation()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        // Silent fail-safe while offline
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accountCount]);

  if (accountCount <= 0) {
    return null;
  }

  if (loading && !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Unsupervised Customer Segmentation (K-Means Personas)</CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-44 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (!data) {
    return null;
  }

  const maxInertia = Math.max(1, ...data.k_selection_sweep.map((p) => p.inertia));

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/images/kairon-cohorts.jpg"
            alt="Customer Segmentation Clusters"
            className="h-10 w-10 rounded-xl object-cover border border-border-strong shrink-0 bg-[#151129]"
          />
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-accent" />
              Customer Segmentation Personas
            </CardTitle>
            <CardDescription>{data.justification}</CardDescription>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge tone="neutral" className="font-metric">
            k={data.chosen_k} • Sil {data.selected_silhouette_score.toFixed(3)}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Compact k=2..6 Silhouette & Elbow Justification Strip */}
        <div className="rounded-lg border border-border bg-subtle/30 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-secondary">
              Cluster Selection (k = 2..6 Elbow Inertia &amp; Silhouette Score)
            </span>
            <span className="font-metric text-xs text-muted">
              Standardized: tenure, adoption, MRR, term
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {data.k_selection_sweep.map((pt) => {
              const inertiaBarPct = Math.round((pt.inertia / maxInertia) * 100);
              return (
                <div
                  key={pt.k}
                  className={`rounded-md border p-2.5 text-xs ${
                    pt.selected
                      ? 'border-accent bg-accent-soft/60'
                      : 'border-border bg-surface'
                  }`}
                >
                  <div className="flex items-center justify-between font-metric">
                    <span className="font-semibold text-ink">k={pt.k}</span>
                    {pt.selected && <Badge tone="accent">Chosen</Badge>}
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-subtle overflow-hidden">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${inertiaBarPct}%` }}
                    />
                  </div>
                  <p className="mt-1.5 font-metric text-xs text-secondary">
                    Sil: <strong className="text-ink">{pt.silhouette_score.toFixed(3)}</strong>
                  </p>
                  <p className="font-metric text-xs text-muted">
                    WCSS: {Math.round(pt.inertia).toLocaleString()}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* 4 Persona Cards + Portfolio Counts + Targeted Playbooks */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.personas.map((persona) => {
            const highRisk = persona.observed_train_churn_pct >= 30;
            return (
              <div
                key={persona.cluster_id}
                className="rounded-lg border border-border bg-surface p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-ink">{persona.persona_name}</h4>
                    <p className="text-xs text-muted mt-0.5">{persona.rfm_posture}</p>
                  </div>
                  <Badge tone={highRisk ? 'critical' : 'low'}>
                    {persona.observed_train_churn_pct.toFixed(1)}% ref churn
                  </Badge>
                </div>

                {/* Portfolio Assignment Metrics */}
                <div className="grid grid-cols-3 gap-2 rounded-md border border-border bg-subtle/30 p-2.5 text-center">
                  <div>
                    <p className="text-xs text-muted">Accounts</p>
                    <p className="font-metric text-xs font-semibold text-ink mt-0.5">
                      {persona.portfolio_count} ({persona.portfolio_share_pct.toFixed(0)}%)
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Avg risk</p>
                    <p className="font-metric text-xs font-semibold text-ink mt-0.5">
                      {persona.portfolio_count > 0
                        ? formatPercent(persona.portfolio_avg_churn_prob, 1)
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Segment MRR</p>
                    <p className="font-metric text-xs font-semibold text-ink mt-0.5">
                      {formatCurrency(persona.portfolio_total_mrr)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 text-xs font-metric text-secondary">
                  <span>Centroid tenure: {persona.mean_tenure_months.toFixed(0)}m</span>
                  <span>•</span>
                  <span>MRR: ${persona.mean_monthly_charges.toFixed(0)}</span>
                  <span>•</span>
                  <span>Adoption: {persona.mean_adoption_pct.toFixed(0)}%</span>
                </div>

                <div className="space-y-1 pt-2 border-t border-border">
                  <p className="text-xs font-medium text-ink">
                    Recommended playbooks
                  </p>
                  {persona.playbook.map((step, idx) => (
                    <p key={idx} className="text-xs text-secondary leading-relaxed">
                      • {step}
                    </p>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
