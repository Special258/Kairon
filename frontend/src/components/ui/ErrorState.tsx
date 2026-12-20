import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from './Button';

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Unable to load workspace data',
  message,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-risk-critical-border bg-risk-critical-bg/50 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="h-4 w-4 text-risk-critical shrink-0 mt-0.5" />
        <div>
          <h4 className="text-sm font-semibold text-ink">{title}</h4>
          <p className="mt-0.5 text-xs text-secondary">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
          Retry
        </Button>
      )}
    </div>
  );
}
