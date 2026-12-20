import { useState } from 'react';
import { BarChart2, ChevronDown, ChevronUp } from 'lucide-react';
import { PredictionResponse } from '../../types';
import { Skeleton } from '../ui';

export function ShapExplainabilitySection({
  prediction,
  loading,
}: {
  prediction: PredictionResponse | null;
  loading: boolean;
}) {
  const [expanded, setExpanded] = useState(true);

  if (loading) {
    return (
      <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-secondary">
          Explain this prediction
        </h4>
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (!prediction || !prediction.top_drivers.length) {
    return null;
  }

  const drivers = prediction.top_drivers;
  const basePct = prediction.shap_base_value_pct ?? 28.07;
  const netDelta = drivers.reduce((acc, drv) => acc + drv.impact_score, 0);
  const maxAbs = Math.max(5, ...drivers.map((drv) => Math.abs(drv.impact_score)));

  return (
    <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart2 className="h-3.5 w-3.5 text-secondary" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-secondary">
            SHAP Attribution Breakdown
          </h4>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded border border-border bg-subtle/40 px-2 py-0.5 text-[11px] font-medium text-secondary hover:text-ink transition-colors"
        >
          {expanded ? (
            <>
              Hide <ChevronUp className="h-3 w-3" />
            </>
          ) : (
            <>
              Inspect <ChevronDown className="h-3 w-3" />
            </>
          )}
        </button>
      </div>

      {/* Baseline -> Net SHAP -> Predicted Probability Equation */}
      <div className="grid grid-cols-3 gap-2 rounded-md border border-border bg-subtle/30 p-2.5 text-center">
        <div>
          <p className="text-xs text-muted">Baseline</p>
          <p className="font-metric text-xs font-semibold text-ink mt-0.5">
            {basePct.toFixed(1)}%
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">Net SHAP shift</p>
          <p
            className={`font-metric text-xs font-semibold mt-0.5 ${
              netDelta >= 0 ? 'text-risk-critical' : 'text-risk-low'
            }`}
          >
            {netDelta >= 0 ? '+' : '-'}
            {Math.abs(netDelta).toFixed(1)} pts
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">Predicted churn</p>
          <p className="font-metric text-xs font-semibold text-ink mt-0.5">
            {prediction.churn_probability.toFixed(1)}%
          </p>
        </div>
      </div>

      {expanded && (
        <div className="space-y-2.5 pt-1">
          {drivers.map((drv) => {
            const raisesRisk = drv.impact_type === 'risk_increasing' || drv.impact_score >= 0;
            const barWidthPct = Math.min(100, Math.round((Math.abs(drv.impact_score) / maxAbs) * 100));

            return (
              <div
                key={drv.feature_name}
                className="rounded-md border border-border bg-subtle/20 p-2.5 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-ink truncate">{drv.display_name}</span>
                  <span
                    className={`font-metric font-semibold shrink-0 ${
                      raisesRisk ? 'text-risk-critical' : 'text-risk-low'
                    }`}
                  >
                    {raisesRisk ? '+' : '-'}
                    {Math.abs(drv.impact_score).toFixed(1)} pts
                  </span>
                </div>

                {/* Diverging center-axis Shapley waterfall bar */}
                <div className="grid grid-cols-2 gap-0.5 h-1.5 rounded-full bg-subtle overflow-hidden">
                  <div className="flex justify-end">
                    {!raisesRisk && (
                      <div
                        className="h-full rounded-l-full bg-risk-low transition-all duration-300"
                        style={{ width: `${barWidthPct}%` }}
                      />
                    )}
                  </div>
                  <div className="flex justify-start">
                    {raisesRisk && (
                      <div
                        className="h-full rounded-r-full bg-risk-critical transition-all duration-300"
                        style={{ width: `${barWidthPct}%` }}
                      />
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Value: {String(drv.current_value)}</span>
                  <span>Ref: {String(drv.benchmark_value)}</span>
                </div>
                <p className="text-xs text-secondary leading-relaxed">{drv.description}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
