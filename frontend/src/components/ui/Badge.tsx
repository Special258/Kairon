import React from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, ShieldAlert } from 'lucide-react';

export type BadgeTone = 'neutral' | 'accent' | 'amethyst' | 'low' | 'moderate' | 'high' | 'critical';

export interface BadgeProps {
  tone?: BadgeTone;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-subtle text-secondary border-border',
  accent: 'bg-accent-soft text-accent border-accent/25',
  amethyst: 'bg-amethyst-soft text-amethyst border-amethyst/30',
  low: 'bg-risk-low-bg text-risk-low border-risk-low-border',
  moderate: 'bg-risk-moderate-bg text-risk-moderate border-risk-moderate-border',
  high: 'bg-risk-high-bg text-risk-high border-risk-high-border',
  critical: 'bg-risk-critical-bg text-risk-critical border-risk-critical-border',
};

export function Badge({ tone = 'neutral', icon, children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold leading-4 whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {icon && <span className="shrink-0 inline-flex" aria-hidden="true">{icon}</span>}
      {children}
    </span>
  );
}

export type RiskTier = 'Low' | 'Moderate' | 'High' | 'Critical';

const RISK_META: Record<RiskTier, { tone: BadgeTone; icon: React.ReactNode; label: string }> = {
  Low: {
    tone: 'low',
    icon: <CheckCircle2 className="h-3 w-3" />,
    label: 'Low',
  },
  Moderate: {
    tone: 'moderate',
    icon: <AlertCircle className="h-3 w-3" />,
    label: 'Moderate',
  },
  High: {
    tone: 'high',
    icon: <AlertTriangle className="h-3 w-3" />,
    label: 'High',
  },
  Critical: {
    tone: 'critical',
    icon: <ShieldAlert className="h-3 w-3" />,
    label: 'Critical',
  },
};

export function RiskBadge({
  tier,
  probability,
  className = '',
}: {
  tier: RiskTier;
  probability?: number;
  className?: string;
}) {
  const meta = RISK_META[tier] || RISK_META.Low;
  return (
    <Badge tone={meta.tone} icon={meta.icon} className={className}>
      <span>{meta.label}</span>
      {typeof probability === 'number' && (
        <span className="font-metric text-[11px] opacity-90">
          {probability.toFixed(1)}%
        </span>
      )}
    </Badge>
  );
}
