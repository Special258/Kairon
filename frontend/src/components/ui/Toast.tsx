import { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  message: string;
  timestamp: number;
}

export function showToast(
  message: string,
  type: 'success' | 'info' | 'warning' | 'error' = 'success'
) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('kairon-toast', {
        detail: {
          id: `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type,
          message,
          timestamp: Date.now(),
        },
      })
    );
  }
}

const TOAST_STYLES: Record<ToastItem['type'], string> = {
  success: 'border-risk-low-border bg-surface text-ink',
  info: 'border-border-strong bg-surface text-ink',
  warning: 'border-risk-moderate-border bg-surface text-ink',
  error: 'border-risk-critical-border bg-surface text-ink',
};

const ICON_COLOR: Record<ToastItem['type'], string> = {
  success: 'text-risk-low',
  info: 'text-accent',
  warning: 'text-risk-moderate',
  error: 'text-risk-critical',
};

export function ToastContainer() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    function handleNewToast(e: Event) {
      const customEvent = e as CustomEvent<ToastItem>;
      if (customEvent.detail) {
        setToasts((prev) => [...prev.slice(-4), customEvent.detail]);
      }
    }
    window.addEventListener('kairon-toast', handleNewToast);
    return () => window.removeEventListener('kairon-toast', handleNewToast);
  }, []);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setToasts((prev) => prev.filter((t) => now - t.timestamp < 4000));
    }, 500);
    return () => clearInterval(timer);
  }, [toasts]);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 shadow-popover text-xs font-medium ${TOAST_STYLES[toast.type]}`}
        >
          <span className={`shrink-0 mt-0.5 ${ICON_COLOR[toast.type]}`} aria-hidden="true">
            {toast.type === 'success' && <CheckCircle2 className="h-4 w-4" />}
            {toast.type === 'warning' && <AlertTriangle className="h-4 w-4" />}
            {toast.type === 'error' && <XCircle className="h-4 w-4" />}
            {toast.type === 'info' && <Info className="h-4 w-4" />}
          </span>
          <span className="flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
            aria-label="Dismiss notification"
            className="text-muted hover:text-ink rounded p-0.5 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
