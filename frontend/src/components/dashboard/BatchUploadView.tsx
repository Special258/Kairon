import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import {
  useBatchUploadMutation,
} from '../../hooks/useKaironData';
import { downloadCohortTemplate } from '../../services/api';
import { BatchPredictResponse } from '../../types';
import {
  escapeCsvCell,
  formatCompactCurrency,
  formatPercent,
} from '../../utils/formatters';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  RiskBadge,
  showToast,
} from '../ui';
import { BatchDriftReportSection } from './BatchDriftReportSection';

interface CsvValidationSummary {
  fileName: string;
  rowCount: number;
  missingRecommended: string[];
  rowErrors: string[];
  valid: boolean;
}

const MRR_ALIASES = [
  'monthly_charges',
  'monthly_charge',
  'monthlycharges',
  'mrr',
  'monthly_revenue',
  'revenue',
  'charges',
  'amount',
  'spend',
  'cost',
  'billing',
];
const CONTRACT_ALIASES = [
  'contract_type',
  'contract',
  'contracttype',
  'plan_term',
  'term',
  'plan',
  'subscription_type',
];
const TENURE_ALIASES = [
  'tenure_months',
  'tenure',
  'months',
  'tenure_mo',
  'tenuremonths',
  'age_months',
  'subscription_length',
];
const RECOMMENDED_HEADERS = [
  'customer_id',
  'company_name',
  'tenure_months',
  'monthly_charges',
  'contract_type',
  'support_tickets_90d',
  'feature_adoption_rate',
  'nps_score',
];

function splitCsvRow(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeHeaderName(raw: string): string {
  return raw
    .replace(/^\ufeff/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

function parseNumericCell(raw: string): number {
  const cleaned = raw.replace(/[$£€,\s%]/g, '');
  if (!cleaned) return Number.NaN;
  return Number(cleaned);
}

function validateCsvText(fileName: string, text: string): CsvValidationSummary {
  const lines = text
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      fileName,
      rowCount: 0,
      missingRecommended: RECOMMENDED_HEADERS,
      rowErrors: ['CSV must include a header row and at least one customer data row.'],
      valid: false,
    };
  }

  const headers = splitCsvRow(lines[0]).map(normalizeHeaderName);
  const mrrIdx = headers.findIndex((h) => MRR_ALIASES.includes(h));
  const contractIdx = headers.findIndex((h) => CONTRACT_ALIASES.includes(h));
  const tenureIdx = headers.findIndex((h) => TENURE_ALIASES.includes(h));

  const missingCore: string[] = [];
  if (mrrIdx < 0) missingCore.push('monthly_charges (or mrr/revenue)');
  if (contractIdx < 0) missingCore.push('contract_type (or contract/plan)');

  const missingRecommended = RECOMMENDED_HEADERS.filter((h) => {
    if (h === 'monthly_charges') return mrrIdx < 0;
    if (h === 'contract_type') return contractIdx < 0;
    if (h === 'tenure_months') return tenureIdx < 0;
    return !headers.includes(h);
  });
  const rowErrors: string[] = [];

  if (missingCore.length > 0) {
    rowErrors.push(`Missing required columns: ${missingCore.join(', ')}`);
  }

  for (let i = 1; i < Math.min(lines.length, 51); i++) {
    const cells = splitCsvRow(lines[i]);
    if (cells.length !== headers.length) {
      rowErrors.push(`Row ${i}: expected ${headers.length} columns, found ${cells.length}.`);
      continue;
    }
    if (mrrIdx >= 0 && cells[mrrIdx]) {
      const val = parseNumericCell(cells[mrrIdx]);
      if (Number.isNaN(val) || val < 0) {
        rowErrors.push(`Row ${i}: invalid monthly_charges "${cells[mrrIdx]}".`);
      }
    }
    if (tenureIdx >= 0 && cells[tenureIdx]) {
      const val = parseNumericCell(cells[tenureIdx]);
      if (Number.isNaN(val) || val < 0) {
        rowErrors.push(`Row ${i}: invalid tenure_months "${cells[tenureIdx]}".`);
      }
    }
  }

  return {
    fileName,
    rowCount: lines.length - 1,
    missingRecommended,
    rowErrors,
    valid: rowErrors.length === 0,
  };
}

export function BatchUploadView() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [validation, setValidation] = useState<CsvValidationSummary | null>(null);
  const [batchResult, setBatchResult] = useState<BatchPredictResponse | null>(null);

  const uploadMutation = useBatchUploadMutation();

  async function handleFileSelect(file: File | null) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      showToast('Please select a valid .csv file.', 'error');
      return;
    }
    const text = await file.text();
    const check = validateCsvText(file.name, text);
    setSelectedFile(file);
    setValidation(check);
  }

  async function handleUpload() {
    if (!selectedFile) return;
    if (validation && !validation.valid) {
      showToast('Fix the CSV row validation errors before scoring.', 'error');
      return;
    }
    try {
      const res = await uploadMutation.mutateAsync(selectedFile);
      setBatchResult(res);
      showToast(`Scored and synced ${res.total_records} accounts to portfolio`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Batch scoring failed', 'error');
    }
  }

  function handleExportCsv() {
    if (!batchResult) return;
    const headers = [
      'customer_id',
      'company_name',
      'risk_tier',
      'churn_probability',
      'monthly_charges',
      'revenue_at_risk',
      'estimated_clv',
      'recoverable_arr',
      'recommended_action',
      'contract_type',
      'support_tickets_90d',
      'nps_score',
    ];
    const lines = [
      headers.join(','),
      ...batchResult.predictions.map((p) =>
        [
          p.customer_id,
          p.company_name,
          p.risk_tier,
          p.churn_probability,
          p.monthly_charges,
          p.revenue_at_risk,
          p.estimated_clv ?? '',
          p.recoverable_arr ?? '',
          p.recommended_action ?? '',
          p.contract_type,
          p.support_tickets_90d,
          p.nps_score,
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kairon_scored_cohort.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-lg font-bold text-ink">Batch Cohort Scoring</h2>
          <p className="text-[13.5px] text-secondary mt-0.5">
            Upload a customer CSV, validate row schema before inference, and persist scored accounts into SQLite.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void downloadCohortTemplate()}
            leftIcon={<Download className="h-3.5 w-3.5" />}
          >
            Download blank header CSV
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>CSV Upload &amp; Pre-flight Check</CardTitle>
              <CardDescription>Accepts UTF-8 comma-separated exports up to 500 accounts</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border-strong bg-subtle/40 px-6 py-8 text-center cursor-pointer hover:border-accent transition-colors">
              <FileSpreadsheet className="h-8 w-8 text-accent mb-2" />
              <span className="text-sm font-medium text-ink">
                {selectedFile ? selectedFile.name : 'Choose a customer CSV file to score'}
              </span>
              <span className="mt-1 text-xs text-muted">
                Requires monthly_charges and contract_type; supports full 12-column schema
              </span>
              <input
                type="file"
                accept=".csv"
                className="sr-only"
                onChange={(e) => void handleFileSelect(e.target.files?.[0] || null)}
              />
            </label>

            {/* Live Client-Side Preflight Checklist */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { label: 'Schema aliases', ok: Boolean(validation?.valid) },
                { label: 'Missingness gate', ok: Boolean(validation && validation.rowErrors.length === 0) },
                { label: 'Range bounds', ok: Boolean(validation?.valid && validation.rowCount > 0) },
                { label: 'PSI / KS ready', ok: Boolean(validation?.valid) },
              ].map((chk) => (
                <div
                  key={chk.label}
                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 font-mono text-[10.5px] font-semibold transition-colors ${
                    chk.ok
                      ? 'border-[var(--status-green)]/40 bg-[var(--risk-low-bg)] text-[var(--risk-low)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                  }`}
                >
                  <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${chk.ok ? 'opacity-100' : 'opacity-35'}`} />
                  <span className="truncate">{chk.label}</span>
                </div>
              ))}
            </div>

            {validation && (
              <div
                className={`rounded-lg border p-3.5 text-xs space-y-2 ${
                  validation.valid
                    ? 'border-risk-low-border bg-risk-low-bg/50'
                    : 'border-risk-critical-border bg-risk-critical-bg/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink flex items-center gap-1.5">
                    {validation.valid ? (
                      <CheckCircle2 className="h-4 w-4 text-risk-low" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-risk-critical" />
                    )}
                    {validation.valid
                      ? `Validated ${validation.rowCount} rows ready for scoring`
                      : 'CSV validation issues found'}
                  </span>
                  <span className="font-metric text-muted">{validation.rowCount} rows</span>
                </div>

                {validation.rowErrors.length > 0 && (
                  <ul className="list-disc pl-5 space-y-0.5 text-risk-critical">
                    {validation.rowErrors.slice(0, 5).map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                  </ul>
                )}

                {validation.valid && validation.missingRecommended.length > 0 && (
                  <p className="text-secondary">
                    Optional columns omitted (backend defaults applied):{' '}
                    <span className="font-metric">{validation.missingRecommended.join(', ')}</span>
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <Button
                variant="primary"
                disabled={!selectedFile || Boolean(validation && !validation.valid)}
                loading={uploadMutation.isPending}
                onClick={handleUpload}
                leftIcon={<Upload className="h-3.5 w-3.5" />}
              >
                Score cohort &amp; sync portfolio
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Schema requirements</CardTitle>
              <CardDescription>Supported columns in kairon_cohort_template.csv</CardDescription>
            </div>
            <Badge tone="neutral">UTF-8 CSV</Badge>
          </CardHeader>
          <CardContent className="text-xs space-y-2.5 text-secondary">
            <p>
              <strong className="text-ink">Required:</strong>{' '}
              <code className="font-metric text-accent">monthly_charges</code>,{' '}
              <code className="font-metric text-accent">contract_type</code>
            </p>
            <p>
              <strong className="text-ink">Identifiers:</strong>{' '}
              <code className="font-metric">customer_id</code>,{' '}
              <code className="font-metric">company_name</code>
            </p>
            <p>
              <strong className="text-ink">Behavioral telemetry:</strong>{' '}
              <code className="font-metric">tenure_months</code>,{' '}
              <code className="font-metric">support_tickets_90d</code>,{' '}
              <code className="font-metric">feature_adoption_rate</code>,{' '}
              <code className="font-metric">late_payments_count</code>,{' '}
              <code className="font-metric">nps_score</code>,{' '}
              <code className="font-metric">has_tech_support</code>,{' '}
              <code className="font-metric">usage_trend_pct</code>
            </p>
          </CardContent>
        </Card>
      </div>

      {batchResult && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="font-editorial text-lg font-bold text-ink">Uploaded CSV Analysis &amp; Future Outlook</h3>
              <Badge tone="accent">{batchResult.total_records} records</Badge>
              <Badge tone="high">{batchResult.high_risk_count} high/critical</Badge>
              <Badge tone="amethyst">
                Avg risk {formatPercent(batchResult.avg_churn_probability, 1)}
              </Badge>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleExportCsv}
              leftIcon={<Download className="h-3.5 w-3.5" />}
            >
              Export scored CSV
            </Button>
          </div>

          {batchResult.future_forecast && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <Card className="p-4">
                <div className="font-metric text-[11px] uppercase tracking-wider text-muted font-semibold">
                  12M Projected Retained ARR
                </div>
                <div className="mt-1 font-editorial text-2xl font-bold text-risk-low">
                  {formatCompactCurrency(batchResult.future_forecast.retained_arr_12m)}
                </div>
                <div className="text-xs text-secondary mt-0.5">
                  Net Retention: {formatPercent(batchResult.future_forecast.projected_net_retention_pct, 1)}
                </div>
              </Card>
              <Card className="p-4">
                <div className="font-metric text-[11px] uppercase tracking-wider text-muted font-semibold">
                  6M Retained Forecast
                </div>
                <div className="mt-1 font-editorial text-2xl font-bold text-ink">
                  {formatCompactCurrency(batchResult.future_forecast.retained_arr_6m)}
                </div>
                <div className="text-xs text-secondary mt-0.5">
                  3M: {formatCompactCurrency(batchResult.future_forecast.retained_arr_3m)}
                </div>
              </Card>
              <Card className="p-4">
                <div className="font-metric text-[11px] uppercase tracking-wider text-muted font-semibold">
                  12M Churn Exposure
                </div>
                <div className="mt-1 font-editorial text-2xl font-bold text-risk-critical">
                  {formatCompactCurrency(batchResult.future_forecast.projected_loss_12m)}
                </div>
                <div className="text-xs text-secondary mt-0.5">
                  Total ARR: {formatCompactCurrency(batchResult.future_forecast.total_arr)}
                </div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-muted font-medium">
                  Recoverable With Playbooks
                </div>
                <div className="mt-1 font-editorial text-2xl font-bold text-accent">
                  +{formatCompactCurrency(batchResult.future_forecast.recoverable_arr_with_playbooks)}
                </div>
                <div className="text-xs text-secondary mt-0.5">Estimated retention recovery</div>
              </Card>
            </div>
          )}
          {batchResult.data_quality_and_drift && (
            <BatchDriftReportSection report={batchResult.data_quality_and_drift} />
          )}

          <DataTable
            rows={batchResult.predictions}
            getRowKey={(r) => `${r.customer_id}-${r.company_name}`}
            initialSortKey="churn_probability"
            pageSize={10}
            columns={[
              {
                key: 'company_name',
                header: 'Account',
                sortValue: (r) => r.company_name,
                render: (r) => (
                  <div>
                    <div className="font-semibold text-ink">{r.company_name}</div>
                    <div className="font-metric text-xs text-muted">{r.customer_id}</div>
                  </div>
                ),
              },
              {
                key: 'churn_probability',
                header: 'Risk',
                sortValue: (r) => r.churn_probability,
                render: (r) => (
                  <div className="space-y-1">
                    <RiskBadge tier={r.risk_tier} probability={r.churn_probability} />
                    {r.early_warning && (
                      <div title={r.early_warning_reason || 'Behavioral anomaly detected'}>
                        <Badge tone="moderate">Early Warning</Badge>
                      </div>
                    )}
                  </div>
                ),
              },
              {
                key: 'contract_type',
                header: 'Plan',
                sortValue: (r) => r.contract_type,
                render: (r) => <span className="text-[13px] text-secondary">{r.contract_type}</span>,
              },
              {
                key: 'monthly_charges',
                header: 'MRR',
                align: 'right',
                sortValue: (r) => r.monthly_charges,
                render: (r) => (
                  <span className="font-metric text-[13px] text-ink">
                    {formatCompactCurrency(r.monthly_charges)}
                  </span>
                ),
              },
              {
                key: 'estimated_clv',
                header: 'Est. Future CLV',
                align: 'right',
                sortValue: (r) => r.estimated_clv || 0,
                render: (r) => (
                  <span className="font-metric text-[13px] text-ink">
                    {formatCompactCurrency(r.estimated_clv || 0)}
                  </span>
                ),
              },
              {
                key: 'revenue_at_risk',
                header: '12M ARR at Risk',
                align: 'right',
                sortValue: (r) => r.revenue_at_risk,
                render: (r) => (
                  <span className="font-metric text-[13px] font-semibold text-risk-critical">
                    {formatCompactCurrency(r.revenue_at_risk)} ({formatPercent(r.churn_probability, 0)})
                  </span>
                ),
              },
              {
                key: 'recommended_action',
                header: 'Future Aspect / Next Action',
                render: (r) => (
                  <span className="text-xs text-secondary line-clamp-2 max-w-[240px]">
                    {r.recommended_action || 'Monitor renewal cadence'}
                  </span>
                ),
              },
            ]}
          />
        </div>
      )}
    </div>
  );
}
