import { FormEvent, useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  Copy,
  Maximize2,
  Minimize2,
  Pin,
  RotateCcw,
  Send,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { Badge, Button, Drawer, Input, showToast } from '../ui';

const STARTER_PROMPTS = [
  'Which accounts are at highest risk and why?',
  'Flag early-warning usage anomalies across my accounts',
  'Draft an outreach email for the top at-risk account',
  'Summarize 12M survival and ARR risk exposure',
];

type ProviderChoice = 'auto' | 'claude' | 'chatgpt';

interface CopilotThread {
  id: string;
  title: string;
  pinned?: boolean;
  provider: string;
  prompt: string;
  answer: string;
  citations: Array<{ template_id: string; sql: string; row_count: number }>;
  suggested_actions: Array<{ id: string; label: string; requires_approval: boolean }>;
  createdAt: string;
}

export function RetentionCopilotDrawer({
  open,
  onClose,
  accountCount = 0,
}: {
  open: boolean;
  onClose: () => void;
  accountCount?: number;
}) {
  const [query, setQuery] = useState('');
  const [provider, setProvider] = useState<ProviderChoice>('auto');
  const [fullScreen, setFullScreen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeConnectors, setActiveConnectors] = useState(0);
  const [providerStatus, setProviderStatus] = useState<Record<string, { configured: boolean }>>({});
  const [threads, setThreads] = useState<CopilotThread[]>(() => {
    try {
      const raw = localStorage.getItem('kairon_copilot_threads');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [showQuerySql, setShowQuerySql] = useState(false);
  const [approvedActions, setApprovedActions] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    fetch('/api/ai/copilot/status', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.providers) setProviderStatus(data.providers);
        if (Array.isArray(data?.connectors)) {
          setActiveConnectors(data.connectors.filter((c: { enabled: boolean }) => c.enabled).length);
        }
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    try {
      localStorage.setItem('kairon_copilot_threads', JSON.stringify(threads.slice(0, 20)));
    } catch {
      // ignore storage quota
    }
  }, [threads]);

  const activeThread = threads.find((t) => t.id === activeThreadId) || threads[0] || null;

  async function runQuery(text: string) {
    const clean = text.trim();
    if (!clean) return;
    setLoading(true);
    try {
      const resp = await fetch('/api/ai/copilot/stream', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: clean, provider }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err?.detail || 'Copilot query failed');
      }
      const data = await resp.json();
      const newThread: CopilotThread = {
        id: `thr-${Date.now()}`,
        title: clean.slice(0, 48),
        provider: data.provider || provider,
        prompt: clean,
        answer: data.answer || '',
        citations: data.citations || [],
        suggested_actions: data.suggested_actions || [],
        createdAt: new Date().toISOString(),
      };
      setThreads((prev) => [newThread, ...prev].slice(0, 20));
      setActiveThreadId(newThread.id);
      setQuery('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Copilot query failed', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleApproveAction(actionId: string, label: string) {
    try {
      const resp = await fetch('/api/ai/copilot/approve', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action_id: actionId }),
      });
      if (!resp.ok) throw new Error('Approval failed');
      setApprovedActions((prev) => ({ ...prev, [`${activeThread?.id}:${actionId}`]: true }));
      showToast(`Approved & logged: ${label}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action approval failed', 'error');
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void runQuery(query);
  }

  const togglePin = (id: string) => {
    setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t)));
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="AI Retention Copilot"
      subtitle="Read-only assistant grounded strictly in your signed-in SQLite portfolio, XGBoost & TreeSHAP"
      headerBadge={<Badge tone="accent">Scoped SQL</Badge>}
      widthClass={fullScreen ? 'max-w-5xl' : 'max-w-2xl'}
    >
      <div className="space-y-4">
        {/* Top Bar: Model Switcher + Full-screen toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-subtle/40 px-3 py-2">
          <div className="flex items-center gap-1.5" role="group" aria-label="Copilot model switcher">
            {(['auto', 'claude', 'chatgpt'] as ProviderChoice[]).map((p) => {
              const online =
                p === 'auto'
                  ? true
                  : p === 'claude'
                    ? providerStatus.anthropic?.configured
                    : providerStatus.openai?.configured;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProvider(p)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase transition-colors ${
                    provider === p
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'text-secondary hover:bg-subtle'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      online ? 'bg-[var(--status-green)]' : 'bg-muted'
                    }`}
                  />
                  {p === 'auto' ? 'Auto' : p === 'claude' ? 'Claude' : 'ChatGPT'}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setFullScreen((f) => !f)}
            aria-label={fullScreen ? 'Exit full screen' : 'Expand Copilot Studio'}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 font-mono text-[10px] text-secondary hover:text-ink"
          >
            {fullScreen ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            {fullScreen ? 'Docked' : 'Studio'}
          </button>
        </div>

        {/* Context Bar */}
        <div className="rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-[10.5px] text-secondary">
          Portfolio: {accountCount} accounts · Model: XGBoost 84.0% · Connectors: {activeConnectors} active
        </div>

        {/* Info Card */}
        <div className="rounded-xl border border-border bg-subtle/40 p-3.5 text-xs text-secondary flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <div className="font-medium text-ink">Per-User Scoped SQL + TreeSHAP Engine</div>
            <p className="mt-0.5 text-muted">
              Queries run read-only SQL strictly against your authenticated workspace. CSV strings stay inert data.
            </p>
          </div>
        </div>

        {/* Quick Prompts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {STARTER_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setQuery(p);
                void runQuery(p);
              }}
              className="rounded-xl border border-border bg-surface p-2.5 text-left text-xs font-medium text-ink transition-colors hover:border-[var(--brand-purple)] hover:bg-subtle/50"
            >
              {p}
            </button>
          ))}
        </div>

        {/* Prompt Form */}
        <form onSubmit={handleSubmit} className="flex gap-2">
          <Input
            placeholder="Ask about your at-risk accounts, anomalies, or email drafts..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Ask AI Retention Copilot"
          />
          <Button type="submit" variant="primary" size="md" loading={loading} leftIcon={<Send className="h-3.5 w-3.5" />}>
            Ask
          </Button>
        </form>

        {/* Thread History Pills */}
        {threads.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {threads.slice(0, 5).map((t) => (
              <div
                key={t.id}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] ${
                  activeThread?.id === t.id
                    ? 'border-[var(--brand-purple)] bg-[var(--brand-purple-soft)] text-ink font-semibold'
                    : 'border-border bg-surface text-secondary'
                }`}
              >
                <button type="button" onClick={() => setActiveThreadId(t.id)} className="truncate max-w-[140px]">
                  {t.title}
                </button>
                <button
                  type="button"
                  aria-label="Pin conversation"
                  onClick={() => togglePin(t.id)}
                  className={t.pinned ? 'text-[var(--brand-purple)]' : 'text-muted hover:text-ink'}
                >
                  <Pin className="h-2.5 w-2.5" />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {/* Active Response */}
        {activeThread ? (
          <div className="space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-subtle">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-[var(--brand-purple)]" />
                <span className="font-mono text-[10.5px] font-semibold uppercase text-muted">
                  Provider: {activeThread.provider}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Copy response"
                  onClick={() => {
                    void navigator.clipboard?.writeText(activeThread.answer);
                    showToast('Copied response', 'success');
                  }}
                  className="rounded-md p-1 text-muted hover:bg-subtle hover:text-ink"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Regenerate response"
                  onClick={() => void runQuery(activeThread.prompt)}
                  className="rounded-md p-1 text-muted hover:bg-subtle hover:text-ink"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Helpful"
                  onClick={() => showToast('Feedback recorded', 'info')}
                  className="rounded-md p-1 text-muted hover:bg-subtle hover:text-ink"
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Not helpful"
                  onClick={() => showToast('Feedback recorded', 'info')}
                  className="rounded-md p-1 text-muted hover:bg-subtle hover:text-ink"
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="whitespace-pre-wrap text-xs leading-relaxed text-ink">
              {activeThread.answer}
            </div>

            {/* Show Query Accordion */}
            {activeThread.citations.length > 0 ? (
              <div className="border-t border-border pt-2">
                <button
                  type="button"
                  onClick={() => setShowQuerySql((s) => !s)}
                  className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-[var(--brand-purple)]"
                >
                  <ChevronDown className={`h-3 w-3 transition-transform ${showQuerySql ? 'rotate-180' : ''}`} />
                  Show query ({activeThread.citations.length} allow-listed SQL views)
                </button>
                {showQuerySql ? (
                  <div className="mt-2 space-y-1.5 rounded-xl bg-subtle/50 p-2.5 font-mono text-[10px] text-secondary">
                    {activeThread.citations.map((c) => (
                      <div key={c.template_id}>
                        <div className="font-bold text-ink">
                          {c.template_id} ({c.row_count} rows)
                        </div>
                        <div className="break-all opacity-80">{c.sql}</div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Human-in-the-loop Approve Actions */}
            {activeThread.suggested_actions.length > 0 ? (
              <div className="border-t border-border pt-3">
                <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                  HUMAN-IN-THE-LOOP ACTIONS (REQUIRES APPROVAL)
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeThread.suggested_actions.map((act) => {
                    const isDone = approvedActions[`${activeThread.id}:${act.id}`];
                    return (
                      <button
                        key={act.id}
                        type="button"
                        disabled={isDone}
                        onClick={() => void handleApproveAction(act.id, act.label)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                          isDone
                            ? 'border-[var(--status-green)]/40 bg-[var(--risk-low-bg)] text-[var(--risk-low)]'
                            : 'border-[var(--brand-purple)]/40 bg-[var(--brand-purple-soft)] text-[var(--brand-purple)] hover:bg-[var(--brand-purple)] hover:text-white'
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {isDone ? `${act.label} (Approved)` : `Approve: ${act.label}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}
