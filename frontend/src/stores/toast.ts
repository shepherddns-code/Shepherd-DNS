import { create } from 'zustand';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface Toast {
  id: string;
  message: string;
  variant: ToastVariant;
  duration?: number; // ms, default 4000
}

interface ToastState {
  toasts: Toast[];
  add: (message: string, variant?: ToastVariant, duration?: number) => void;
  remove: (id: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
  warning: (message: string) => void;
}

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],

  add: (message, variant = 'info', duration = 4000) => {
    const id = Math.random().toString(36).slice(2);
    set(s => ({ toasts: [...s.toasts, { id, message, variant, duration }] }));
    if (duration > 0) setTimeout(() => get().remove(id), duration);
  },

  remove: (id) => set(s => ({ toasts: s.toasts.filter(t => t.id !== id) })),

  success: (message) => get().add(message, 'success'),
  error:   (message) => get().add(message, 'error', 6000),
  info:    (message) => get().add(message, 'info'),
  warning: (message) => get().add(message, 'warning', 5000),
}));

export function useToast() {
  return useToastStore(s => ({
    success: s.success,
    error:   s.error,
    info:    s.info,
    warning: s.warning,
    add:     s.add,
  }));
}
