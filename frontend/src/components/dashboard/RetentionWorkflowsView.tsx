import { useState } from 'react';
import { CheckCircle2, Clock, ListChecks } from 'lucide-react';
import { WorkflowStatus } from '../../hooks/useKaironData';
import { ScoredAccountRecord } from '../../services/userData';
import { formatCompactCurrency, formatDateShort } from '../../utils/formatters';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  RiskBadge,
  Select,
  Tabs,
  showToast,
} from '../ui';
import { PlaybookKanban, WorkspaceActivationStepper } from '../atlas';

export interface WorkflowViewItem {
  account: ScoredAccountRecord;
  status: WorkflowStatus;
  owner: string;
  actionTitle: string;
  outcome: string;
  drivers: string[];
  updatedAt: string;
}

export function RetentionWorkflowsView({
  items,
  onUpdateWorkflow,
  onSelectAccount,
  onNavigateBatch,
}: {
  items: WorkflowViewItem[];
  onUpdateWorkflow: (
    accountId: string,
    patch: { status?: WorkflowStatus; owner?: string; outcome?: string }
  ) => void;
  onSelectAccount: (acc: ScoredAccountRecord) => void;
  onNavigateBatch: () => void;
}) {
  const [statusTab, setStatusTab] = useState<'all' | WorkflowStatus>('all');
  const [layoutMode, setLayoutMode] = useState<'kanban' | 'list'>('kanban');

  const counts = {
    all: items.length,
    Suggested: items.filter((i) => i.status === 'Suggested').length,
    'In progress': items.filter((i) => i.status === 'In progress').length,
    Done: items.filter((i) => i.status === 'Done').length,
  };

  const visible =
    statusTab === 'all' ? items : items.filter((i) => i.status === statusTab);

  const arrSuggested = items
    .filter((i) => i.status === 'Suggested')
    .reduce((sum, i) => sum + i.account.revenue_at_risk, 0);
  const arrInProgress = items
    .filter((i) => i.status === 'In progress')
    .reduce((sum, i) => sum + i.account.revenue_at_risk, 0);
  const arrDone = items
    .filter((i) => i.status === 'Done')
    .reduce((sum, i) => sum + i.account.revenue_at_risk, 0);

  if (items.length === 0) {
    return (
      <WorkspaceActivationStepper
        title="No active retention workflows"
        description="High and Critical churn-risk accounts in your portfolio automatically appear here with recommended actions, owner assignment, and outcome tracking."
        requiredFields={['monthly_charges', 'contract_type', 'tenure_months', 'nps_score']}
        onUploadCsv={onNavigateBatch}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-lg font-bold text-ink">Retention Workflows</h2>
          <p className="text-[13.5px] text-secondary mt-0.5">
            Track interventions across high-risk accounts from suggested playbooks to verified renewal outcomes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-border bg-canvas p-0.5">
            <button
              type="button"
              onClick={() => setLayoutMode('kanban')}
              className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold ${
                layoutMode === 'kanban'
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'text-muted hover:text-ink'
              }`}
            >
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('list')}
              className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold ${
                layoutMode === 'list'
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'text-muted hover:text-ink'
              }`}
            >
              List
            </button>
          </div>
          <Tabs
          value={statusTab}
          onChange={(v) => setStatusTab(v as 'all' | WorkflowStatus)}
          items={[
            { id: 'all', label: 'All', count: counts.all },
            {
              id: 'Suggested',
              label: 'Suggested',
              count: counts.Suggested,
              icon: <ListChecks className="h-3 w-3" />,
            },
            {
              id: 'In progress',
              label: 'In progress',
              count: counts['In progress'],
              icon: <Clock className="h-3 w-3" />,
            },
            {
              id: 'Done',
              label: 'Done',
              count: counts.Done,
              icon: <CheckCircle2 className="h-3 w-3" />,
            },
          ]}
        />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="font-metric text-[11px] uppercase tracking-wider text-muted font-semibold">
            Pending Action ARR
          </div>
          <div className="mt-1.5 font-editorial text-2xl font-bold text-risk-critical">
            {formatCompactCurrency(arrSuggested)}
          </div>
          <div className="text-xs text-secondary mt-0.5">{counts.Suggested} suggested playbooks</div>
        </Card>
        <Card className="p-4">
          <div className="font-metric text-[11px] uppercase tracking-wider text-muted font-semibold">
            Active Playbooks ARR
          </div>
          <div className="mt-1.5 font-editorial text-2xl font-bold text-risk-moderate">
            {formatCompactCurrency(arrInProgress)}
          </div>
          <div className="text-xs text-secondary mt-0.5">{counts['In progress']} in progress</div>
        </Card>
        <Card className="p-4">
          <div className="font-metric text-[11px] uppercase tracking-wider text-muted font-semibold">
            Protected / Addressed ARR
          </div>
          <div className="mt-1.5 font-editorial text-2xl font-bold text-risk-low">
            {formatCompactCurrency(arrDone)}
          </div>
          <div className="text-xs text-secondary mt-0.5">{counts.Done} completed</div>
        </Card>
      </div>

      {layoutMode === 'kanban' ? (
        <PlaybookKanban
          items={visible.map((item) => ({
            id: item.account.id,
            customer_id: item.account.customer_id,
            company_name: item.account.company_name,
            action_title: item.actionTitle,
            owner: item.owner,
            sla: '48h SLA',
            status:
              item.status === 'In progress'
                ? 'in_progress'
                : item.status === 'Done'
                  ? 'completed'
                  : 'open',
            risk_tier: item.account.risk_tier,
            outcome: item.outcome,
          }))}
          onSelectCard={(card) => {
            const found = visible.find((v) => v.account.id === card.id);
            if (found) onSelectAccount(found.account);
          }}
        />
      ) : (
      <div className="grid grid-cols-1 gap-3">
        {visible.map((item) => (
          <Card key={item.account.id} className="overflow-hidden">
            <CardHeader className="py-3.5">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectAccount(item.account)}
                  className="font-editorial text-base font-bold text-ink hover:text-accent transition-colors text-left truncate"
                >
                  {item.account.company_name}
                </button>
                <RiskBadge
                  tier={item.account.risk_tier}
                  probability={item.account.churn_probability}
                />
                <span className="font-metric text-[13px] font-semibold text-secondary">
                  {formatCompactCurrency(item.account.revenue_at_risk)} ARR at risk
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Select
                  aria-label={`Workflow status for ${item.account.company_name}`}
                  value={item.status}
                  onChange={(e) => {
                    const next = e.target.value as WorkflowStatus;
                    onUpdateWorkflow(item.account.id, { status: next });
                    showToast(`${item.account.company_name} moved to ${next}`, 'success');
                  }}
                  options={[
                    { value: 'Suggested', label: 'Suggested' },
                    { value: 'In progress', label: 'In progress' },
                    { value: 'Done', label: 'Done' },
                  ]}
                  className="h-8 text-xs"
                />
              </div>
            </CardHeader>

            <CardContent className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <CardTitle className="text-sm font-semibold">{item.actionTitle}</CardTitle>
                <CardDescription>
                  Owner: <strong className="text-ink">{item.owner}</strong> • Updated{' '}
                  {formatDateShort(item.updatedAt)}
                  {item.outcome ? ` • Outcome: ${item.outcome}` : ''}
                </CardDescription>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {item.drivers.map((d) => (
                    <Badge key={d} tone="neutral">
                      {d}
                    </Badge>
                  ))}
                </div>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => onSelectAccount(item.account)}
              >
                Inspect &amp; log note
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
      )}
    </div>
  );
}
