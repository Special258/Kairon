import { RefreshCw } from 'lucide-react';
import {
  useDatasetSummaryQuery,
  useModelMetricsQuery,
  useRetrainModelMutation,
} from '../../hooks/useKaironData';
import { formatCompactNumber, formatPercent } from '../../utils/formatters';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  KpiTile,
  SkeletonCard,
  showToast,
} from '../ui';
import { RocCurveSvg } from './Charts';
import { ModelTransparencySection } from './ModelTransparencySection';

export function ModelDiagnosticsView() {
  const metricsQuery = useModelMetricsQuery(true);
  const datasetQuery = useDatasetSummaryQuery(true);
  const retrainMutation = useRetrainModelMutation();

  async function handleRetrain() {
    try {
      await retrainMutation.mutateAsync();
      showToast('Model pipeline retrained and metrics refreshed', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Retraining failed', 'error');
    }
  }

  if (metricsQuery.isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (metricsQuery.isError || !metricsQuery.data) {
    return (
      <ErrorState
        message="Unable to retrieve model diagnostics from /api/model/metrics."
        onRetry={() => void metricsQuery.refetch()}
      />
    );
  }

  const m = metricsQuery.data;
  const ds = datasetQuery.data;
  const maxImp = Math.max(
    1,
    ...m.feature_importances.map((f) => Math.abs(f.importance_pct))
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-lg font-bold text-ink">Model Diagnostics</h2>
          <p className="text-[13.5px] text-secondary mt-0.5">
            Live classification telemetry served from{' '}
            <span className="font-metric text-ink font-semibold">
              {m.model_name} (v{m.version})
            </span>{' '}
            • {formatCompactNumber(m.total_training_samples)} train /{' '}
            {formatCompactNumber(m.test_samples)} validation rows.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          loading={retrainMutation.isPending}
          onClick={handleRetrain}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Retrain pipeline
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile label="ROC-AUC" value={m.roc_auc.toFixed(3)} sublabel="Discrimination power" />
        <KpiTile
          label="Accuracy"
          value={formatPercent(m.accuracy * 100, 1)}
          sublabel="Held-out test split"
        />
        <KpiTile
          label="Precision"
          value={formatPercent(m.precision * 100, 1)}
          sublabel="Positive predictive rate"
        />
        <KpiTile
          label="Recall / F1"
          value={`${formatPercent(m.recall * 100, 1)} / ${m.f1_score.toFixed(2)}`}
          sublabel="Sensitivity & harmonic mean"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>ROC Curve</CardTitle>
              <CardDescription>True positive vs. false positive tradeoff</CardDescription>
            </div>
            <Badge tone="accent">AUC {m.roc_auc.toFixed(3)}</Badge>
          </CardHeader>
          <CardContent className="flex flex-col items-center">
            <RocCurveSvg points={m.roc_curve} auc={m.roc_auc} />

            <div className="mt-4 w-full grid grid-cols-2 gap-2 text-xs">
              <div className="rounded border border-border bg-subtle/40 p-2.5 flex justify-between">
                <span className="text-muted">True Negatives</span>
                <strong className="font-metric text-ink">
                  {m.confusion_matrix.true_negatives}
                </strong>
              </div>
              <div className="rounded border border-border bg-subtle/40 p-2.5 flex justify-between">
                <span className="text-muted">False Positives</span>
                <strong className="font-metric text-risk-moderate">
                  {m.confusion_matrix.false_positives}
                </strong>
              </div>
              <div className="rounded border border-border bg-subtle/40 p-2.5 flex justify-between">
                <span className="text-muted">False Negatives</span>
                <strong className="font-metric text-risk-critical">
                  {m.confusion_matrix.false_negatives}
                </strong>
              </div>
              <div className="rounded border border-border bg-subtle/40 p-2.5 flex justify-between">
                <span className="text-muted">True Positives</span>
                <strong className="font-metric text-risk-low">
                  {m.confusion_matrix.true_positives}
                </strong>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Top Model Drivers</CardTitle>
              <CardDescription>
                Relative magnitude of learned scikit-learn weights across training features
              </CardDescription>
            </div>
            {ds && (
              <span className="font-metric text-xs text-muted">
                Dataset churn baseline: {formatPercent(ds.overall_churn_rate, 1)}
              </span>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            {m.feature_importances.slice(0, 8).map((feat) => {
              const widthPct = Math.min(
                100,
                Math.max(4, (Math.abs(feat.importance_pct) / maxImp) * 100)
              );
              return (
                <div key={feat.feature} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-ink">{feat.display_name}</span>
                    <span className="font-metric text-secondary">
                      {feat.importance.toFixed(3)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-subtle overflow-hidden">
                    <div
                      className="h-full rounded-full bg-accent transition-all"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
      <ModelTransparencySection metrics={m} />
    </div>
  );
}
