import React from 'react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  artworkSrc?: string;
  artworkAlt?: string;
  title: string;
  description: string;
  primaryAction?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  children?: React.ReactNode;
}

export function EmptyState({
  icon,
  artworkSrc,
  artworkAlt = 'Kairon workspace illustration',
  title,
  description,
  primaryAction,
  secondaryAction,
  children,
}: EmptyStateProps) {
  return (
    <div className="rounded-[24px_10px_24px_10px] border border-border bg-surface p-8 sm:p-10 text-center shadow-card">
      {artworkSrc ? (
        <div className="mx-auto mb-5 w-44 h-28 overflow-hidden rounded-2xl border border-border shadow-card">
          <img src={artworkSrc} alt={artworkAlt} className="h-full w-full object-cover" />
        </div>
      ) : (
        icon && (
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#1f5a43]/30 bg-[#0f2a20] text-[#2fd6a1]">
            {icon}
          </div>
        )
      )}
      <h3 className="font-editorial italic text-lg font-bold text-ink">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-[13.5px] leading-relaxed text-secondary">
        {description}
      </p>
      {children && <div className="mx-auto mt-5 max-w-xl text-left">{children}</div>}
      {(primaryAction || secondaryAction) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          {primaryAction}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
