import { ModelMetrics } from '../../types';
import {
  InteractiveRocCurve,
  PipelineCircuit,
  RadialDrivers,
  WorkspaceActivationStepper,
} from '../atlas';

export interface OverviewVisualBlueprintProps {
  metrics?: ModelMetrics;
  hideLaunchpad?: boolean;
  onUploadCsv: () => void;
  onDownloadTemplate: () => void;
  onScoreSingle: () => void;
}

export function OverviewVisualBlueprint({
  metrics,
  hideLaunchpad = false,
  onUploadCsv,
  onDownloadTemplate,
  onScoreSingle,
}: OverviewVisualBlueprintProps) {
  const drivers =
    metrics?.feature_importances && metrics.feature_importances.length > 0
      ? metrics.feature_importances.slice(0, 6).map((d) => ({
          label: d.display_name,
          pct: d.importance_pct,
        }))
      : undefined;

  return (
    <div className="space-y-5">
      {/* 1. Interactive 5-Stage ML Architecture Circuit */}
      <PipelineCircuit />

      {/* 2. Radial Churn Drivers + Interactive ROC Discrimination Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7">
          <RadialDrivers drivers={drivers} />
        </div>
        <div className="lg:col-span-5">
          <InteractiveRocCurve
            rocAuc={metrics?.roc_auc ? Number(metrics.roc_auc.toFixed(3)) : 0.84}
            prAuc={metrics?.pr_auc ? Number(metrics.pr_auc.toFixed(3)) : 0.651}
            initialCutoff={9}
          />
        </div>
      </div>

      {/* 3. Optional Activation Launchpad */}
      {!hideLaunchpad ? (
        <WorkspaceActivationStepper
          title="Upload your business CSV to illuminate live portfolio charts"
          description="Once uploaded, Kairon automatically populates risk distribution rings, ARR exposure trends, cohort heatmaps, K-Means personas, and Kaplan-Meier 3M/6M/12M forecasts."
          requiredFields={[
            'monthly_charges',
            'contract_type',
            'customer_id',
            'company_name',
            'tenure_months',
            'support_tickets_90d',
            'feature_adoption_rate',
            'nps_score',
          ]}
          onUploadCsv={onUploadCsv}
          onDownloadTemplate={onDownloadTemplate}
          onScoreSingle={onScoreSingle}
        />
      ) : null}
    </div>
  );
}
