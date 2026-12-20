import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightAdornment?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, hint, error, leftIcon, rightAdornment, id, className = '', ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;

    return (
      <div className="flex flex-col gap-1.5 w-full">
        {label && (
          <label htmlFor={inputId} className="text-[13px] font-semibold text-ink">
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <span className="pointer-events-none absolute left-3 text-muted inline-flex" aria-hidden="true">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            className={`w-full h-10 rounded-xl border bg-elevated/90 text-sm text-ink placeholder:text-muted shadow-subtle transition-all focus:outline-none focus:border-amethyst focus:ring-2 focus:ring-amethyst/20 disabled:opacity-50 ${
              error ? 'border-risk-critical-border focus:border-risk-critical' : 'border-border'
            } ${leftIcon ? 'pl-9' : 'pl-3.5'} ${rightAdornment ? 'pr-9' : 'pr-3.5'} ${className}`}
            aria-invalid={Boolean(error)}
            {...props}
          />
          {rightAdornment && (
            <span className="absolute right-2.5 text-muted inline-flex items-center">{rightAdornment}</span>
          )}
        </div>
        {error ? (
          <p className="text-xs text-risk-critical" role="alert">
            {error}
          </p>
        ) : hint ? (
          <p className="text-xs text-muted">{hint}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';
