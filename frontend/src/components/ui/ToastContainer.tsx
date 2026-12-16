import { useToastStore, Toast } from '../../stores/toast';
import clsx from 'clsx';

const ICONS: Record<string, string> = {
  success: '✓',
  error:   '✕',
  warning: '⚠',
  info:    'ℹ',
};

const CLASSES: Record<string, string> = {
  success: 'bg-white border-l-4 border-status-allowed text-content-primary',
  error:   'bg-white border-l-4 border-status-blocked text-content-primary',
  warning: 'bg-white border-l-4 border-brand-gold text-content-primary',
  info:    'bg-white border-l-4 border-brand-blue text-content-primary',
};

const ICON_CLASSES: Record<string, string> = {
  success: 'text-status-allowed',
  error:   'text-status-blocked',
  warning: 'text-amber-600',
  info:    'text-brand-blue',
};

function ToastItem({ toast }: { toast: Toast }) {
  const remove = useToastStore(s => s.remove);
  return (
    <div
      className={clsx(
        'flex items-start gap-3 px-4 py-3 rounded-lg shadow-lg min-w-64 max-w-sm',
        'animate-in slide-in-from-right-4 duration-200',
        CLASSES[toast.variant]
      )}
    >
      <span className={clsx('text-sm font-bold flex-shrink-0 mt-0.5', ICON_CLASSES[toast.variant])}>
        {ICONS[toast.variant]}
      </span>
      <span className="text-sm flex-1 leading-relaxed">{toast.message}</span>
      <button
        onClick={() => remove(toast.id)}
        className="text-content-muted hover:text-content-primary transition-colors text-sm leading-none flex-shrink-0 ml-1"
      >
        ✕
      </button>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useToastStore(s => s.toasts);
  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2">
      {toasts.map(toast => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
