import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerBadge?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  widthClass?: string;
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  headerBadge,
  children,
  footer,
  widthClass = 'max-w-xl',
}: DrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <div
        className="fixed inset-0 bg-[#06130e]/65 backdrop-blur-md transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 flex h-full w-full ${widthClass} kairon-view-enter flex-col border-l border-[#1f5a43]/40 bg-surface shadow-popover`}
      >
        <div
          className="h-[3px] w-full shrink-0 bg-gradient-to-r from-[#0f2a20] via-[#8a3ffc] to-[#2fd6a1]"
          aria-hidden="true"
        />

        <div className="shrink-0 flex items-center justify-between gap-4 border-b border-border bg-subtle/60 px-5 sm:px-6 py-4 text-ink">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="h-2 w-2 rounded-full bg-[#2fd6a1] shrink-0" aria-hidden="true" />
              <h2 className="font-editorial italic text-lg font-bold text-ink truncate">{title}</h2>
              {headerBadge}
            </div>
            {subtitle && <p className="text-[13px] text-secondary truncate">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <kbd className="hidden sm:inline-flex items-center rounded-md border border-border bg-surface px-1.5 py-0.5 font-metric text-[10px] font-semibold text-muted">
              ESC
            </kbd>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="h-8 w-8 rounded-[10px] border border-border bg-surface flex items-center justify-center text-secondary hover:border-[#8a3ffc] hover:text-[#8a3ffc] hover:rotate-90 transition-all duration-300 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">{children}</div>

        {footer && (
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-subtle/50 px-5 sm:px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
