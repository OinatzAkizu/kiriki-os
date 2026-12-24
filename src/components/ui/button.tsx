import clsx from 'clsx';
import { LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const base = 'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm font-[510] transition-[background-color,border-color,color,opacity] duration-100 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-10';
const variants: Record<Variant, string> = {
  primary: 'bg-action text-on-action hover:opacity-88',
  secondary: 'border border-line-strong/60 bg-panel text-text hover:bg-raised',
  ghost: 'text-text-2 hover:bg-raised hover:text-text',
  danger: 'border border-neg/60 text-neg hover:bg-neg/10',
};
const sizes = { sm: 'h-7 px-2 text-xs', md: 'h-8 px-3 text-sm' };

export function Button({ variant = 'secondary', size = 'md', busy, icon, children, className, disabled, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant; size?: keyof typeof sizes; busy?: boolean; icon?: ReactNode;
}) {
  return (
    <button type={type} className={clsx(base, variants[variant], sizes[size], className)} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy ? <LoaderCircle size={14} className="animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

export function LinkButton({ href, variant = 'secondary', size = 'md', icon, children, className }: { href: string; variant?: Variant; size?: keyof typeof sizes; icon?: ReactNode; children: ReactNode; className?: string }) {
  return <Link href={href} className={clsx(base, variants[variant], sizes[size], className)}>{icon}{children}</Link>;
}

/** Botón de icono: la etiqueta es obligatoria y se muestra como descripción emergente. */
export function IconButton({ label, shortcut, side = 'bottom', className, children, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; shortcut?: string; side?: 'bottom' | 'top' | 'right' | 'left' }) {
  return (
    <Tooltip label={label} shortcut={shortcut} side={side}>
      <button type={type} aria-label={label} className={clsx('grid size-7 shrink-0 place-items-center rounded-sm text-text-2 transition-colors duration-100 hover:bg-raised hover:text-text disabled:opacity-40 pointer-coarse:size-10', className)} {...rest}>{children}</button>
    </Tooltip>
  );
}

const sides = {
  bottom: 'top-full left-1/2 mt-1.5 -translate-x-1/2', top: 'bottom-full left-1/2 mb-1.5 -translate-x-1/2',
  right: 'left-full top-1/2 ml-2 -translate-y-1/2', left: 'right-full top-1/2 mr-2 -translate-y-1/2',
};
export function Tooltip({ label, shortcut, side = 'bottom', children, className }: { label: string; shortcut?: string; side?: keyof typeof sides; children: ReactNode; className?: string }) {
  return (
    <span className={clsx('group/tip relative inline-flex', className)}>
      {children}
      <span aria-hidden className={clsx('pointer-events-none absolute z-50 hidden w-max max-w-56 items-center gap-2 rounded-sm bg-raised px-2 py-1 text-xs text-text shadow-lift group-hover/tip:flex group-has-focus-visible/tip:flex pointer-coarse:!hidden', sides[side])}>
        {label}{shortcut && <Kbd>{shortcut}</Kbd>}
      </span>
    </span>
  );
}
export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="rounded-[4px] border border-line bg-bg px-1 font-mono text-2xs text-text-2">{children}</kbd>;
