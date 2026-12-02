import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/format';

const baseInput =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-800/60';

const WRAPPER_CLASS_PATTERN = /^(?:[a-z0-9-]+:)*(?:w-|min-w-|max-w-|flex-|shrink|grow|basis-|col-span-|self-)/;

function splitSelectClasses(className?: string): { wrapperClass: string; controlClass: string } {
  if (!className) {
    return { wrapperClass: 'w-full', controlClass: '' };
  }
  const wrapperTokens: string[] = [];
  const controlTokens: string[] = [];

  for (const token of className.trim().split(/\s+/)) {
    if (!token) continue;
    if (WRAPPER_CLASS_PATTERN.test(token)) {
      wrapperTokens.push(token);
    } else {
      controlTokens.push(token);
    }
  }

  const hasWidth = wrapperTokens.some((t) => /^(?:[a-z0-9-]+:)*w-/.test(t));
  if (!hasWidth) {
    wrapperTokens.unshift('w-full');
  }

  return {
    wrapperClass: wrapperTokens.join(' '),
    controlClass: controlTokens.join(' '),
  };
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input ref={ref} className={cn(baseInput, 'h-9', className)} {...props} />
  )
);
Input.displayName = 'Input';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, disabled, ...props }, ref) => {
    const { wrapperClass, controlClass } = splitSelectClasses(className);
    return (
      <div className={cn('relative', wrapperClass)}>
        <select
          ref={ref}
          disabled={disabled}
          className={cn(
            baseInput,
            'h-9 w-full appearance-none pr-9 cursor-pointer disabled:cursor-not-allowed',
            controlClass
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500',
            disabled && 'opacity-50'
          )}
        />
      </div>
    );
  }
);
Select.displayName = 'Select';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(baseInput, 'min-h-[80px] resize-y', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export function FormField({
  label,
  required,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
        {label}
        {required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>}
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
