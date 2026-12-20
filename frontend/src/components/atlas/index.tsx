import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  GitBranch,
  Layers,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';

export interface OrbitAccountPoint {
  customer_id: string;
  company_name?: string;
  churn_probability: number;
  risk_tier: string;
  monthly_charges: number;
  horizon_months?: 3 | 6 | 12;
  top_driver?: string;
}

export function CountUpMetric({
  value,
  decimals = 0,
  suffix = '',
  prefix = '',
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
}) {
  const reducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (reducedMotion) {
      setDisplay(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const duration = 900;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      setDisplay(value * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reducedMotion]);

  return (
    <span className="tabular-nums">
      {prefix}
      {display.toFixed(decimals)}
      {suffix}
    </span>
  );
}

/* ============================================================================
   1. COMMAND ORBIT — Concentric 3M / 6M / 12M retention horizon map
   ============================================================================ */
export function CommandOrbit({
  accounts,
  onUploadCsv,
  onSelectAccount,
}: {
  accounts: OrbitAccountPoint[];
  onUploadCsv?: () => void;
  onSelectAccount?: (accountId: string) => void;
}) {
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState<OrbitAccountPoint | null>(null);

  const plotted = useMemo(() => {
    return accounts.slice(0, 48).map((acc, idx) => {
      const prob = Math.max(0.02, Math.min(0.98, acc.churn_probability || 0.1));
      // Higher risk sits closer to inner 3M urgent ring; lower risk sits toward 12M ring
      const radius = 42 + (1 - prob) * 86;
      const angle = ((idx * 137.5) % 360) * (Math.PI / 180);
      const cx = 160 + Math.cos(angle) * radius;
      const cy = 160 + Math.sin(angle) * radius;
      const dotR = Math.max(4, Math.min(9.5, 3.5 + (acc.monthly_charges || 100) / 140));
      const color =
        prob >= 0.45
          ? 'var(--risk-terracotta)'
          : prob >= 0.2
            ? 'var(--brand-purple)'
            : 'var(--status-green)';
      return { acc, cx, cy, dotR, color };
    });
  }, [accounts]);

  return (
    <div className="relative flex flex-col items-center justify-center rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)]/80 p-5 shadow-[var(--shadow-card)] backdrop-blur-sm">
      <div className="mb-2 flex w-full items-center justify-between">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
          RETENTION ORBIT · 3M / 6M / 12M
        </span>
        <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)] tabular-nums">
          {accounts.length} {accounts.length === 1 ? 'ACCOUNT' : 'ACCOUNTS'}
        </span>
      </div>

      <div className="relative flex h-[280px] w-[280px] items-center justify-center sm:h-[310px] sm:w-[310px]">
        <svg
          viewBox="0 0 320 320"
          className="h-full w-full overflow-visible"
          role="img"
          aria-label={
            accounts.length === 0
              ? 'Empty retention orbit waiting for customer CSV upload'
              : `Retention orbit displaying ${plotted.length} accounts across 3, 6, and 12 month horizons`
          }
        >
          <defs>
            <radialGradient id="orbit-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--brand-purple)" stopOpacity="0.18" />
              <stop offset="70%" stopColor="var(--status-green)" stopOpacity="0.06" />
              <stop offset="100%" stopColor="transparent" stopOpacity="0" />
            </radialGradient>
          </defs>

          <circle cx="160" cy="160" r="136" fill="url(#orbit-glow)" />

          {/* Concentric Horizon Rings */}
          {[
            { r: 46, label: '3M' },
            { r: 88, label: '6M' },
            { r: 130, label: '12M' },
          ].map((ring) => (
            <g key={ring.label}>
              <circle
                cx="160"
                cy="160"
                r={ring.r}
                fill="none"
                stroke="var(--border-default)"
                strokeWidth="1.2"
                strokeDasharray={accounts.length === 0 ? '5 6' : undefined}
              />
              <text
                x="160"
                y={160 - ring.r - 5}
                textAnchor="middle"
                fill="var(--text-muted)"
                className="font-mono text-[9.5px] font-semibold"
              >
                {ring.label}
              </text>
            </g>
          ))}

          {/* Crosshair axes */}
          <line
            x1="24"
            y1="160"
            x2="296"
            y2="160"
            stroke="var(--border-default)"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          <line
            x1="160"
            y1="24"
            x2="160"
            y2="296"
            stroke="var(--border-default)"
            strokeOpacity="0.45"
            strokeWidth="1"
          />

          {/* Account Nodes */}
          {plotted.map(({ acc, cx, cy, dotR, color }, idx) => (
            <motion.circle
              key={acc.customer_id}
              cx={cx}
              cy={cy}
              r={dotR}
              fill={color}
              fillOpacity={0.9}
              stroke="var(--bg-surface)"
              strokeWidth="1.8"
              initial={reducedMotion ? false : { scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 260, damping: 20, delay: idx * 0.015 }
              }
              className="cursor-pointer transition-transform hover:scale-125"
              onMouseEnter={() => setHovered(acc)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSelectAccount?.(acc.customer_id)}
            />
          ))}
        </svg>

        {accounts.length === 0 ? (
          <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)]/95 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)] shadow-sm">
              waiting for your CSV
            </span>
            {onUploadCsv ? (
              <button
                type="button"
                onClick={onUploadCsv}
                className={`mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-foreground)] shadow-md transition-transform hover:-translate-y-0.5 active:scale-[0.98] ${
                  !reducedMotion ? 'ring-4 ring-[var(--brand-purple-glow)]' : ''
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload CSV
              </button>
            ) : null}
          </div>
        ) : null}

        {hovered ? (
          <div className="pointer-events-none absolute bottom-2 left-2 right-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 p-2.5 text-left shadow-lg backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {hovered.company_name || hovered.customer_id}
              </span>
              <span className="font-mono text-[11px] font-bold text-[var(--brand-purple)] tabular-nums">
                {(hovered.churn_probability * 100).toFixed(1)}% risk
              </span>
            </div>
            <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)]">
              <span>${Math.round(hovered.monthly_charges).toLocaleString()}/mo MRR</span>
              <span>{hovered.top_driver || hovered.risk_tier}</span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ============================================================================
   2. TICKER RIBBON — Continuous 4-cell KPI ribbon with dividers & sparklines
   ============================================================================ */
export interface TickerItem {
  label: string;
  value: string;
  badge: string;
  detail: string;
}

export function TickerRibbon({ items }: { items: TickerItem[] }) {
  return (
    <div className="grid grid-cols-1 divide-y divide-[var(--border-default)] overflow-hidden rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-subtle)] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
      {items.map((item, idx) => (
        <div
          key={item.label}
          className="group relative flex flex-col justify-between p-5 transition-colors hover:bg-[var(--bg-elevated)]/60"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
              {item.label}
            </span>
            <span className="rounded-full border border-[var(--border-default)] bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
              {item.badge}
            </span>
          </div>
          <div className="mt-2.5 flex items-end justify-between gap-3">
            <span className="font-sans text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
              {item.value}
            </span>
            {/* Tiny sparkline texture */}
            <svg width="48" height="18" viewBox="0 0 48 18" aria-hidden="true" className="opacity-70">
              <polyline
                fill="none"
                stroke={idx % 2 === 0 ? 'var(--brand-purple)' : 'var(--status-green)'}
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={
                  idx === 0
                    ? '2,14 12,11 22,12 32,6 46,3'
                    : idx === 1
                      ? '2,10 14,10 26,7 36,8 46,4'
                      : idx === 2
                        ? '2,15 14,9 24,11 36,5 46,4'
                        : '2,13 15,13 28,11 38,9 46,8'
                }
              />
            </svg>
          </div>
          <p className="mt-1.5 text-xs text-[var(--text-muted)]">{item.detail}</p>
        </div>
      ))}
    </div>
  );
}

/* ============================================================================
   3. MODEL TRUST PANEL — Merges Calibrated ML + Drift & Survival
   ============================================================================ */
export function ModelTrustPanel({
  aucPercent = 84.0,
  onScoreProfile,
  onOpenFairness,
}: {
  aucPercent?: number;
  onScoreProfile?: () => void;
  onOpenFairness?: () => void;
}) {
  const [tab, setTab] = useState<'ml' | 'drift'>('ml');
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - aucPercent / 100);

  return (
    <div className="rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3">
        <div>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            MODEL TRUST
          </span>
          <h3 className="font-serif text-lg font-bold text-[var(--text-primary)]">
            Calibrated ML &amp; <span className="italic text-[var(--brand-purple)]">Drift</span>
          </h3>
        </div>
        <div
          role="tablist"
          aria-label="Model trust sections"
          className="inline-flex rounded-full border border-[var(--border-default)] bg-[var(--bg-canvas)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ml'}
            onClick={() => setTab('ml')}
            className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold transition-colors ${
              tab === 'ml'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Calibrated ML
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'drift'}
            onClick={() => setTab('drift')}
            className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold transition-colors ${
              tab === 'drift'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Drift &amp; Survival
          </button>
        </div>
      </div>

      {tab === 'ml' ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative flex h-20 w-20 items-center justify-center">
              <svg viewBox="0 0 88 88" className="h-20 w-20 -rotate-90">
                <circle
                  cx="44"
                  cy="44"
                  r={radius}
                  fill="none"
                  stroke="var(--border-default)"
                  strokeWidth="7"
                />
                <circle
                  cx="44"
                  cy="44"
                  r={radius}
                  fill="none"
                  stroke="var(--brand-purple)"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <span className="absolute font-sans text-sm font-bold text-[var(--text-primary)] tabular-nums">
                {aucPercent.toFixed(1)}%
              </span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-sans text-base font-semibold text-[var(--text-primary)]">
                  {aucPercent.toFixed(1)}% AUC
                </span>
                <span className="rounded-full bg-[var(--brand-purple-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--brand-purple)]">
                  XGBoost
                </span>
              </div>
              <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
                5-fold CV · Brier 0.1375
              </p>
            </div>
          </div>
          {onScoreProfile ? (
            <button
              type="button"
              onClick={onScoreProfile}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-foreground)] transition-transform hover:-translate-y-0.5"
            >
              Score Profile <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--status-green)]">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-sans text-base font-semibold text-[var(--text-primary)]">
                  TreeSHAP + KM
                </span>
                <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
                  Greenwood CI
                </span>
              </div>
              <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
                PSI drift check &amp; fairness ready
              </p>
            </div>
          </div>
          {onOpenFairness ? (
            <button
              type="button"
              onClick={onOpenFairness}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition-transform hover:-translate-y-0.5"
            >
              ROI &amp; Fairness <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   4. PIPELINE CIRCUIT — Interactive 5-stage execution path
   ============================================================================ */
export interface PipelineStage {
  step: string;
  tag: string;
  title: string;
  subtitle: string;
}

const DEFAULT_PIPELINE_STAGES: PipelineStage[] = [
  { step: '01', tag: 'INGEST', title: 'Alias Normalization', subtitle: '12 canonical features' },
  { step: '02', tag: 'AUDIT', title: 'PSI / KS Drift Check', subtitle: 'Missingness & range gate' },
  { step: '03', tag: 'PREDICT', title: 'Calibrated XGBoost', subtitle: 'Cost-optimal threshold' },
  { step: '04', tag: 'EXPLAIN', title: 'TreeSHAP + Anomalies', subtitle: 'Per-account drivers' },
  { step: '05', tag: 'RETAIN', title: 'KM Survival & Saves', subtitle: '3M / 6M / 12M ARR' },
];

export function PipelineCircuit({
  active = false,
  stages = DEFAULT_PIPELINE_STAGES,
}: {
  active?: boolean;
  stages?: PipelineStage[];
}) {
  const reducedMotion = useReducedMotion();
  const [selectedIdx, setSelectedIdx] = useState<number>(0);

  return (
    <div className="rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-serif text-lg font-bold text-[var(--text-primary)]">
            Active Intelligence Pipeline
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Real-time execution path triggered when your CSV or single account enters Kairon
          </p>
        </div>
        <span className="rounded-full border border-[var(--border-default)] bg-[var(--brand-purple-soft)] px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--brand-purple)]">
          5-STAGE INFERENCE
        </span>
      </div>

      <div className="relative grid grid-cols-1 gap-3 md:grid-cols-5">
        {stages.map((st, idx) => {
          const isSelected = selectedIdx === idx;
          return (
            <button
              key={st.step}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              onMouseEnter={() => setSelectedIdx(idx)}
              className={`group relative flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
                isSelected
                  ? 'border-[var(--brand-purple)] bg-[var(--brand-purple-soft)]/60 shadow-sm'
                  : 'border-[var(--border-default)] bg-[var(--bg-elevated)]/60 hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-purple)]">
                  {st.step} {st.tag}
                </span>
                {active && !reducedMotion ? (
                  <motion.span
                    animate={{ scale: [1, 1.35, 1], opacity: [0.6, 1, 0.6] }}
                    transition={{ duration: 1.4, repeat: Infinity, delay: idx * 0.2 }}
                    className="h-2 w-2 rounded-full bg-[var(--status-green)]"
                  />
                ) : (
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isSelected ? 'bg-[var(--brand-purple)]' : 'bg-[var(--border-default)]'
                    }`}
                  />
                )}
              </div>
              <div className="mt-2 font-sans text-sm font-semibold text-[var(--text-primary)]">
                {st.title}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                {st.subtitle}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   5. RADIAL DRIVERS — Lollipop / spoke representation of churn weights
   ============================================================================ */
export interface DriverWeight {
  label: string;
  pct: number;
}

const DEFAULT_DRIVERS: DriverWeight[] = [
  { label: 'Contract Term', pct: 42.1 },
  { label: 'Contract Tenure (Months)', pct: 27.7 },
  { label: 'Monthly Charges (MRR)', pct: 25.8 },
  { label: 'Payment Method', pct: 2.2 },
  { label: 'Dedicated Tech Support', pct: 1.6 },
  { label: 'Service / Feature Adoption Rate', pct: 0.6 },
];

export function RadialDrivers({
  drivers = DEFAULT_DRIVERS,
  onSelectDriver,
}: {
  drivers?: DriverWeight[];
  onSelectDriver?: (driver: DriverWeight) => void;
}) {
  const [activeLabel, setActiveLabel] = useState<string>(drivers[0]?.label || '');
  const maxPct = Math.max(...drivers.map((d) => d.pct), 1);

  return (
    <div className="rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-serif text-lg font-bold text-[var(--text-primary)]">
            Trained Model Churn Drivers
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Real feature weights learned from 5,634 held-out training profiles
          </p>
        </div>
        <span className="rounded-full border border-[var(--border-default)] bg-[var(--accent-soft)] px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-primary)]">
          Empirical Signals
        </span>
      </div>

      <div className="space-y-3" role="list" aria-label="Trained model churn driver weights">
        {drivers.map((d, idx) => {
          const isActive = activeLabel === d.label;
          const barWidth = Math.max(4, (d.pct / maxPct) * 100);
          return (
            <button
              key={d.label}
              type="button"
              role="listitem"
              onMouseEnter={() => {
                setActiveLabel(d.label);
                onSelectDriver?.(d);
              }}
              onClick={() => {
                setActiveLabel(d.label);
                onSelectDriver?.(d);
              }}
              className={`block w-full rounded-xl p-2 text-left transition-colors ${
                isActive ? 'bg-[var(--bg-elevated)]' : 'hover:bg-[var(--bg-elevated)]/50'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-primary)]">{d.label}</span>
                <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                  {d.pct.toFixed(1)}%
                </span>
              </div>
              <div className="relative mt-2 flex h-2.5 items-center rounded-full bg-[var(--bg-canvas)]">
                <div
                  style={{ width: `${barWidth}%` }}
                  className="h-1.5 rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--brand-purple)] transition-all duration-300"
                />
                <span
                  style={{ left: `calc(${barWidth}% - 5px)` }}
                  className={`absolute h-3 w-3 rounded-full border-2 border-[var(--bg-surface)] transition-transform ${
                    idx === 0 || isActive ? 'scale-125 bg-[var(--brand-purple)]' : 'bg-[var(--accent)]'
                  }`}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   6. INTERACTIVE ROC CURVE — Draggable cutoff handle moves CUTOFF % live
   ============================================================================ */
export function InteractiveRocCurve({
  rocAuc = 0.84,
  prAuc = 0.651,
  initialCutoff = 9,
}: {
  rocAuc?: number;
  prAuc?: number;
  initialCutoff?: number;
}) {
  const [cutoff, setCutoff] = useState(initialCutoff);

  // Curve points (FPR, TPR) smoothly approximating AUC 0.840
  const curvePoints = useMemo(
    () => [
      { fpr: 0.0, tpr: 0.0, c: 95 },
      { fpr: 0.04, tpr: 0.28, c: 55 },
      { fpr: 0.1, tpr: 0.51, c: 32 },
      { fpr: 0.18, tpr: 0.68, c: 18 },
      { fpr: 0.28, tpr: 0.8, c: 9 },
      { fpr: 0.44, tpr: 0.89, c: 5 },
      { fpr: 0.68, tpr: 0.96, c: 2 },
      { fpr: 1.0, tpr: 1.0, c: 0 },
    ],
    []
  );

  const selectedPoint = useMemo(() => {
    let best = curvePoints[4];
    let minDiff = Infinity;
    for (const pt of curvePoints) {
      const diff = Math.abs(pt.c - cutoff);
      if (diff < minDiff) {
        minDiff = diff;
        best = pt;
      }
    }
    return best;
  }, [cutoff, curvePoints]);

  const svgPath = useMemo(() => {
    return curvePoints
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${(24 + p.fpr * 252).toFixed(1)} ${(166 - p.tpr * 144).toFixed(1)}`)
      .join(' ');
  }, [curvePoints]);

  const hx = 24 + selectedPoint.fpr * 252;
  const hy = 166 - selectedPoint.tpr * 144;

  return (
    <div className="rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-serif text-lg font-bold text-[var(--text-primary)]">
            ROC Discrimination
          </h3>
          <p className="text-xs text-[var(--text-muted)]">Held-out test split (1,409 accounts)</p>
        </div>
        <span className="rounded-full bg-[var(--brand-purple-soft)] px-3 py-1 font-mono text-[11px] font-bold text-[var(--brand-purple)] tabular-nums">
          {(rocAuc * 100).toFixed(1)}% AUC
        </span>
      </div>

      <svg
        viewBox="0 0 300 184"
        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)]/60"
        role="img"
        aria-label={`ROC curve with AUC ${rocAuc.toFixed(3)} and interactive cutoff at ${cutoff}%`}
      >
        {/* Dashed Random Diagonal */}
        <line
          x1="24"
          y1="166"
          x2="276"
          y2="22"
          stroke="var(--border-default)"
          strokeDasharray="5 5"
          strokeWidth="1.2"
        />
        {/* ROC Path */}
        <path
          d={svgPath}
          fill="none"
          stroke="var(--brand-purple)"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        {/* Cutoff Marker */}
        <circle cx={hx} cy={hy} r="6.5" fill="var(--brand-purple)" stroke="var(--bg-surface)" strokeWidth="2.2" />
      </svg>

      <div className="mt-3">
        <label className="flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)]">
          <span>ADJUST RISK CUTOFF</span>
          <span className="font-semibold text-[var(--text-primary)] tabular-nums">
            TPR {(selectedPoint.tpr * 100).toFixed(0)}% · FPR {(selectedPoint.fpr * 100).toFixed(0)}%
          </span>
        </label>
        <input
          type="range"
          min={1}
          max={60}
          value={cutoff}
          onChange={(e) => setCutoff(Number(e.target.value))}
          aria-label="Decision risk cutoff percentage"
          className="mt-1.5 w-full accent-[var(--brand-purple)]"
        />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-2.5">
          <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">ROC-AUC</div>
          <div className="mt-0.5 font-sans text-base font-bold text-[var(--text-primary)] tabular-nums">
            {rocAuc.toFixed(3)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-2.5">
          <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">PR-AUC</div>
          <div className="mt-0.5 font-sans text-base font-bold text-[var(--text-primary)] tabular-nums">
            {prAuc.toFixed(3)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--brand-purple)]/40 bg-[var(--brand-purple-soft)]/60 p-2.5">
          <div className="font-mono text-[10px] uppercase text-[var(--brand-purple)]">CUTOFF</div>
          <div className="mt-0.5 font-sans text-base font-bold text-[var(--text-primary)] tabular-nums">
            {cutoff}%
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   7. SURVIVAL RIVER — Flowing streams for Month-to-Month / One-Year / Two-Year
   ============================================================================ */
export interface CohortStreamSpec {
  id: 'm2m' | '1y' | '2y';
  name: string;
  attrition12m: string;
  survival12m: string;
  survival24m: string;
  insight: string;
  ctaLabel: string;
}

const DEFAULT_COHORTS: CohortStreamSpec[] = [
  {
    id: 'm2m',
    name: 'Month-to-Month',
    attrition12m: '29.6%',
    survival12m: '70.4%',
    survival24m: '58.7%',
    insight:
      'Highest early hazard cohort. Converting Month-to-Month accounts to annual commitments yields the steepest churn reduction.',
    ctaLabel: 'Simulate Month-to-Month in What-If',
  },
  {
    id: '1y',
    name: 'One-Year',
    attrition12m: '0.7%',
    survival12m: '99.3%',
    survival24m: '94.1%',
    insight:
      'Low early hazard through Month 12; renewal sensitivity peaks 45 days before annual term expiration.',
    ctaLabel: 'Simulate One-Year in What-If',
  },
  {
    id: '2y',
    name: 'Two-Year',
    attrition12m: '0.0%',
    survival12m: '100.0%',
    survival24m: '98.2%',
    insight:
      'Anchor retention benchmark. Multi-year enterprise contracts lock in durable Net Revenue Retention.',
    ctaLabel: 'Simulate Two-Year in What-If',
  },
];

export function SurvivalRiver({
  onSimulateWhatIf,
}: {
  onSimulateWhatIf?: (cohortId: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<'m2m' | '1y' | '2y'>('m2m');
  const active = DEFAULT_COHORTS.find((c) => c.id === selectedId) || DEFAULT_COHORTS[0];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] lg:col-span-7">
        <div className="mb-3 flex items-center justify-between">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            SURVIVAL RIVER · 24-MONTH TRAJECTORY
          </span>
          <span className="font-mono text-[10px] text-[var(--text-muted)]">
            Hover or click stream
          </span>
        </div>

        <svg
          viewBox="0 0 420 150"
          className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)]/60"
          role="img"
          aria-label="Cohort survival river curves for Two-Year, One-Year, and Month-to-Month cohorts"
        >
          {/* Two-Year */}
          <path
            d="M 16 26 C 140 26, 260 28, 404 32"
            fill="none"
            stroke="var(--status-green)"
            strokeWidth={selectedId === '2y' ? 5 : 3}
            strokeOpacity={selectedId === '2y' ? 1 : 0.55}
            className="cursor-pointer transition-all"
            onMouseEnter={() => setSelectedId('2y')}
            onClick={() => setSelectedId('2y')}
          />
          {/* One-Year */}
          <path
            d="M 16 26 C 140 28, 250 34, 404 48"
            fill="none"
            stroke="var(--accent)"
            strokeWidth={selectedId === '1y' ? 5 : 3}
            strokeOpacity={selectedId === '1y' ? 1 : 0.55}
            className="cursor-pointer transition-all"
            onMouseEnter={() => setSelectedId('1y')}
            onClick={() => setSelectedId('1y')}
          />
          {/* Month-to-Month */}
          <path
            d="M 16 26 C 120 48, 230 92, 404 122"
            fill="none"
            stroke="var(--brand-purple)"
            strokeWidth={selectedId === 'm2m' ? 5.5 : 3.5}
            strokeOpacity={selectedId === 'm2m' ? 1 : 0.65}
            className="cursor-pointer transition-all"
            onMouseEnter={() => setSelectedId('m2m')}
            onClick={() => setSelectedId('m2m')}
          />
        </svg>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {DEFAULT_COHORTS.map((c) => (
            <button
              key={c.id}
              type="button"
              onMouseEnter={() => setSelectedId(c.id)}
              onClick={() => setSelectedId(c.id)}
              className={`rounded-xl border p-3 text-left transition-all ${
                selectedId === c.id
                  ? 'border-[var(--brand-purple)] bg-[var(--brand-purple-soft)]/50'
                  : 'border-[var(--border-default)] bg-[var(--bg-elevated)]/70 hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                {c.name}
              </div>
              <div className="mt-1 font-sans text-lg font-bold text-[var(--text-primary)] tabular-nums">
                {c.attrition12m}
              </div>
              <div className="font-mono text-[10px] text-[var(--text-muted)]">
                12M est. attrition
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Cohortly Spotlight */}
      <div className="flex flex-col justify-between rounded-[20px] border border-[var(--border-strong)]/40 bg-gradient-to-br from-[#0b2017] via-[#0f2a20] to-[#1a1236] p-5 text-[#faf6f0] shadow-[var(--shadow-popover)] lg:col-span-5">
        <div>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#b57cff]">
            COHORTLY SPOTLIGHT
          </span>
          <h4 className="mt-1 font-serif text-lg font-bold">
            {active.name} Cohort · Reference KM Greenwood survival benchmark
          </h4>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.06] p-3">
              <div className="font-mono text-[10px] uppercase text-[#9ebfb2]">12M KM SURVIVAL</div>
              <div className="mt-1 font-sans text-2xl font-bold tabular-nums">
                {active.survival12m}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.06] p-3">
              <div className="font-mono text-[10px] uppercase text-[#9ebfb2]">24M KM SURVIVAL</div>
              <div className="mt-1 font-sans text-2xl font-bold tabular-nums">
                {active.survival24m}
              </div>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-[#e6d3cb]">{active.insight}</p>
        </div>

        {onSimulateWhatIf ? (
          <button
            type="button"
            onClick={() => onSimulateWhatIf(active.id)}
            className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#efe3d4] px-4 py-2 text-xs font-semibold text-[#10241b] transition-transform hover:-translate-y-0.5"
          >
            {active.ctaLabel} <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

/* ============================================================================
   8. WORKSPACE ACTIVATION STEPPER — Unified empty-state guide
   ============================================================================ */
export function WorkspaceActivationStepper({
  title,
  description,
  requiredFields = ['monthly_charges', 'contract_type', 'tenure_months', 'nps_score'],
  onUploadCsv,
  onDownloadTemplate,
  onScoreSingle,
}: {
  title: string;
  description: string;
  requiredFields?: string[];
  onUploadCsv?: () => void;
  onDownloadTemplate?: () => void;
  onScoreSingle?: () => void;
}) {
  const steps = [
    { num: '1', label: 'Upload CSV', icon: Upload },
    { num: '2', label: 'Map headers', icon: FileSpreadsheet },
    { num: '3', label: 'Score', icon: Activity },
    { num: '4', label: 'Act', icon: CheckCircle2 },
  ];

  return (
    <div className="rounded-[24px] border border-dashed border-[var(--border-strong)]/60 bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-subtle)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--brand-purple)]">
          ACTIVATE YOUR WORKSPACE
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {steps.map((s, idx) => {
            const Icon = s.icon;
            return (
              <div
                key={s.num}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold ${
                  idx === 0
                    ? 'border-[var(--brand-purple)] bg-[var(--brand-purple-soft)] text-[var(--brand-purple)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>
                  {s.num} {s.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <h3 className="font-serif text-xl font-bold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1.5 max-w-3xl text-sm text-[var(--text-muted)]">{description}</p>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {requiredFields.map((field) => (
          <span
            key={field}
            className="rounded-full border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
          >
            {field}
          </span>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap gap-2.5">
        {onUploadCsv ? (
          <button
            type="button"
            onClick={onUploadCsv}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-foreground)] transition-transform hover:-translate-y-0.5"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Business CSV
          </button>
        ) : null}
        {onDownloadTemplate ? (
          <button
            type="button"
            onClick={onDownloadTemplate}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            Blank Header Template
          </button>
        ) : null}
        {onScoreSingle ? (
          <button
            type="button"
            onClick={onScoreSingle}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-transparent px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            Score Single Record
          </button>
        ) : null}
      </div>
    </div>
  );
}

/* ============================================================================
   9. PLAYBOOK KANBAN — Critical / High / In progress / Saved columns
   ============================================================================ */
export interface KanbanWorkflowCard {
  id: string;
  customer_id: string;
  company_name?: string;
  action_title: string;
  owner?: string;
  sla?: string;
  status: string;
  risk_tier: string;
  outcome?: string;
}

export function PlaybookKanban({
  items,
  onSelectCard,
}: {
  items: KanbanWorkflowCard[];
  onSelectCard?: (card: KanbanWorkflowCard) => void;
}) {
  const columns: { key: string; title: string; filter: (c: KanbanWorkflowCard) => boolean }[] = [
    {
      key: 'critical',
      title: 'Critical',
      filter: (c) =>
        c.status !== 'completed' &&
        c.status !== 'in_progress' &&
        c.risk_tier?.toLowerCase() === 'critical',
    },
    {
      key: 'high',
      title: 'High',
      filter: (c) =>
        c.status !== 'completed' &&
        c.status !== 'in_progress' &&
        c.risk_tier?.toLowerCase() !== 'critical',
    },
    {
      key: 'in_progress',
      title: 'In progress',
      filter: (c) => c.status === 'in_progress',
    },
    {
      key: 'saved',
      title: 'Saved',
      filter: (c) => c.status === 'completed' || c.status === 'saved',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
      {columns.map((col) => {
        const cards = items.filter(col.filter);
        return (
          <div
            key={col.key}
            className="flex flex-col rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono text-xs font-bold uppercase tracking-[0.08em] text-[var(--text-primary)]">
                {col.title}
              </span>
              <span className="rounded-full bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-muted)] tabular-nums">
                {cards.length}
              </span>
            </div>

            <div className="space-y-2.5">
              {cards.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-default)] p-3 text-center font-mono text-[11px] text-[var(--text-muted)]">
                  No accounts in {col.title}
                </div>
              ) : (
                cards.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => onSelectCard?.(card)}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-3 text-left transition-all hover:-translate-y-0.5 hover:border-[var(--brand-purple)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {card.company_name || card.customer_id}
                      </span>
                      <span className="rounded-full bg-[var(--brand-purple-soft)] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--brand-purple)]">
                        {card.risk_tier}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--text-muted)]">
                      {card.action_title}
                    </p>
                    <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {card.sla || '48h SLA'}
                      </span>
                      <span className="rounded-full bg-[var(--bg-canvas)] px-2 py-0.5 font-semibold text-[var(--text-primary)]">
                        {card.owner || 'CS Lead'}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export { GitBranch, Layers, Sparkles };
