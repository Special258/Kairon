import { useState } from 'react';
import { PortfolioAnalytics } from '../../hooks/useKaironData';
import { formatCompactCurrency, formatPercent } from '../../utils/formatters';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui';

const RISK_SERIES: Array<{
  tier: 'Critical' | 'High' | 'Moderate' | 'Low';
  barColor: string;
  dotColor: string;
}> = [
  { tier: 'Critical', barColor: 'var(--risk-critical)', dotColor: 'var(--risk-critical)' },
  { tier: 'High', barColor: 'var(--risk-high)', dotColor: 'var(--risk-high)' },
  { tier: 'Moderate', barColor: 'var(--risk-moderate)', dotColor: 'var(--risk-moderate)' },
  { tier: 'Low', barColor: 'var(--risk-low)', dotColor: 'var(--risk-low)' },
];

export function RiskDistributionChart({
  analytics,
  activeTier,
  onSelectTier,
}: {
  analytics: PortfolioAnalytics;
  activeTier: string;
  onSelectTier?: (tier: 'Critical' | 'High' | 'Moderate' | 'Low') => void;
}) {
  const [hoverTier, setHoverTier] = useState<'Critical' | 'High' | 'Moderate' | 'Low' | null>(null);
  const total = Math.max(1, analytics.totalAccounts);
  const donutSize = 118;
  const strokeWidth = 14;
  const radius = (donutSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const donutSegments = RISK_SERIES.map(({ tier, barColor }) => {
    const count = analytics.riskCounts[tier] || 0;
    const fraction = analytics.totalAccounts > 0 ? count / analytics.totalAccounts : 0;
    const dash = fraction * circumference;
    const offset = -cumulativeOffset;
    cumulativeOffset += dash;
    return { tier, barColor, count, fraction, dash, offset };
  });

  const focusedSeg = hoverTier ? donutSegments.find((s) => s.tier === hoverTier) : null;

  return (
    <Card className="h-full flex flex-col justify-between overflow-hidden">
      <div
        className="h-[2.5px] w-full bg-gradient-to-r from-[#0f2a20] via-[#8a3ffc] to-[#b57cff]"
        aria-hidden="true"
      />
      <CardHeader>
        <div>
          <CardTitle>Risk distribution</CardTitle>
          <CardDescription>
            Accounts and MRR grouped by calibrated churn tier
          </CardDescription>
        </div>
        <span className="rounded-full border border-amethyst/30 bg-amethyst-soft px-2.5 py-1 font-metric text-xs font-semibold text-amethyst">
          n = {analytics.totalAccounts}
        </span>
      </CardHeader>
      <CardContent className="space-y-4 flex-1 flex flex-col justify-between">
        {/* Multi-Color Radial Donut Ring + Quick Summary */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-4 rounded-2xl border border-border/70 bg-subtle/35 p-3.5">
          <div className="relative h-[118px] w-[118px] shrink-0 mx-auto sm:mx-0">
            <svg width={donutSize} height={donutSize} viewBox={`0 0 ${donutSize} ${donutSize}`} className="-rotate-90">
              <circle
                cx={donutSize / 2}
                cy={donutSize / 2}
                r={radius}
                fill="none"
                stroke="var(--border-default)"
                strokeWidth={strokeWidth}
              />
              {donutSegments.map((seg) =>
                seg.dash > 0 ? (
                  <circle
                    key={seg.tier}
                    cx={donutSize / 2}
                    cy={donutSize / 2}
                    r={radius}
                    fill="none"
                    stroke={seg.barColor}
                    strokeWidth={hoverTier === seg.tier || activeTier === seg.tier ? strokeWidth + 3 : strokeWidth}
                    strokeDasharray={`${seg.dash} ${circumference}`}
                    strokeDashoffset={seg.offset}
                    strokeLinecap="butt"
                    className="transition-all duration-500 cursor-pointer"
                    onMouseEnter={() => setHoverTier(seg.tier)}
                    onMouseLeave={() => setHoverTier(null)}
                    onClick={() => onSelectTier?.(seg.tier)}
                  />
                ) : null,
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="font-display text-lg font-bold text-ink leading-none tabular-nums">
                {focusedSeg ? focusedSeg.count : analytics.highCriticalCount}
              </span>
              <span className="font-metric text-[9px] uppercase tracking-wider text-risk-critical font-semibold mt-1">
                {focusedSeg ? focusedSeg.tier : 'Urgent'}
              </span>
            </div>
          </div>

          <div className="flex-1 min-w-0 space-y-2 w-full">
            <div className="font-metric text-[10px] uppercase tracking-wider text-muted font-semibold">
              Multi-tier risk composition
            </div>
            <div
              className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-subtle p-0.5 border border-border"
              role="img"
              aria-label="Portfolio risk tier breakdown"
            >
              {RISK_SERIES.map(({ tier, barColor }) => {
                const count = analytics.riskCounts[tier] || 0;
                const pct = (count / total) * 100;
                if (pct <= 0) return null;
                return (
                  <div
                    key={tier}
                    style={{ width: `${pct}%`, backgroundColor: barColor }}
                    title={`${tier}: ${count} accounts (${pct.toFixed(1)}%)`}
                    className="rounded-full transition-all duration-300"
                  />
                );
              })}
            </div>
            <div className="flex items-center justify-between text-xs text-secondary font-metric">
              <span>{formatCompactCurrency(analytics.totalMRR)}/mo monitored</span>
              <span className="text-amethyst font-semibold">
                {formatPercent(analytics.weightedChurnPct, 1)} weighted
              </span>
            </div>
          </div>
        </div>

        {/* Direct labeled rows with subtle inline share meter */}
        <div className="space-y-2">
          {RISK_SERIES.map(({ tier, dotColor }) => {
            const count = analytics.riskCounts[tier] || 0;
            const mrr = analytics.riskMrr[tier] || 0;
            const sharePct = analytics.totalAccounts > 0 ? (count / analytics.totalAccounts) * 100 : 0;
            const isSelected = activeTier === tier;

            return (
              <button
                key={tier}
                type="button"
                onClick={() => onSelectTier?.(tier)}
                className={`w-full rounded-xl px-3.5 py-2.5 text-left transition-all border ${
                  isSelected
                    ? 'bg-accent-soft/80 border-accent/60 shadow-subtle'
                    : 'bg-subtle/25 hover:bg-subtle/70 border-border/60'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: dotColor }}
                      aria-hidden="true"
                    />
                    <span className="font-display text-[13.5px] font-semibold text-ink">{tier}</span>
                  </div>

                  <div className="flex items-center gap-4 font-metric text-[12.5px]">
                    <span className="text-secondary">{formatCompactCurrency(mrr)}/mo</span>
                    <span className="font-display text-ink font-bold w-8 text-right tabular-nums">
                      {count}
                    </span>
                    <span className="text-muted w-11 text-right tabular-nums">
                      {formatPercent(sharePct, 0)}
                    </span>
                  </div>
                </div>
                <div className="mt-2 h-1 w-full rounded-full bg-subtle overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${sharePct}%`, backgroundColor: dotColor }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

export function ChurnTrendChart({ analytics }: { analytics: PortfolioAnalytics }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const points = analytics.trendPoints;

  if (points.length === 0) {
    return (
      <Card className="h-full">
        <CardHeader>
          <div>
            <CardTitle>Churn-risk trajectory</CardTitle>
            <CardDescription>Average churn probability across cohort sequence</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="h-52 flex items-center justify-center text-xs text-muted">
          No scored trend buckets available for current filters.
        </CardContent>
      </Card>
    );
  }

  const W = 520;
  const H = 210;
  const padL = 38;
  const padR = 18;
  const padT = 20;
  const padB = 30;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const coords = points.map((pt, i) => {
    const x =
      points.length === 1 ? padL + innerW / 2 : padL + (i / (points.length - 1)) * innerW;
    const y = padT + innerH - (Math.min(100, Math.max(0, pt.avgRisk)) / 100) * innerH;
    return { x, y, ...pt };
  });

  const polylineStr = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaStr = `${coords[0].x.toFixed(1)},${padT + innerH} ${polylineStr} ${coords[coords.length - 1].x.toFixed(1)},${padT + innerH}`;
  const smoothPath =
    coords.length <= 1
      ? ''
      : coords.reduce((acc, pt, idx, arr) => {
          if (idx === 0) return `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
          const prev = arr[idx - 1];
          const cx = ((prev.x + pt.x) / 2).toFixed(1);
          return `${acc} C ${cx} ${prev.y.toFixed(1)}, ${cx} ${pt.y.toFixed(1)}, ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
        }, '');
  const smoothArea =
    coords.length <= 1
      ? ''
      : `${smoothPath} L ${coords[coords.length - 1].x.toFixed(1)} ${padT + innerH} L ${coords[0].x.toFixed(1)} ${padT + innerH} Z`;
  const maxAtRisk = Math.max(1, ...coords.map((c) => c.atRiskCount));
  const hovered = hoverIdx !== null ? coords[hoverIdx] : null;
  const meanY = padT + innerH - (Math.min(100, Math.max(0, analytics.avgChurnPct)) / 100) * innerH;

  return (
    <Card className="h-full flex flex-col justify-between">
      <CardHeader>
        <div>
          <CardTitle>Churn-risk trajectory</CardTitle>
          <CardDescription>Cohort churn mean (%) vs portfolio baseline &amp; volume</CardDescription>
        </div>
        <div className="text-right font-metric text-xs">
          {hovered ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amethyst/40 bg-amethyst-soft px-2.5 py-1 text-ink font-semibold">
              {hovered.label}: {formatPercent(hovered.avgRisk)} ({hovered.atRiskCount} at-risk)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-subtle/80 px-2.5 py-1 text-secondary font-semibold">
              Baseline {formatPercent(analytics.avgChurnPct)}
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 overflow-visible" role="img" aria-label="Churn-risk trend line chart">
          <defs>
            <linearGradient id="kairon-trend-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#8a3ffc" stopOpacity="0.24" />
              <stop offset="55%" stopColor="#1f5a43" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#0f2a20" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="kairon-trend-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#0f2a20" />
              <stop offset="55%" stopColor="#7e22ce" />
              <stop offset="100%" stopColor="#8a3ffc" />
            </linearGradient>
          </defs>
          {[0, 25, 50, 75, 100].map((tick) => {
            const y = padT + innerH - (tick / 100) * innerH;
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke="var(--border-default)"
                  strokeDasharray={tick === 0 ? undefined : '3 4'}
                  opacity={0.7}
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-muted font-metric"
                  fontSize="10"
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {/* Baseline reference dashed rule */}
          <line
            x1={padL}
            y1={meanY}
            x2={W - padR}
            y2={meanY}
            stroke="var(--risk-moderate)"
            strokeWidth="1.2"
            strokeDasharray="5 4"
            opacity={0.75}
          />

          {coords.map((c, idx) => {
            const barH = (c.atRiskCount / maxAtRisk) * (innerH * 0.36);
            return (
              <rect
                key={`bar-${c.label}`}
                x={c.x - 9}
                y={padT + innerH - barH}
                width={18}
                height={Math.max(3, barH)}
                rx={4}
                fill="#0f2a20"
                opacity={hoverIdx === idx ? 0.5 : 0.22}
              />
            );
          })}

          {coords.length > 1 && (
            <path d={smoothArea || `M ${areaStr} Z`} fill="url(#kairon-trend-grad)" />
          )}

          {coords.length > 1 && (
            <path
              d={smoothPath || `M ${polylineStr}`}
              fill="none"
              stroke="url(#kairon-trend-stroke)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="kairon-svg-draw"
            />
          )}

          {hovered && (
            <line
              x1={hovered.x}
              y1={padT}
              x2={hovered.x}
              y2={padT + innerH}
              stroke="var(--brand-purple)"
              strokeDasharray="2 2"
              opacity={0.65}
            />
          )}

          {coords.map((c, idx) => (
            <g
              key={c.label}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <circle cx={c.x} cy={c.y} r={14} fill="transparent" />
              <circle
                cx={c.x}
                cy={c.y}
                r={hoverIdx === idx ? 6 : 4}
                fill="var(--bg-surface)"
                stroke={hoverIdx === idx ? 'var(--brand-purple)' : 'var(--accent)'}
                strokeWidth="2.4"
                className="transition-all duration-150"
              />
              <text
                x={c.x}
                y={H - 6}
                textAnchor="middle"
                className="fill-muted font-metric"
                fontSize="11"
              >
                {c.label}
              </text>
            </g>
          ))}
        </svg>
      </CardContent>
    </Card>
  );
}

export function ExecutiveSegmentStrip({
  analytics,
  activeSegment,
  onSelectSegment,
}: {
  analytics: PortfolioAnalytics;
  activeSegment: string;
  onSelectSegment: (segment: 'Enterprise' | 'Mid-Market' | 'SMB') => void;
}) {
  const totalArr = Math.max(1, analytics.totalARR);
  const segPalette: Record<string, string> = {
    Enterprise: '#8a3ffc',
    'Mid-Market': '#1f5a43',
    SMB: '#72688e',
  };
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      {analytics.segmentBreakdown.map((seg) => {
        const isActive = activeSegment === seg.segment;
        const sharePct = Math.min(100, Math.round(((seg.mrr * 12) / totalArr) * 100));
        const barCol = segPalette[seg.segment] || '#6366f1';
        return (
          <button
            key={seg.segment}
            type="button"
            onClick={() => onSelectSegment(seg.segment)}
            className={`text-left rounded-2xl border px-4 py-3 transition-all space-y-2 ${
              isActive
                ? 'bg-accent-soft/90 border-accent shadow-card'
                : 'kairon-glass-card hover:-translate-y-0.5'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: barCol }}
                  />
                  <span className="font-display text-[13.5px] font-bold text-ink">
                    {seg.segment}
                  </span>
                  <span
                    className={`font-metric text-[10.5px] rounded-md px-1.5 py-0.5 border ${
                      isActive
                        ? 'bg-surface text-accent border-accent/40'
                        : 'bg-subtle/80 text-secondary border-border/60'
                    }`}
                  >
                    {seg.count}
                  </span>
                </div>
                <div className="mt-1 text-[11.5px] font-metric text-secondary truncate">
                  {formatCompactCurrency(seg.mrr)}/mo • {formatPercent(seg.avgRisk, 0)} risk
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-display text-base font-bold text-risk-critical tabular-nums">
                  {formatCompactCurrency(seg.arrAtRisk)}
                </div>
                <div className="font-metric text-[9.5px] font-semibold" style={{ color: barCol }}>
                  {sharePct}% ARR
                </div>
              </div>
            </div>
            <div className="h-1.5 w-full rounded-full bg-subtle overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${sharePct}%`, backgroundColor: barCol }}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function FutureOutlookCard({ analytics }: { analytics: PortfolioAnalytics }) {
  const f = analytics.futureForecast;
  const baseArr = Math.max(1, analytics.totalARR);
  const pct3m = Math.min(100, Math.round((f.retainedArr3m / baseArr) * 100));
  const pct6m = Math.min(100, Math.round((f.retainedArr6m / baseArr) * 100));
  const pct12m = Math.min(100, Math.round((f.retainedArr12m / baseArr) * 100));
  const upliftPct = Math.min(100, Math.round((f.recoverableArrWithPlaybooks / baseArr) * 100));

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Forward Retention Forecast</CardTitle>
          <CardDescription>
            Projected 3, 6, and 12-month retained ARR reconciled from scored probabilities
          </CardDescription>
        </div>
        <span className="inline-flex items-center rounded-xl border border-accent/35 bg-accent-soft/80 px-3 py-1 font-metric text-xs font-semibold text-accent">
          12M Net Retention: {formatPercent(f.projectedNetRetentionPct, 1)}
        </span>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-border bg-subtle/45 p-4 space-y-2">
            <div className="flex items-center justify-between font-metric text-[10.5px] uppercase tracking-wider text-secondary font-semibold">
              <span>3-Month Retained</span>
              <span>{pct3m}%</span>
            </div>
            <div className="font-display text-2xl font-bold text-ink tabular-nums">
              {formatCompactCurrency(f.retainedArr3m)}
            </div>
            <div className="h-1.5 w-full rounded-full bg-subtle overflow-hidden">
              <div className="h-full rounded-full bg-[#264236] kairon-bar-grow" style={{ width: `${pct3m}%` }} />
            </div>
            <div className="text-xs text-muted">Short-term renewal horizon</div>
          </div>

          <div className="rounded-2xl border border-[#0f2a20]/25 bg-[#e6efe9]/70 dark:bg-[#342854]/60 p-4 space-y-2">
            <div className="flex items-center justify-between font-metric text-[10.5px] uppercase tracking-wider text-[#0f2a20] dark:text-[#d8b4fe] font-semibold">
              <span>6-Month Retained</span>
              <span>{pct6m}%</span>
            </div>
            <div className="font-display text-2xl font-bold text-[#10241b] dark:text-[#faf6f0] tabular-nums">
              {formatCompactCurrency(f.retainedArr6m)}
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#ddd5ec] dark:bg-[#493b70] overflow-hidden">
              <div className="h-full rounded-full bg-[#0f2a20] dark:bg-[#b57cff] kairon-bar-grow" style={{ width: `${pct6m}%` }} />
            </div>
            <div className="text-xs text-[#264236] dark:text-[#efe3d4]">Mid-year forecast</div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-4 space-y-2">
            <div className="flex items-center justify-between font-metric text-[10.5px] uppercase tracking-wider text-secondary font-semibold">
              <span>12-Month Retained</span>
              <span>{pct12m}%</span>
            </div>
            <div className="font-display text-2xl font-bold text-ink tabular-nums">
              {formatCompactCurrency(f.retainedArr12m)}
            </div>
            <div className="h-1.5 w-full rounded-full bg-subtle overflow-hidden">
              <div className="h-full rounded-full bg-[#10241b] dark:bg-[#a855f7] kairon-bar-grow" style={{ width: `${pct12m}%` }} />
            </div>
            <div className="text-xs text-muted">
              Est. churn loss: {formatCompactCurrency(f.projectedLoss12m)}
            </div>
          </div>

          <div className="rounded-2xl border border-[#8a3ffc]/30 bg-[#f3e8ff]/75 dark:bg-[#3c2463]/65 p-4 space-y-2">
            <div className="flex items-center justify-between font-metric text-[10.5px] uppercase tracking-wider text-[#7e22ce] dark:text-[#e9d5ff] font-semibold">
              <span>Recoverable ARR</span>
              <span>+{upliftPct}%</span>
            </div>
            <div className="font-display text-2xl font-bold text-[#581c87] dark:text-[#faf6f0] tabular-nums">
              +{formatCompactCurrency(f.recoverableArrWithPlaybooks)}
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#e9d5ff] dark:bg-[#523285] overflow-hidden">
              <div className="h-full rounded-full bg-[#8a3ffc] dark:bg-[#b57cff] kairon-bar-grow" style={{ width: `${Math.max(8, upliftPct)}%` }} />
            </div>
            <div className="text-xs text-[#7e22ce]/85 dark:text-[#d8b4fe]">
              Playbook uplift potential
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function CohortHeatmapCard({
  analytics,
  activePlan,
  onSelectPlan,
}: {
  analytics: PortfolioAnalytics;
  activePlan?: string;
  onSelectPlan?: (plan: 'Month-to-Month' | 'One-Year' | 'Two-Year') => void;
}) {
  const contracts: Array<'Month-to-Month' | 'One-Year' | 'Two-Year'> = [
    'Month-to-Month',
    'One-Year',
    'Two-Year',
  ];

  function cellTone(avgRisk: number, count: number): string {
    if (count === 0) return 'bg-subtle/40 text-muted border-border/60';
    if (avgRisk >= 75) return 'bg-risk-critical-bg text-risk-critical border-risk-critical-border';
    if (avgRisk >= 50) return 'bg-risk-high-bg text-risk-high border-risk-high-border';
    if (avgRisk >= 25) return 'bg-risk-moderate-bg text-risk-moderate border-risk-moderate-border';
    return 'bg-risk-low-bg text-risk-low border-risk-low-border';
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Cohort retention heatmap</CardTitle>
          <CardDescription>
            Mean churn risk by tenure &amp; contract term (click any column/cell to filter plan)
          </CardDescription>
        </div>
        <span className="rounded-lg border border-border bg-subtle/80 px-2.5 py-1 text-xs text-secondary font-metric">
          Avg Risk / Accounts
        </span>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-2 text-xs">
            <thead>
              <tr>
                <th className="py-1 px-2 text-left font-metric text-[11px] uppercase tracking-wider text-muted">
                  Tenure
                </th>
                {contracts.map((c) => (
                  <th key={c} className="py-1 px-2 text-center font-display font-semibold text-secondary">
                    <button
                      type="button"
                      onClick={() => onSelectPlan?.(c)}
                      className={`px-3 py-1 rounded-full transition-colors ${
                        activePlan === c
                          ? 'bg-accent text-accent-foreground font-semibold'
                          : 'hover:bg-subtle'
                      }`}
                    >
                      {c}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {analytics.cohortMatrix.map((row) => (
                <tr key={row.tenureBucket}>
                  <td className="py-1 px-2 font-metric font-semibold text-secondary whitespace-nowrap">
                    {row.tenureBucket}
                  </td>
                  {contracts.map((c) => {
                    const cell = row.contracts[c];
                    const isPlanSelected = activePlan === c && cell.count > 0;
                    return (
                      <td key={c}>
                        <button
                          type="button"
                          disabled={cell.count === 0}
                          onClick={() => cell.count > 0 && onSelectPlan?.(c)}
                          className={`w-full rounded-xl border px-3 py-2.5 text-center transition-all ${
                            cell.count > 0 ? 'cursor-pointer hover:brightness-95' : 'cursor-default'
                          } ${isPlanSelected ? 'ring-2 ring-amethyst' : ''} ${cellTone(
                            cell.avgRisk,
                            cell.count
                          )}`}
                        >
                          {cell.count > 0 ? (
                            <>
                              <div className="font-display font-bold text-sm tabular-nums">
                                {formatPercent(cell.avgRisk, 1)}
                              </div>
                              <div className="text-[11px] opacity-85 font-metric mt-0.5">
                                {cell.count} {cell.count === 1 ? 'acct' : 'accts'}
                              </div>
                            </>
                          ) : (
                            <span className="font-metric text-xs opacity-50">—</span>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function RocCurveSvg({
  points,
  auc,
}: {
  points: Array<{ fpr: number; tpr: number }>;
  auc: number;
}) {
  const W = 320;
  const H = 210;
  const pad = 28;
  const iw = W - pad * 2;
  const ih = H - pad * 2;

  const coords = points.map((pt) => {
    const x = pad + pt.fpr * iw;
    const y = pad + ih - pt.tpr * ih;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });

  const polyline = coords.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPolygon =
    coords.length > 0
      ? `${pad},${pad + ih} ${polyline} ${pad + iw},${pad + ih}`
      : '';

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-sm h-48" role="img" aria-label={`ROC curve AUC ${auc.toFixed(3)}`}>
      <defs>
        <linearGradient id="kairon-roc-stroke" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0f2a20" />
          <stop offset="55%" stopColor="#7e22ce" />
          <stop offset="100%" stopColor="#a855f7" />
        </linearGradient>
        <linearGradient id="kairon-roc-fill" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#8a3ffc" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#0f2a20" stopOpacity="0.03" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((g) => (
        <line
          key={g}
          x1={pad}
          y1={pad + ih * (1 - g)}
          x2={pad + iw}
          y2={pad + ih * (1 - g)}
          stroke="var(--border-default)"
          strokeDasharray="2 3"
          opacity="0.7"
        />
      ))}
      <line
        x1={pad}
        y1={pad + ih}
        x2={pad + iw}
        y2={pad}
        stroke="#9b93be"
        strokeDasharray="4 4"
      />
      <rect
        x={pad}
        y={pad}
        width={iw}
        height={ih}
        rx="6"
        fill="none"
        stroke="var(--border-default)"
      />
      {areaPolygon && <polygon fill="url(#kairon-roc-fill)" points={areaPolygon} />}
      {polyline && (
        <polyline
          fill="none"
          stroke="url(#kairon-roc-stroke)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
      )}
      <text x={pad + iw / 2} y={H - 6} textAnchor="middle" fontSize="10" className="fill-muted font-metric">
        False Positive Rate
      </text>
      <text
        x={10}
        y={pad + ih / 2}
        textAnchor="middle"
        fontSize="10"
        transform={`rotate(-90 10 ${pad + ih / 2})`}
        className="fill-muted font-metric"
      >
        True Positive Rate
      </text>
    </svg>
  );
}
