import React, { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  MessageSquarePlus,
  Send,
  Trash2,
} from 'lucide-react';
import {
  deriveAccountKeyDrivers,
  useAccountNotesQuery,
  useAddAccountNoteMutation,
  useDeleteAccountMutation,
  WorkflowStatus,
} from '../../hooks/useKaironData';
import { predictCustomer } from '../../services/api';
import { ScoredAccountRecord } from '../../services/userData';
import { CustomerProfile, PredictionResponse } from '../../types';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDateShort,
  formatPercent,
  getSegmentFromMrr,
} from '../../utils/formatters';
import {
  Badge,
  Button,
  Drawer,
  Input,
  RiskBadge,
  Select,
  Skeleton,
  showToast,
} from '../ui';
import { ShapExplainabilitySection } from './ShapExplainabilitySection';

export function AccountDetailDrawer({
  account,
  open,
  onClose,
  workflowStatus,
  workflowOwner,
  workflowOutcome,
  currentUserName,
  onUpdateWorkflow,
  onSimulateAccount,
}: {
  account: ScoredAccountRecord | null;
  open: boolean;
  onClose: () => void;
  workflowStatus: WorkflowStatus;
  workflowOwner: string;
  workflowOutcome: string;
  currentUserName: string;
  onUpdateWorkflow: (patch: {
    status?: WorkflowStatus;
    owner?: string;
    outcome?: string;
  }) => void;
  onSimulateAccount: (profile: CustomerProfile) => void;
}) {
  const [livePred, setLivePred] = useState<PredictionResponse | null>(null);
  const [predLoading, setPredLoading] = useState(false);
  const [noteInput, setNoteInput] = useState('');
  const [ownerDraft, setOwnerDraft] = useState(workflowOwner);
  const [outcomeDraft, setOutcomeDraft] = useState(workflowOutcome);

  const notesQuery = useAccountNotesQuery(open && account ? account.id : null);
  const addNoteMutation = useAddAccountNoteMutation();
  const deleteAccountMutation = useDeleteAccountMutation();

  useEffect(() => {
    setOwnerDraft(workflowOwner);
    setOutcomeDraft(workflowOutcome);
  }, [workflowOwner, workflowOutcome, account?.id]);

  useEffect(() => {
    if (!open || !account) {
      setLivePred(null);
      return;
    }
    let active = true;
    setPredLoading(true);
    predictCustomer(account.profile)
      .then((res) => {
        if (active) setLivePred(res);
      })
      .catch(() => {
        if (active) setLivePred(null);
      })
      .finally(() => {
        if (active) setPredLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, account]);

  if (!account) return null;

  const drivers = deriveAccountKeyDrivers(account);
  const p = account.profile || {};

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!account || !noteInput.trim()) return;
    await addNoteMutation.mutateAsync({
      accountId: account.id,
      note: noteInput.trim(),
      authorName: currentUserName,
    });
    setNoteInput('');
    showToast('Review note saved to account timeline', 'success');
  }

  async function handleDelete() {
    if (!account) return;
    await deleteAccountMutation.mutateAsync(account.id);
    showToast(`Removed ${account.company_name} from portfolio`, 'info');
    onClose();
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={account.company_name}
      subtitle={`${account.customer_id} • ${getSegmentFromMrr(account.monthly_charges)} • Added ${formatDateShort(account.created_at)}`}
      headerBadge={
        <RiskBadge tier={account.risk_tier} probability={account.churn_probability} />
      }
      footer={
        <>
          <Button
            variant="danger"
            size="sm"
            loading={deleteAccountMutation.isPending}
            onClick={handleDelete}
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
          >
            Delete account
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              onSimulateAccount(account.profile);
              onClose();
            }}
            leftIcon={<ArrowRightLeft className="h-3.5 w-3.5" />}
          >
            Simulate intervention
          </Button>
        </>
      }
    >
      {/* Financial & Risk Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-border bg-subtle/40 p-3.5">
          <div className="font-metric text-[10.5px] uppercase tracking-wider text-muted">
            Monthly Recurring
          </div>
          <div className="mt-1 font-display text-base font-bold text-ink">
            {formatCurrency(account.monthly_charges)}
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-subtle/40 p-3.5">
          <div className="font-metric text-[10.5px] uppercase tracking-wider text-muted">
            Annual ARR at Risk
          </div>
          <div className="mt-1 font-display text-base font-bold text-risk-critical">
            {formatCompactCurrency(account.revenue_at_risk)}
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-subtle/40 p-3.5 col-span-2 sm:col-span-1">
          <div className="font-metric text-[10.5px] uppercase tracking-wider text-muted">
            Estimated CLV
          </div>
          <div className="mt-1 font-display text-base font-bold text-ink">
            {formatCompactCurrency(account.estimated_clv)}
          </div>
        </div>
      </div>

      {/* Telemetry Profile */}
      <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-metric text-xs font-semibold uppercase tracking-wider text-secondary">
            Account telemetry
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {drivers.map((d) => (
              <Badge key={d} tone="neutral">
                {d}
              </Badge>
            ))}
          </div>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-xs">
          <div>
            <dt className="text-muted">Contract</dt>
            <dd className="font-medium text-ink mt-0.5">{p.contract_type || '—'}</dd>
          </div>
          <div>
            <dt className="text-muted">Tenure</dt>
            <dd className="font-metric font-medium text-ink mt-0.5">{p.tenure_months ?? '—'} mo</dd>
          </div>
          <div>
            <dt className="text-muted">Payment</dt>
            <dd className="font-medium text-ink mt-0.5">{p.payment_method || '—'}</dd>
          </div>
          <div>
            <dt className="text-muted">Adoption rate</dt>
            <dd className="font-metric font-medium text-ink mt-0.5">
              {formatPercent(Number(p.feature_adoption_rate ?? 0), 0)}
            </dd>
          </div>
          <div>
            <dt className="text-muted">90d tickets</dt>
            <dd className="font-metric font-medium text-ink mt-0.5">
              {p.support_tickets_90d ?? 0}
            </dd>
          </div>
          <div>
            <dt className="text-muted">NPS score</dt>
            <dd className="font-metric font-medium text-ink mt-0.5">{p.nps_score ?? '—'} / 10</dd>
          </div>
        </dl>
      </div>

      {/* Model Attribution & Recommended Actions */}
      <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-secondary">
          Model risk drivers &amp; playbook
        </h4>
        {predLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : livePred ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              {livePred.top_drivers.slice(0, 4).map((drv) => (
                <div
                  key={drv.feature_name}
                  className="flex items-center justify-between gap-2 rounded border border-border bg-subtle/30 px-2.5 py-1.5 text-xs"
                >
                  <span className="font-medium text-ink">{drv.display_name}</span>
                  <span
                    className={`font-metric font-semibold ${
                      drv.impact_type === 'risk_increasing'
                        ? 'text-risk-critical'
                        : 'text-risk-low'
                    }`}
                  >
                    {drv.impact_type === 'risk_increasing' ? '+' : '-'}
                    {Math.abs(drv.impact_score).toFixed(1)} pts
                  </span>
                </div>
              ))}
            </div>

            {livePred.retention_playbook.length > 0 && (
              <div className="space-y-2 pt-1">
                {livePred.retention_playbook.slice(0, 2).map((act, idx) => (
                  <div
                    key={idx}
                    className="rounded-md border border-border bg-subtle/40 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{act.title}</span>
                      <Badge tone="accent">-{act.estimated_risk_reduction_pct}% est. risk</Badge>
                    </div>
                    <p className="mt-1 text-secondary leading-relaxed">{act.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted">
            Detailed model attribution unavailable while offline.
          </p>
        )}
      </div>

      {/* Additive Feature 1: Per-Account TreeSHAP Waterfall Explanation */}
      <ShapExplainabilitySection prediction={livePred} loading={predLoading} />

      {/* Retention Workflow Assignment */}
      <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-secondary">
            Retention workflow
          </h4>
          <CheckCircle2 className="h-4 w-4 text-accent" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Status"
            value={workflowStatus}
            onChange={(e) => {
              onUpdateWorkflow({ status: e.target.value as WorkflowStatus });
              showToast(`Workflow moved to ${e.target.value}`, 'success');
            }}
            options={[
              { value: 'Suggested', label: 'Suggested' },
              { value: 'In progress', label: 'In progress' },
              { value: 'Done', label: 'Done' },
            ]}
          />
          <Input
            label="Owner"
            value={ownerDraft}
            onChange={(e) => setOwnerDraft(e.target.value)}
            onBlur={() => {
              if (ownerDraft !== workflowOwner) {
                onUpdateWorkflow({ owner: ownerDraft.trim() || currentUserName });
              }
            }}
            placeholder="Assign CSM or AE"
          />
        </div>

        <Input
          label="Outcome / next step"
          value={outcomeDraft}
          onChange={(e) => setOutcomeDraft(e.target.value)}
          onBlur={() => {
            if (outcomeDraft !== workflowOutcome) {
              onUpdateWorkflow({ outcome: outcomeDraft.trim() });
            }
          }}
          placeholder="e.g. Executive QBR scheduled for Thursday"
        />
      </div>

      {/* SQLite Persisted Notes */}
      <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-secondary flex items-center gap-1.5">
          <MessageSquarePlus className="h-3.5 w-3.5" />
          Account notes
        </h4>

        <form onSubmit={handleAddNote} className="flex gap-2">
          <Input
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Add renewal context or call note..."
          />
          <Button
            type="submit"
            variant="primary"
            loading={addNoteMutation.isPending}
            leftIcon={<Send className="h-3.5 w-3.5" />}
          >
            Save
          </Button>
        </form>

        <div className="space-y-2 max-h-44 overflow-y-auto">
          {notesQuery.isLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : (notesQuery.data || []).length === 0 ? (
            <p className="text-xs text-muted">No notes logged for this account yet.</p>
          ) : (
            (notesQuery.data || []).map((n: any, idx: number) => (
              <div
                key={n.id || idx}
                className="rounded-md border border-border bg-subtle/40 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span className="font-medium text-secondary">
                    {n.author_name || currentUserName}
                  </span>
                  <span>{formatDateShort(n.created_at)}</span>
                </div>
                <p className="mt-1 text-ink">{n.note}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </Drawer>
  );
}
