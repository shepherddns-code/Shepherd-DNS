import clsx from 'clsx';
import { Loader2 } from 'lucide-react';
import type { Policy } from '../../types';

// ── StatusPill ─────────────────────────────────────────────────

type PillVariant = 'allowed' | 'blocked' | 'scheduled' | 'review' | 'unknown' | 'protected';

const PILL_CLASSES: Record<PillVariant, string> = {
  allowed:   'bg-green-50 text-status-allowed',
  blocked:   'bg-red-50 text-status-blocked',
  scheduled: 'bg-amber-50 text-amber-700',
  review:    'bg-purple-50 text-status-review',
  unknown:   'bg-gray-100 text-status-unknown',
  protected: 'bg-green-50 text-status-allowed',
};

export function StatusPill({ variant, children }: { variant: PillVariant; children: React.ReactNode }) {
  return (
    <span className={clsx('inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold', PILL_CLASSES[variant])}>
      {children}
    </span>
  );
}

// ── PolicyBadge ────────────────────────────────────────────────

const POLICY_CONFIG: Record<Policy, { label: string; className: string }> = {
  allow:         { label: '✓ Allow',       className: 'bg-green-50 text-status-allowed hover:bg-green-100' },
  block:         { label: '✗ Block',        className: 'bg-red-50 text-status-blocked hover:bg-red-100' },
  schedule_only: { label: '⏰ Schedule',    className: 'bg-amber-50 text-amber-700 hover:bg-amber-100' },
  ask_parent:    { label: '? Ask Parent',   className: 'bg-purple-50 text-status-review hover:bg-purple-100' },
  log_only:      { label: '👁 Log Only',    className: 'bg-gray-100 text-status-unknown hover:bg-gray-200' },
};

export function PolicyBadge({ policy, onClick }: { policy: Policy; onClick?: () => void }) {
  const cfg = POLICY_CONFIG[policy] ?? POLICY_CONFIG.log_only;
  return (
    <button
      onClick={onClick}
      className={clsx(
        'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold transition-colors',
        cfg.className,
        onClick ? 'cursor-pointer' : 'cursor-default'
      )}
    >
      {cfg.label}
    </button>
  );
}

// ── Spinner ────────────────────────────────────────────────────

export function Spinner({ size = 20, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={clsx('animate-spin text-brand-blue', className)} />;
}

export function FullPageSpinner() {
  return (
    <div className="flex items-center justify-center h-full min-h-64">
      <Spinner size={32} />
    </div>
  );
}

// ── Card ───────────────────────────────────────────────────────

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={clsx('card', className)}>{children}</div>;
}

export function CardHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between mb-4">
      <div>
        <div className="text-sm font-bold text-content-primary">{title}</div>
        {subtitle && <div className="text-xs text-content-muted mt-0.5">{subtitle}</div>}
      </div>
      {action}
    </div>
  );
}

// ── EmptyState ─────────────────────────────────────────────────

export function EmptyState({ icon, title, description, action }: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      {icon && <div className="text-4xl mb-3">{icon}</div>}
      <div className="text-sm font-bold text-content-primary mb-1">{title}</div>
      {description && <div className="text-xs text-content-muted max-w-xs">{description}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ── PageHeader ─────────────────────────────────────────────────

export function PageHeader({ title, subtitle, action }: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between mb-6">
      <div>
        <h1 className="text-lg font-bold text-content-primary">{title}</h1>
        {subtitle && <p className="text-sm text-content-muted mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

// ── MaturityBadge ──────────────────────────────────────────────

const MATURITY_LABELS: Record<number, { label: string; color: string }> = {
  0: { label: 'Essential',  color: 'bg-blue-50 text-blue-700' },
  1: { label: 'Everyone',   color: 'bg-green-50 text-green-700' },
  2: { label: 'Kids',       color: 'bg-teal-50 text-teal-700' },
  3: { label: 'Teen',       color: 'bg-amber-50 text-amber-700' },
  4: { label: 'Mature',     color: 'bg-orange-50 text-orange-700' },
  5: { label: 'Adult',      color: 'bg-red-50 text-red-700' },
};

export function MaturityBadge({ level }: { level: number }) {
  const cfg = MATURITY_LABELS[level] ?? MATURITY_LABELS[3];
  return (
    <span className={clsx('inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold', cfg.color)}>
      L{level} · {cfg.label}
    </span>
  );
}

// ── Toggle ─────────────────────────────────────────────────────

export function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={clsx(
        'relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200',
        checked ? 'bg-brand-blue' : 'bg-gray-200'
      )}
    >
      <span className={clsx(
        'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transform transition duration-200',
        checked ? 'translate-x-4' : 'translate-x-0'
      )} />
    </button>
  );
}

// ── Modal ──────────────────────────────────────────────────────

export function Modal({ open, onClose, title, children }: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-card shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border">
          <h2 className="text-base font-bold">{title}</h2>
          <button onClick={onClose} className="text-content-muted hover:text-content-primary transition-colors text-lg leading-none">✕</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

// ── Confirm dialog ─────────────────────────────────────────────

export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', danger = false }: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-sm text-content-secondary mb-5">{message}</p>
      <div className="flex gap-3 justify-end">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={() => { onConfirm(); onClose(); }}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
