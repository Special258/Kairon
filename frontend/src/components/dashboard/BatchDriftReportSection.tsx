import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import { BatchQualityDriftReport } from '../../types';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui';

export function BatchDriftReportSection({ report }: { report: BatchQualityDriftReport }) {
  const [expanded, setExpanded] = useState(true);
  const safe = report.verdict === 'safe_to_trust';

  return (
    <Card className="border-border">
      <CardHeader className="py-3.5">
        <div className="flex items-start gap-2.5">
          {safe ? (
            <ShieldCheck className="h-4 w-4 text-risk-low mt-0.5 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-risk-moderate mt-0.5 shrink-0" />
          )}
          <div>
            <CardTitle className="text-sm flex flex-wrap items-center gap-2">
              Data Quality &amp; Covariate Drift Report
              <Badge
                tone={safe ? 'low' : 'moderate'}
                icon={
                  safe ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <AlertTriangle className="h-3 w-3" />
                  )
                }
              >
                {report.verdict_label}
              </Badge>
            </CardTitle>
            <CardDescription className="mt-1">{report.verdict_reason}</CardDescription>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded border border-border bg-subtle/40 px-2.5 py-1 text-[11px] font-medium text-secondary hover:text-ink transition-colors shrink-0"
        >
          {expanded ? (
            <>
              Hide details <ChevronUp className="h-3 w-3" />
            </>
          ) : (
            <>
              Inspect drift <ChevronDown className="h-3 w-3" />
            </>
          )}
        </button>
      </CardHeader>

      {expanded && (
        <CardContent className="space-y-4 pt-0">
          {/* 4 Data Quality Summary Tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-border bg-subtle/30 p-3">
              <p className="text-[11px] text-muted">Raw missingness</p>
              <p className="font-metric text-base font-semibold text-ink mt-0.5">
                {report.missing_pct.toFixed(1)}%
              </p>
            </div>
            <div className="rounded-lg border border-border bg-subtle/30 p-3">
              <p className="text-[11px] text-muted">Duplicate rows</p>
              <p className="font-metric text-base font-semibold text-ink mt-0.5">
                {report.duplicate_rows}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-subtle/30 p-3">
              <p className="text-[11px] text-muted">IQR outliers</p>
              <p className="font-metric text-base font-semibold text-ink mt-0.5">
                {report.outlier_count} ({report.outlier_pct.toFixed(1)}%)
              </p>
            </div>
            <div className="rounded-lg border border-border bg-subtle/30 p-3">
              <p className="text-[11px] text-muted">Max PSI vs. train</p>
              <p className="font-metric text-base font-semibold text-ink mt-0.5">
                {report.max_psi.toFixed(2)}
              </p>
            </div>
          </div>

          {report.defaulted_features.length > 0 && (
            <div className="rounded-md border border-border bg-subtle/40 px-3 py-2 text-xs text-secondary">
              <span className="font-semibold text-ink">Alias defaults applied:</span>{' '}
              {report.defaulted_features.join(', ')} were missing from CSV headers and fell back to
              canonical defaults.
            </div>
          )}

          {/* Feature-by-Feature PSI & KS Table */}
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle/60 text-secondary border-b border-border">
                <tr>
                  <th className="py-2 px-3 font-semibold">Feature</th>
                  <th className="py-2 px-3 font-semibold">Batch vs. Train</th>
                  <th className="py-2 px-3 font-semibold">PSI</th>
                  <th className="py-2 px-3 font-semibold">KS Stat (p)</th>
                  <th className="py-2 px-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.feature_drifts.map((drv) => (
                  <tr key={drv.feature} className="hover:bg-subtle/20">
                    <td className="py-2 px-3 font-medium text-ink">{drv.display_name}</td>
                    <td className="py-2 px-3 text-secondary font-metric text-[11px]">
                      {drv.batch_summary}
                    </td>
                    <td className="py-2 px-3 font-metric font-semibold text-ink">
                      {drv.psi.toFixed(3)}
                    </td>
                    <td className="py-2 px-3 font-metric text-secondary text-[11px]">
                      {drv.ks_statistic !== null
                        ? `${drv.ks_statistic.toFixed(2)} (p=${(drv.ks_pvalue ?? 1).toFixed(3)})`
                        : '—'}
                    </td>
                    <td className="py-2 px-3">
                      <Badge
                        tone={
                          drv.status === 'Stable'
                            ? 'low'
                            : drv.status === 'Moderate drift'
                              ? 'moderate'
                              : 'critical'
                        }
                      >
                        {drv.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
