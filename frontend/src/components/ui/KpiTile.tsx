import React from 'react';

export type KpiTone = 'pine' | 'amethyst' | 'sand' | 'indigo' | 'rose' | 'amber' | 'sky';

export interface KpiTileProps {
  label: string;
  value: string;
  sublabel?: string;
  tone?: KpiTone;
  delta?: {
    value: string;
    direction?: 'up' | 'down' | 'flat';
    positiveIsGood?: boolean;
  };
  icon?: React.ReactNode;
  sparkline?: number[];
}

const TONE_STYLES: Record<
  'pine' | 'amethyst' | 'sand',
  {
    topBar: string;
    cardGlow: string;
    iconWrap: string;
    stroke: string;
    valueTint: string;
  }
> = {
  pine: {
    topBar: 'from-[#0f2a20] to-[#1f5a43]',
    cardGlow: 'border-[#0f2a20]/20 hover:border-[#0f2a20]/45',
    iconWrap: 'bg-[#e6efe9] text-[#0f2a20] border-[#b9d6c9]',
    stroke: '#0f2a20',
    valueTint: 'text-ink',
  },
  amethyst: {
    topBar: 'from-[#7e22ce] to-[#a855f7]',
    cardGlow: 'border-[#8a3ffc]/25 hover:border-[#8a3ffc]/50',
    iconWrap: 'bg-[#f3e8ff] text-[#7e22ce] border-[#e9d5ff]',
    stroke: '#8a3ffc',
    valueTint: 'text-[#581c87] dark:text-[#e9d5ff]',
  },
  sand: {
    topBar: 'from-[#0f2a20] via-[#7e22ce] to-[#a855f7]',
    cardGlow: 'border-border hover:border-amethyst/45',
    iconWrap: 'bg-subtle text-ink border-border',
    stroke: '#1f5a43',
    valueTint: 'text-ink',
  },
};

function resolveTone(tone?: KpiTone): 'pine' | 'amethyst' | 'sand' {
  if (tone === 'amethyst' || tone === 'rose' || tone === 'indigo') return 'amethyst';
  if (tone === 'sand' || tone === 'amber') return 'sand';
  return 'pine';
}

export function KpiTile({
  label,
  value,
  sublabel,
  tone = 'pine',
  delta,
  icon,
  sparkline,
}: KpiTileProps) {
  const style = TONE_STYLES[resolveTone(tone)];

  let deltaColor = 'text-secondary bg-subtle border-border';
  if (delta) {
    const isGood =
      delta.direction === 'flat'
        ? null
        : delta.positiveIsGood === false
        ? delta.direction === 'down'
        : delta.direction === 'up';
    if (isGood === true) deltaColor = 'text-accent bg-accent-soft border-accent/25';
    else if (isGood === false) deltaColor = 'text-risk-critical bg-risk-critical-bg border-risk-critical-border';
  }

  let sparkPath = '';
  let sparkArea = '';
  if (sparkline && sparkline.length > 1) {
    const min = Math.min(...sparkline);
    const max = Math.max(...sparkline);
    const range = max - min || 1;
    const pts = sparkline.map((v, i) => {
      const x = (i / (sparkline.length - 1)) * 78;
      const y = 24 - ((v - min) / range) * 20;
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
    });
    sparkPath = `M ${pts.map((p) => `${p.x} ${p.y}`).join(' L ')}`;
    sparkArea = `${sparkPath} L 78 26 L 0 26 Z`;
  }

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl kairon-glass-card ${style.cardGlow} px-5 py-4 transition-all duration-200 hover:-translate-y-0.5`}
    >
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${style.topBar}`}
        aria-hidden="true"
      />
      <div className="flex items-start justify-between gap-2 pt-0.5">
        <span className="font-metric text-[10.5px] font-semibold uppercase tracking-[0.12em] text-secondary">
          {label}
        </span>
        {icon && (
          <span
            className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border ${style.iconWrap} transition-transform group-hover:scale-105`}
          >
            {icon}
          </span>
        )}
      </div>

      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <div
          className={`font-display text-2xl sm:text-[28px] font-bold tracking-tight tabular-nums leading-none ${style.valueTint}`}
        >
          {value}
        </div>
        {delta && (
          <span
            className={`font-metric inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${deltaColor}`}
          >
            {delta.value}
          </span>
        )}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 min-h-[26px]">
        {sublabel ? (
          <span className="text-[12.5px] font-medium text-secondary truncate">{sublabel}</span>
        ) : (
          <span />
        )}
        {sparkPath && (
          <svg
            width="78"
            height="26"
            viewBox="0 0 78 26"
            className="shrink-0 overflow-visible"
            aria-hidden="true"
          >
            <path d={sparkArea} fill={style.stroke} fillOpacity="0.12" />
            <path
              d={sparkPath}
              fill="none"
              stroke={style.stroke}
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </div>
  );
}
