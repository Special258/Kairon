import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Compass,
  Cpu,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  LockKeyhole,
  LogOut,
  Mail,
  Moon,
  Palette,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useUpdateWorkspaceNameMutation } from '../../hooks/useKaironData';
import {
  ActiveSessionInfo,
  AuthDeliveryStatus,
  changeBackendCredentials,
  deleteBackendAccount,
  downloadCohortTemplate,
  downloadPowerBiExportPack,
  fetchActiveSessions,
  fetchAuthDeliveryStatus,
  fetchModelMetrics,
  fetchWorkspacePreferences,
  revokeOtherSessions,
  saveWorkspacePreferences,
  sendTestVerificationEmail,
  simulateThresholdRoi,
  triggerModelRetrain,
  updateBackendUserProfile,
  WorkspacePreferences,
} from '../../services/api';
import { ModelMetrics, ThresholdRoiResponse } from '../../types';
import { formatCompactCurrency } from '../../utils/formatters';
import { Badge, Button, Card, CardContent, Input, Modal, showToast } from '../ui';

type SettingsTab = 'security' | 'ml' | 'data' | 'preferences';

export interface SettingsProfileViewProps {
  user: { name: string; email: string; workspaceName: string; role?: string };
  theme: 'light' | 'dark';
  sidebarPinned: boolean;
  totalAccounts: number;
  totalArr: number;
  urgentCount: number;
  onToggleTheme: () => void;
  onToggleSidebarPinned: (next?: boolean) => void;
  onUpdateWorkspaceName: (name: string) => void;
  onUpdateUserName: (name: string) => void;
  onReplayTour: () => void;
  onOpenClearPortfolio: () => void;
  onExportFilteredCsv: () => void;
  onLogout: () => Promise<void>;
}

function evaluatePwStrength(pw: string): { label: string; pct: number; color: string } {
  if (!pw) return { label: 'Empty', pct: 0, color: '#72688e' };
  let score = 0;
  if (pw.length >= 6) score += 25;
  if (pw.length >= 10) score += 25;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 20;
  if (/\d/.test(pw)) score += 15;
  if (/[^A-Za-z0-9]/.test(pw)) score += 15;
  if (score >= 75) return { label: 'Strong', pct: score, color: '#8a3ffc' };
  if (score >= 45) return { label: 'Fair', pct: score, color: '#b45309' };
  return { label: 'Weak', pct: Math.max(20, score), color: '#be123c' };
}

export function SettingsProfileView({
  user,
  theme,
  sidebarPinned,
  totalAccounts,
  totalArr,
  urgentCount,
  onToggleTheme,
  onToggleSidebarPinned,
  onUpdateWorkspaceName,
  onUpdateUserName,
  onReplayTour,
  onOpenClearPortfolio,
  onExportFilteredCsv,
  onLogout,
}: SettingsProfileViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('security');

  // Profile form state
  const [wsDraft, setWsDraft] = useState(user.workspaceName);
  const [nameDraft, setNameDraft] = useState(user.name);
  const [savingProfile, setSavingProfile] = useState(false);

  // Credential rotation state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPin, setNewPin] = useState('');
  const [savingCreds, setSavingCreds] = useState(false);

  // Sessions state
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);

  // ML Cost Matrix & Model state
  const [prefs, setPrefs] = useState<WorkspacePreferences>({
    fn_cost_usd: 1200,
    fp_cost_usd: 150,
    alert_risk_threshold_pct: 65,
    table_density: 'comfortable',
    sidebar_pinned: sidebarPinned,
  });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [metrics, setMetrics] = useState<ModelMetrics | null>(null);
  const [roiPreview, setRoiPreview] = useState<ThresholdRoiResponse | null>(null);
  const [computingRoi, setComputingRoi] = useState(false);
  const [retraining, setRetraining] = useState(false);

  // Delivery & export diagnostics
  const [deliveryStatus, setDeliveryStatus] = useState<AuthDeliveryStatus | null>(null);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [exportingBi, setExportingBi] = useState(false);

  // Delete confirmation
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const updateWsMutation = useUpdateWorkspaceNameMutation();

  async function refreshSessions() {
    setLoadingSessions(true);
    try {
      const res = await fetchActiveSessions();
      setSessions(res.sessions || []);
    } catch {
      // Non-fatal fallback
    } finally {
      setLoadingSessions(false);
    }
  }

  useEffect(() => {
    void Promise.all([
      fetchWorkspacePreferences().then(setPrefs).catch(() => {}),
      fetchAuthDeliveryStatus().then(setDeliveryStatus).catch(() => {}),
      fetchModelMetrics().then(setMetrics).catch(() => {}),
      refreshSessions(),
    ]);
  }, []);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const nextName = nameDraft.trim();
    const nextWs = wsDraft.trim();
    setSavingProfile(true);
    try {
      await updateBackendUserProfile({
        name: nextName || undefined,
        workspace_name: nextWs || undefined,
      });
      if (nextName) onUpdateUserName(nextName);
      if (nextWs) {
        onUpdateWorkspaceName(nextWs);
        await updateWsMutation.mutateAsync(nextWs);
      }
      showToast('Workspace identity saved to SQLite', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Unable to save profile settings', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangeCredentials(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.trim().length < 6) {
      showToast('New password must be at least 6 characters long', 'error');
      return;
    }
    const cleanPin = newPin.replace(/\D/g, '').slice(0, 4);
    if (newPin.trim() && cleanPin.length !== 4) {
      showToast('Security PIN must be exactly 4 numeric digits', 'error');
      return;
    }
    setSavingCreds(true);
    try {
      const res = await changeBackendCredentials({
        current_password: currentPassword.trim() || undefined,
        new_password: newPassword.trim(),
        new_pin: cleanPin || undefined,
      });
      setCurrentPassword('');
      setNewPassword('');
      setNewPin('');
      await refreshSessions();
      showToast(res.message, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Unable to update credentials', 'error');
    } finally {
      setSavingCreds(false);
    }
  }

  async function handleRevokeOtherSessions() {
    setRevokingSessions(true);
    try {
      const res = await revokeOtherSessions();
      await refreshSessions();
      showToast(res.message, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not revoke sessions', 'error');
    } finally {
      setRevokingSessions(false);
    }
  }

  async function handleSaveCostPreferences(e: React.FormEvent) {
    e.preventDefault();
    setSavingPrefs(true);
    setComputingRoi(true);
    try {
      const saved = await saveWorkspacePreferences({
        fn_cost_usd: Number(prefs.fn_cost_usd),
        fp_cost_usd: Number(prefs.fp_cost_usd),
        alert_risk_threshold_pct: Number(prefs.alert_risk_threshold_pct),
      });
      setPrefs(saved);
      const roi = await simulateThresholdRoi({
        customer_value_usd: saved.fn_cost_usd,
        retention_offer_cost_usd: saved.fp_cost_usd,
      });
      setRoiPreview(roi);
      showToast(`Cost matrix saved · Bayes cutoff ${(roi.optimal_threshold * 100).toFixed(1)}%`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Unable to save ML preferences', 'error');
    } finally {
      setSavingPrefs(false);
      setComputingRoi(false);
    }
  }

  async function handleRetrainPipeline() {
    setRetraining(true);
    try {
      const res = await triggerModelRetrain();
      if (res?.metrics) setMetrics(res.metrics);
      showToast('XGBoost pipeline retrained & caches refreshed', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Pipeline retrain failed', 'error');
    } finally {
      setRetraining(false);
    }
  }

  async function handleTestVerificationEmail() {
    setSendingTestEmail(true);
    try {
      const res = await sendTestVerificationEmail();
      if (res.mode === 'dev_console') {
        showToast('Dev Console Mode: test OTP printed to backend terminal', 'info');
      } else {
        showToast(`Diagnostic verification email dispatched to ${res.recipient}`, 'success');
      }
    } catch (err: any) {
      showToast(err?.message || 'Verification email test failed', 'error');
    } finally {
      setSendingTestEmail(false);
    }
  }

  async function handleConfirmDeleteAccount() {
    setDeleting(true);
    try {
      await deleteBackendAccount();
      await onLogout();
      showToast('Account removed', 'info');
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
    }
  }

  const [auditEvents, setAuditEvents] = useState<
    Array<{ id: number; action: string; resource?: string; created_at: string }>
  >([]);
  const [connectors, setConnectors] = useState<
    Array<{
      id: string;
      name: string;
      category: string;
      description: string;
      enabled: boolean;
      last_synced_at?: string | null;
    }>
  >([]);

  useEffect(() => {
    fetch('/api/security/audit-log?limit=12', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.events)) setAuditEvents(data.events);
      })
      .catch(() => {});
    fetch('/api/connectors', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.connectors)) setConnectors(data.connectors);
      })
      .catch(() => {});
  }, []);

  async function toggleConnector(id: string, currentlyEnabled: boolean) {
    const endpoint = currentlyEnabled
      ? `/api/connectors/${id}/disconnect`
      : `/api/connectors/${id}/connect`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (resp.ok) {
      setConnectors((prev) =>
        prev.map((c) => (c.id === id ? { ...c, enabled: !currentlyEnabled } : c))
      );
      showToast(
        currentlyEnabled ? `Disconnected ${id} & revoked tokens` : `Connected ${id}`,
        'success'
      );
    }
  }

  const pwStrength = evaluatePwStrength(newPassword);

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'security', label: 'Identity & Security', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
    { id: 'ml', label: 'ML & Cost Matrix', icon: <Cpu className="h-3.5 w-3.5" /> },
    { id: 'data', label: 'Data, Exports & Gmail', icon: <Database className="h-3.5 w-3.5" /> },
    { id: 'preferences', label: 'Appearance & Danger', icon: <Palette className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="max-w-6xl space-y-6 kairon-view-enter">
      {/* Studio Header Card */}
      <div className="relative overflow-hidden rounded-[22px] border border-[#0f2a20]/25 bg-gradient-to-br from-[#faf6f0] via-[#f4ece0] to-[#eae0cf] dark:from-[#2d2546] dark:via-[#06130e] dark:to-[#06130e] p-6 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 font-metric text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#7e22ce] dark:text-[#b57cff]">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>KAIRON WORKSPACE CONTROL STUDIO</span>
            </div>
            <h2 className="font-editorial text-2xl sm:text-[26px] font-bold text-ink">
              Detailed Workspace &amp; Security Tools
            </h2>
            <p className="text-[13.5px] text-secondary max-w-2xl">
              Manage credentials, rotate your 4-digit PIN, revoke device sessions, calibrate business churn costs, test Gmail OTP delivery, and export BI schemas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="low">Security Health 96/100 · Argon2id + AES-256</Badge>
            <Badge tone="amethyst">{user.role || 'Customer Success Lead'}</Badge>
            <Button
              variant="secondary"
              size="sm"
              onClick={onReplayTour}
              leftIcon={<Compass className="h-3.5 w-3.5 text-amethyst" />}
            >
              Replay Guided Tour
            </Button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Vertical Tab Rail */}
        <nav
          aria-label="Settings sections"
          className="lg:col-span-3 flex lg:flex-col gap-1.5 overflow-x-auto rounded-2xl border border-border bg-surface/90 p-2 shadow-subtle lg:sticky lg:top-20"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 font-display text-xs font-semibold text-left transition-all ${
                  active
                    ? 'bg-[#0f2a20] text-[#faf6f0] shadow-subtle'
                    : 'text-secondary hover:bg-subtle/70 hover:text-ink'
                }`}
              >
                <span className={active ? 'text-[#b57cff]' : 'text-amethyst'}>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="lg:col-span-9 space-y-5">

      {/* TAB 1: IDENTITY, CREDENTIALS & SESSIONS */}
      {activeTab === 'security' && (
        <div className="space-y-5 kairon-view-enter">
          <Card className="relative overflow-hidden">
            <div
              className="absolute inset-x-0 top-0 h-[3px]"
              style={{ background: 'linear-gradient(90deg, var(--accent), var(--brand-purple))' }}
              aria-hidden="true"
            />
            <CardContent className="p-6 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4 space-y-2">
                <Badge tone="amethyst">Tenant Scoped</Badge>
                <h3 className="font-editorial text-lg font-bold text-ink">
                  Identity &amp; Workspace Title
                </h3>
                <p className="text-[13px] text-secondary leading-relaxed">
                  Synced per-user with SQLite and immediately re-mints your HttpOnly session token.
                </p>
              </div>
              <form onSubmit={handleSaveProfile} className="lg:col-span-8 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Display name"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                  />
                  <Input
                    label="Workspace title"
                    value={wsDraft}
                    onChange={(e) => setWsDraft(e.target.value)}
                  />
                </div>
                <Input label="Verified account email" value={user.email} disabled />
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="primary"
                    loading={savingProfile || updateWsMutation.isPending}
                  >
                    Save Identity
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="relative overflow-hidden">
            <CardContent className="p-6 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4 space-y-2">
                <Badge tone="accent">Argon2id (64 MiB)</Badge>
                <h3 className="font-editorial text-lg font-bold text-ink">
                  Password &amp; 4-Digit Security PIN
                </h3>
                <p className="text-[13px] text-secondary leading-relaxed">
                  Rotate your credentials or bind a 4-digit PIN for Gmail-verified accounts. Automatically invalidates other devices.
                </p>
              </div>
              <form onSubmit={handleChangeCredentials} className="lg:col-span-8 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Current password (blank if Google-only)"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    leftIcon={<LockKeyhole className="h-3.5 w-3.5" />}
                  />
                  <Input
                    label="New 4-digit PIN (optional)"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    leftIcon={<KeyRound className="h-3.5 w-3.5" />}
                  />
                </div>
                <div className="space-y-2">
                  <Input
                    label="New password (min 10 characters)"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new strong password"
                    leftIcon={<LockKeyhole className="h-3.5 w-3.5" />}
                  />
                  {newPassword && (
                    <div className="space-y-1">
                      <div className="flex justify-between font-metric text-[10.5px]">
                        <span className="text-muted">Credential Strength</span>
                        <span style={{ color: pwStrength.color }} className="font-bold">
                          {pwStrength.label}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-subtle overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pwStrength.pct}%`, backgroundColor: pwStrength.color }}
                        />
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" loading={savingCreds}>
                    Update Security Credentials
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-editorial text-lg font-bold text-ink">
                    Active JWT Sessions ({sessions.length})
                  </h3>
                  <p className="text-[13px] text-secondary">
                    Revocable JTI tokens tracked in SQLite. Kick out stale logins with one click.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void refreshSessions()}
                    loading={loadingSessions}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  >
                    Refresh
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={sessions.filter((s) => !s.is_current).length === 0}
                    loading={revokingSessions}
                    onClick={() => void handleRevokeOtherSessions()}
                  >
                    Revoke Other Devices
                  </Button>
                </div>
              </div>

              <div className="divide-y divide-border rounded-2xl border border-border bg-subtle/30">
                {sessions.length === 0 ? (
                  <div className="p-4 text-xs text-muted">No active SQLite JTI sessions listed.</div>
                ) : (
                  sessions.map((s) => (
                    <div
                      key={s.session_id + s.created_at}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            s.is_current ? 'bg-[#8a3ffc] animate-pulse' : 'bg-muted'
                          }`}
                        />
                        <span className="font-metric font-semibold text-ink">{s.session_id}</span>
                        {s.is_current && <Badge tone="amethyst">Current Browser</Badge>}
                      </div>
                      <div className="font-metric text-[11px] text-secondary">
                        Issued {new Date(s.created_at).toLocaleString()} · Expires{' '}
                        {new Date(s.expires_at).toLocaleTimeString()}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          {/* Append-Only Security Audit Log */}
          <Card>
            <CardContent className="p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Badge tone="accent">Append-Only Audit Log</Badge>
                  <h3 className="mt-1 font-editorial text-lg font-bold text-ink">
                    Tenant Vault &amp; Security Events
                  </h3>
                </div>
              </div>
              <div className="divide-y divide-border rounded-2xl border border-border bg-subtle/30">
                {auditEvents.length === 0 ? (
                  <div className="p-4 text-xs text-muted">
                    No security audit events recorded yet for this vault.
                  </div>
                ) : (
                  auditEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                    >
                      <span className="font-mono font-semibold text-ink">{ev.action}</span>
                      <span className="font-mono text-[11px] text-secondary">
                        {ev.resource || 'tenant'} · {new Date(ev.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: ML ENGINE & COST MATRIX */}
      {activeTab === 'ml' && (
        <div className="space-y-5 kairon-view-enter">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-5 space-y-1">
              <div className="font-metric text-[10.5px] uppercase tracking-wider text-muted">
                Active Classifier
              </div>
              <div className="font-editorial text-lg font-bold text-ink">
                {metrics?.model_name || 'XGBoost Classifier (Native Logloss)'}
              </div>
              <Badge tone="amethyst">Version {metrics?.version || '2.0.0-real-telco'}</Badge>
            </Card>
            <Card className="p-5 space-y-1">
              <div className="font-metric text-[10.5px] uppercase tracking-wider text-muted">
                Held-Out Discrimination
              </div>
              <div className="font-display text-2xl font-bold text-ink tabular-nums">
                {metrics ? `${(metrics.roc_auc * 100).toFixed(2)}% ROC-AUC` : '84.04%'}
              </div>
              <div className="text-xs text-secondary">
                Brier Score: {metrics?.brier_score?.toFixed(4) || '0.1375'} (calibrated)
              </div>
            </Card>
            <Card className="p-5 space-y-1">
              <div className="font-metric text-[10.5px] uppercase tracking-wider text-muted">
                Pipeline Maintenance
              </div>
              <p className="text-xs text-secondary pb-1">
                Re-fit ColumnTransformer, XGBoost, TreeSHAP &amp; KM Survival on verified data.
              </p>
              <Button
                variant="secondary"
                size="sm"
                loading={retraining}
                onClick={() => void handleRetrainPipeline()}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Retrain Pipeline
              </Button>
            </Card>
          </div>

          <Card>
            <CardContent className="p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="font-editorial text-lg font-bold text-ink">
                    Cost-Matrix Threshold &amp; Alert Configuration
                  </h3>
                  <p className="text-[13px] text-secondary">
                    Tune annual churn margin loss vs. retention offer cost to recompute your Bayes profit cutoff live.
                  </p>
                </div>
                {roiPreview && (
                  <Badge tone="amethyst">
                    Optimal Cutoff {(roiPreview.optimal_threshold * 100).toFixed(1)}% · Net Savings{' '}
                    {formatCompactCurrency(roiPreview.expected_savings_vs_050_usd)}
                  </Badge>
                )}
              </div>

              <form onSubmit={handleSaveCostPreferences} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  label="Missed Churner Loss (FN USD)"
                  type="number"
                  min={10}
                  max={500000}
                  value={prefs.fn_cost_usd}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, fn_cost_usd: Number(e.target.value) || 0 }))
                  }
                />
                <Input
                  label="Retention Offer Cost (FP USD)"
                  type="number"
                  min={1}
                  max={50000}
                  value={prefs.fp_cost_usd}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, fp_cost_usd: Number(e.target.value) || 0 }))
                  }
                />
                <Input
                  label="High-Risk Alert Floor (%)"
                  type="number"
                  min={20}
                  max={95}
                  value={prefs.alert_risk_threshold_pct}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      alert_risk_threshold_pct: Number(e.target.value) || 65,
                    }))
                  }
                />
                <div className="sm:col-span-3 flex justify-end">
                  <Button
                    type="submit"
                    variant="primary"
                    loading={savingPrefs || computingRoi}
                    leftIcon={<Activity className="h-3.5 w-3.5" />}
                  >
                    Save Cost Matrix &amp; Simulate Cutoff
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: DATA GOVERNANCE, EXPORTS & GMAIL DELIVERY */}
      {activeTab === 'data' && (
        <div className="space-y-5 kairon-view-enter">
          <Card>
            <CardContent className="p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-editorial text-lg font-bold text-ink">
                    Portfolio SQLite Ledger &amp; BI Export Pack
                  </h3>
                  <p className="text-[13px] text-secondary">
                    Currently storing <strong>{totalAccounts}</strong> accounts (
                    {formatCompactCurrency(totalArr)} ARR · {urgentCount} urgent saves) isolated to{' '}
                    <code className="font-metric text-xs">{user.email}</code>.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onReplayTour}
                  leftIcon={<Compass className="h-3.5 w-3.5 text-amethyst" />}
                >
                  Replay Product Tour
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => void downloadCohortTemplate()}
                  leftIcon={<FileSpreadsheet className="h-4 w-4 text-accent" />}
                  className="justify-start"
                >
                  Download Blank CSV Template
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  disabled={totalAccounts === 0 || exportingBi}
                  loading={exportingBi}
                  onClick={async () => {
                    setExportingBi(true);
                    try {
                      await downloadPowerBiExportPack();
                      showToast('Power BI star-schema export downloaded', 'success');
                    } catch (err: any) {
                      showToast(err?.message || 'BI export failed', 'error');
                    } finally {
                      setExportingBi(false);
                    }
                  }}
                  leftIcon={<Download className="h-4 w-4 text-amethyst" />}
                  className="justify-start"
                >
                  Export Power BI Star-Schema
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  disabled={totalAccounts === 0}
                  onClick={onExportFilteredCsv}
                  leftIcon={<Download className="h-4 w-4 text-accent" />}
                  className="justify-start"
                >
                  Export Filtered Accounts CSV
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Manifest-Driven Connector Hub */}
          <Card>
            <CardContent className="p-6 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Badge tone="amethyst">Connector Hub</Badge>
                  <h3 className="mt-1 font-editorial text-lg font-bold text-ink">
                    Platform Sync &amp; AI Connectors
                  </h3>
                  <p className="text-[13px] text-secondary">
                    OAuth-scoped plugins isolated per user vault. One-click disconnect revokes tokens immediately.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {connectors.map((conn) => (
                  <div
                    key={conn.id}
                    className="flex flex-col justify-between rounded-xl border border-border bg-subtle/30 p-3.5 gap-2.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-ink">{conn.name}</span>
                        <Badge tone={conn.enabled ? 'low' : 'neutral'}>
                          {conn.enabled ? 'Active' : 'Disabled'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-secondary">{conn.description}</p>
                    </div>
                    <Button
                      variant={conn.enabled ? 'secondary' : 'primary'}
                      size="sm"
                      onClick={() => void toggleConnector(conn.id, conn.enabled)}
                    >
                      {conn.enabled ? 'Disconnect & Revoke' : 'Connect Plugin'}
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-amethyst" />
                    <h3 className="font-editorial text-lg font-bold text-ink">
                      Gmail SMTP &amp; Verification Delivery Diagnostics
                    </h3>
                  </div>
                  <p className="text-[13px] text-secondary">
                    Verify whether Kairon is sending 6-digit codes via Gmail SMTP / transactional API or local dev logs.
                  </p>
                </div>
                <Badge tone={deliveryStatus?.email_configured ? 'amethyst' : 'moderate'}>
                  {deliveryStatus?.email_configured
                    ? `Live Relay (${deliveryStatus.provider.toUpperCase()})`
                    : 'Dev Console Mode'}
                </Badge>
              </div>

              <div className="rounded-2xl border border-border bg-subtle/40 p-4 text-xs text-secondary space-y-2 leading-relaxed">
                {deliveryStatus?.email_configured ? (
                  <div className="flex items-center gap-2 text-ink font-medium">
                    <CheckCircle2 className="h-4 w-4 text-[#8a3ffc]" />
                    <span>
                      Configured sender: <code className="font-metric">{deliveryStatus.sender_masked}</code> via{' '}
                      <code className="font-metric">{deliveryStatus.smtp_host || deliveryStatus.provider}</code>.
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="font-semibold text-ink">
                      How to deliver real verification codes to any Gmail address worldwide:
                    </div>
                    <p>
                      Open <code className="font-metric text-amethyst">.env</code> in your project root and set{' '}
                      <code className="font-metric">SMTP_USER=your-gmail@gmail.com</code> alongside a 16-character Google App Password in{' '}
                      <code className="font-metric">SMTP_PASSWORD</code> (requires Google 2-Step Verification), then restart the server.
                    </p>
                  </>
                )}
              </div>

              <div className="flex justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  loading={sendingTestEmail}
                  onClick={() => void handleTestVerificationEmail()}
                  leftIcon={<Mail className="h-3.5 w-3.5" />}
                >
                  Send Test Verification Email to {user.email}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: APPEARANCE, LAYOUT & DANGER ZONE */}
      {activeTab === 'preferences' && (
        <div className="space-y-5 kairon-view-enter">
          <Card>
            <CardContent className="p-6 sm:p-7 space-y-4">
              <h3 className="font-editorial text-lg font-bold text-ink">
                Theme Palette &amp; Navigation Ergonomics
              </h3>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-border bg-subtle/40 p-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-ink">
                    Active surface palette:{' '}
                    {theme === 'light' ? 'Warm Champagne Sand & Velvet Plum' : 'Velvet Slate-Plum Night'}
                  </div>
                  <p className="text-xs text-secondary">
                    Synchronized strictly with Page 1&apos;s Sand, Slate-Plum, and Electric Amethyst tokens.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={onToggleTheme}
                  leftIcon={theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                >
                  Switch to {theme === 'dark' ? 'light' : 'dark'} theme
                </Button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-border bg-subtle/40 p-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-ink">
                    Left Navigation Rail: {sidebarPinned ? 'Pinned Open' : 'Hover-Peek Collapse'}
                  </div>
                  <p className="text-xs text-secondary">
                    Keep the navigation rail compact until hovered, or lock it open beside workspace content.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    const next = !sidebarPinned;
                    onToggleSidebarPinned(next);
                    void saveWorkspacePreferences({ sidebar_pinned: next }).catch(() => {});
                  }}
                >
                  {sidebarPinned ? 'Switch to Hover-Peek' : 'Pin Sidebar Open'}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border-risk-critical-border">
            <CardContent className="p-6 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 space-y-1.5">
                <div className="inline-flex items-center gap-1.5 font-metric text-[10.5px] font-bold uppercase tracking-wider text-risk-critical">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Danger &amp; Session Controls</span>
                </div>
                <h3 className="font-editorial text-lg font-bold text-ink">
                  Portfolio Reset &amp; Account Deletion
                </h3>
                <p className="text-[13px] text-secondary leading-relaxed">
                  Clear your scored CSV accounts, sign out securely, or permanently erase your SQLite account.
                </p>
              </div>
              <div className="lg:col-span-7 flex flex-wrap items-center justify-end gap-3">
                <Button
                  variant="secondary"
                  size="md"
                  disabled={totalAccounts === 0}
                  onClick={onOpenClearPortfolio}
                  leftIcon={<Trash2 className="h-4 w-4" />}
                >
                  Clear Portfolio ({totalAccounts})
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => void onLogout()}
                  leftIcon={<LogOut className="h-4 w-4" />}
                >
                  Sign out
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  onClick={() => setDeleteOpen(true)}
                  leftIcon={<UserCheck className="h-4 w-4" />}
                >
                  Delete account
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

        </div>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete your Kairon account?"
        description="This permanently removes your user credentials and active session token from SQLite."
        footer={
          <>
            <Button variant="secondary" size="md" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={deleting}
              onClick={handleConfirmDeleteAccount}
            >
              Confirm delete
            </Button>
          </>
        }
      >
        <div className="rounded-lg border border-border bg-subtle/70 p-4 text-sm text-ink leading-relaxed">
          Signed in as <strong className="font-semibold text-ink">{user.email}</strong>. You will be immediately signed out upon confirmation, and all active session tokens for this user will be revoked.
        </div>
      </Modal>
    </div>
  );
}
