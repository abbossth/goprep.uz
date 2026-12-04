import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type * as React from 'react';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/* ------------------------------------------------------------------ */
/* Button                                                              */
/* ------------------------------------------------------------------ */

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'accent' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Tactile buttons: solid variants sit on a darker "lip" that collapses when pressed,
 * which gives the app its playful feel without loud colours.
 */
export const buttonVariants: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary:
    'bg-brand-600 text-white shadow-[0_3px_0_0_var(--color-brand-800)] hover:bg-brand-500 active:translate-y-[2px] active:shadow-[0_1px_0_0_var(--color-brand-800)] dark:bg-brand-500 dark:hover:bg-brand-400',
  accent:
    'bg-accent-400 text-ink-900 shadow-[0_3px_0_0_var(--color-accent-600)] hover:bg-accent-300 active:translate-y-[2px] active:shadow-[0_1px_0_0_var(--color-accent-600)]',
  secondary:
    'bg-slate-900 text-white shadow-[0_3px_0_0_#000] hover:bg-slate-800 active:translate-y-[2px] active:shadow-[0_1px_0_0_#000] dark:bg-white dark:text-ink-900 dark:shadow-[0_3px_0_0_var(--color-slate-400)] dark:hover:bg-slate-100',
  outline:
    'border-2 border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10',
  ghost:
    'bg-transparent text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10',
  danger:
    'bg-rose-600 text-white shadow-[0_3px_0_0_var(--color-rose-800)] hover:bg-rose-500 active:translate-y-[2px] active:shadow-[0_1px_0_0_var(--color-rose-800)]',
};

export const buttonSizes: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'h-9 px-3.5 text-sm font-semibold rounded-xl',
  md: 'h-11 px-5 text-sm font-semibold rounded-2xl',
  lg: 'h-13 px-7 text-base font-bold rounded-2xl',
};

export const buttonBase =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/30 disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none';

/** Class string for links styled as buttons (Next.js <Link> cannot receive <Button>). */
export function buttonClass(
  variant: NonNullable<ButtonProps['variant']> = 'primary',
  size: NonNullable<ButtonProps['size']> = 'md',
  className?: string,
) {
  return cn(buttonBase, buttonVariants[variant], buttonSizes[size], className);
}

export function Button({
  className,
  variant = 'primary',
  size = 'md',
  type = 'button',
  ...props
}: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

/* ------------------------------------------------------------------ */
/* Surfaces                                                            */
/* ------------------------------------------------------------------ */

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)] dark:border-white/[0.07] dark:bg-ink-800 dark:shadow-none',
        className,
      )}
      {...props}
    />
  );
}

export type BadgeTone = 'neutral' | 'brand' | 'accent' | 'amber' | 'rose' | 'emerald';

export function Badge({
  className,
  tone = 'neutral',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  const tones: Record<BadgeTone, string> = {
    neutral: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300',
    brand:
      'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-400/30',
    accent:
      'bg-accent-50 text-accent-700 ring-1 ring-inset ring-accent-200 dark:bg-accent-400/15 dark:text-accent-200 dark:ring-accent-400/30',
    amber:
      'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-400/15 dark:text-amber-200 dark:ring-amber-400/30',
    rose: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200 dark:bg-rose-500/15 dark:text-rose-200 dark:ring-rose-400/30',
    emerald:
      'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-400/30',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold',
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}

export function BandPill({ band, label }: { band: number; label?: string }) {
  const tone: BadgeTone = band >= 7.5 ? 'emerald' : band >= 6.0 ? 'brand' : 'amber';
  return (
    <Badge tone={tone} className="px-3 py-1 text-sm font-bold tabular-nums">
      {label ? `${label}: ` : ''}Band {band.toFixed(1)}
    </Badge>
  );
}

/* ------------------------------------------------------------------ */
/* Data display                                                        */
/* ------------------------------------------------------------------ */

/** Circular progress (0–1) with centred content, used for bands, goals and timers. */
export function ProgressRing({
  value,
  size = 96,
  stroke = 9,
  className,
  trackClassName = 'stroke-slate-200 dark:stroke-white/10',
  barClassName = 'stroke-brand-600 dark:stroke-brand-400',
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  className?: string;
  trackClassName?: string;
  barClassName?: string;
  children?: React.ReactNode;
}) {
  const clamped = Math.max(0, Math.min(1, value));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div
      className={cn('relative inline-grid place-items-center', className)}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className={trackClassName}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - clamped)}
          className={cn('transition-[stroke-dashoffset] duration-700 ease-out', barClassName)}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
  icon,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('flex flex-col gap-1.5 p-4', className)}>
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {icon}
        {label}
      </div>
      <div className="font-display text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
        {value}
      </div>
      {hint ? <div className="text-xs text-slate-500 dark:text-slate-400">{hint}</div> : null}
    </Card>
  );
}

export function LegalDisclaimer({ className }: { className?: string }) {
  return (
    <p className={cn('text-xs leading-relaxed text-slate-500 dark:text-slate-400', className)}>
      IELTS® is a registered trademark of British Council, IDP and Cambridge University Press &amp;
      Assessment. GoPrep.uz is not affiliated with or endorsed by them.
    </p>
  );
}
