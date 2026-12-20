import { useEffect, useState } from 'react';
import { BookOpenCheck, Scale, ShieldAlert } from 'lucide-react';
import { fetchModelTransparency } from '../../services/api';
import { ModelMetrics, ModelTransparencyResponse } from '../../types';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '../ui';

export function ModelTransparencySection({ metrics }: { metrics: ModelMetrics }) {
  const [report, setReport] = useState<ModelTransparencyResponse | null>(null);
  const [activeDim, setActiveDim] = useState<string>('contract_type');
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchModelTransparency()
      .then((data) => {
        if (!cancelled) {
          setReport(data);
          if (data.fairness_dimensions.length > 0) {
            setActiveDim(data.fairness_dimensions[0].dimension_key);
          }
        }
      })
      .catch(() => {
        // Keep silent fail-safe if API is unreachable during offline mode
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [metrics.version, metrics.roc_auc]);

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Model Transparency &amp; Segment Fairness</CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-44 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (!report) {
    return null;
  }

  const currentDim =
    report.fairness_dimensions.find((d) => d.dimension_key === activeDim) ||
    report.fairness_dimensions[0];

  const cis = report.metrics_with_ci.confidence_intervals_95 || {};

  return (
    <div className="space-y-6">
      {/* Governance, Data Provenance & Bootstrap 95% Confidence Intervals */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <BookOpenCheck className="h-4 w-4 text-accent" />
              Model Transparency &amp; Uncertainty Card
            </CardTitle>
            <CardDescription>
              Verified provenance, 1,000-resample bootstrap 95% CIs, intended use, and honest limitations
            </CardDescription>
          </div>
          <Badge tone="accent">
            {report.data_source.name} ({report.data_source.training_rows.toLocaleString()} train /{' '}
            {report.data_source.held_out_test_rows.toLocaleString()} test)
          </Badge>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Bootstrap Confidence Intervals Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { key: 'roc_auc', label: 'Test ROC-AUC (95% CI)' },
              { key: 'pr_auc', label: 'Test PR-AUC (95% CI)' },
              { key: 'brier_score', label: 'Calibration Brier (95% CI)' },
              { key: 'f1_score', label: 'Test F1 @ Cutoff (95% CI)' },
            ].map((item) => {
              const ci = cis[item.key];
              return (
                <div key={item.key} className="rounded-lg border border-border bg-subtle/30 p-3">
                  <p className="text-[11px] text-muted">{item.label}</p>
                  {ci ? (
                    <>
                      <p className="font-metric text-base font-semibold text-ink mt-0.5">
                        {ci.mean.toFixed(4)}
                      </p>
                      <p className="font-metric text-[11px] text-secondary mt-0.5">
                        [{ci.ci_low.toFixed(4)}, {ci.ci_high.toFixed(4)}]
                      </p>
                    </>
                  ) : (
                    <p className="font-metric text-sm text-muted mt-1">—</p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-border bg-subtle/20 p-4 space-y-2.5 text-xs">
              <h5 className="font-semibold uppercase tracking-wider text-secondary">
                Data source &amp; intended use
              </h5>
              <p className="text-secondary leading-relaxed">
                <strong className="text-ink">Source:</strong> {report.data_source.name} •{' '}
                <strong className="text-ink">Positive base rate:</strong>{' '}
                {report.data_source.positive_class_rate_pct}% •{' '}
                <strong className="text-ink">License:</strong> {report.data_source.license}
              </p>
              <ul className="space-y-1 text-secondary list-disc pl-4">
                {report.intended_use.map((u, idx) => (
                  <li key={idx}>{u}</li>
                ))}
              </ul>
              <p className="text-[11px] text-muted pt-1">
                Excluded unmapped telemetry (rule-tracked in playbooks only):{' '}
                {report.data_source.unmapped_telemetry_excluded.join(', ')}.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-subtle/20 p-4 space-y-2.5 text-xs">
              <h5 className="font-semibold uppercase tracking-wider text-secondary flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-risk-moderate" />
                Known limitations &amp; out-of-scope boundaries
              </h5>
              <ul className="space-y-1 text-secondary list-disc pl-4">
                {report.limitations.map((lim, idx) => (
                  <li key={idx}>{lim}</li>
                ))}
                {report.out_of_scope.map((oos, idx) => (
                  <li key={`oos-${idx}`} className="text-ink">
                    Out of scope: {oos}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Segment Fairness Parity Check */}
      {currentDim && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-secondary" />
                Held-Out Segment Fairness Audit
              </CardTitle>
              <CardDescription>{report.fairness_notes}</CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {report.fairness_dimensions.map((dim) => (
                <button
                  key={dim.dimension_key}
                  type="button"
                  onClick={() => setActiveDim(dim.dimension_key)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    dim.dimension_key === currentDim.dimension_key
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-subtle/40 text-secondary hover:text-ink'
                  }`}
                >
                  {dim.dimension_label}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <Badge tone={currentDim.max_calibration_gap_pts <= 5 ? 'low' : 'moderate'}>
                {currentDim.calibration_verdict}
              </Badge>
              <span className="font-metric text-secondary">
                Max TPR gap: <strong>{currentDim.max_tpr_gap_pts.toFixed(1)} pts</strong>
              </span>
              <span className="font-metric text-secondary">
                Max FPR gap: <strong>{currentDim.max_fpr_gap_pts.toFixed(1)} pts</strong>
              </span>
              <span className="font-metric text-secondary">
                Max calibration gap:{' '}
                <strong>{currentDim.max_calibration_gap_pts.toFixed(2)} pts</strong>
              </span>
            </div>

            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-subtle/60 text-secondary border-b border-border">
                  <tr>
                    <th className="py-2 px-3 font-semibold">{currentDim.dimension_label}</th>
                    <th className="py-2 px-3 font-semibold">Accounts</th>
                    <th className="py-2 px-3 font-semibold">Actual Churn</th>
                    <th className="py-2 px-3 font-semibold">Mean Pred</th>
                    <th className="py-2 px-3 font-semibold">Recall (TPR)</th>
                    <th className="py-2 px-3 font-semibold">False Pos (FPR)</th>
                    <th className="py-2 px-3 font-semibold">Brier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {currentDim.slices.map((s) => (
                    <tr key={s.segment} className="hover:bg-subtle/20">
                      <td className="py-2 px-3 font-medium text-ink">{s.segment}</td>
                      <td className="py-2 px-3 font-metric text-secondary">{s.count}</td>
                      <td className="py-2 px-3 font-metric text-ink">
                        {s.observed_churn_rate_pct.toFixed(1)}%
                      </td>
                      <td className="py-2 px-3 font-metric text-secondary">
                        {s.mean_predicted_prob_pct.toFixed(1)}%
                      </td>
                      <td className="py-2 px-3 font-metric text-ink">
                        {s.tpr_recall_pct !== null ? `${s.tpr_recall_pct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2 px-3 font-metric text-secondary">
                        {s.fpr_pct !== null ? `${s.fpr_pct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2 px-3 font-metric text-ink">
                        {s.brier_score.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
