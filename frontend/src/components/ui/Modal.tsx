import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidthClass = 'max-w-lg',
}: ModalProps) {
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
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#06130e]/65 backdrop-blur-md transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 w-full ${maxWidthClass} max-h-[88vh] flex flex-col kairon-view-enter rounded-[28px_12px_28px_12px] border-[1.5px] border-[#1f5a43]/40 bg-gradient-to-br from-[#efe3d4] to-[#e6d3cb] dark:from-[#0f2a20] dark:to-[#06130e] shadow-popover overflow-hidden`}
      >
        {/* Page 1 3-Color Accent Hairline (Obsidian Pine -> Electric Purple -> Status Green) */}
        <div
          className="h-[3px] w-full shrink-0 bg-gradient-to-r from-[#0f2a20] via-[#8a3ffc] to-[#2fd6a1]"
          aria-hidden="true"
        />

        <div className="shrink-0 flex items-center justify-between gap-4 border-b border-border bg-subtle/60 px-6 py-4 text-ink">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#2fd6a1] shadow-[0_0_8px_rgba(47,214,161,0.55)] shrink-0" aria-hidden="true" />
              <h2 className="font-editorial italic text-lg font-bold text-ink tracking-tight truncate">
                {title}
              </h2>
            </div>
            {description && (
              <p className="mt-1 text-[13px] text-secondary leading-snug">{description}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <kbd className="hidden sm:inline-flex items-center rounded-md border border-border bg-surface px-1.5 py-0.5 font-metric text-[10px] font-semibold text-muted">
              ESC
            </kbd>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="h-8 w-8 rounded-[10px] border border-border bg-surface flex items-center justify-center text-secondary hover:border-[#8a3ffc] hover:text-[#8a3ffc] hover:rotate-90 transition-all duration-300 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 text-sm text-ink">{children}</div>

        {footer && (
          <div className="shrink-0 flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-subtle/50 px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
