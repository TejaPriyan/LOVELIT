// Short messages that confirm something happened or say what went wrong. They are announced to screen
// readers, disappear on their own, and can be dismissed. An action keeps one name from button to toast:
// the "Publish" button leads to "Published".

import { createStore } from './store.ts';
import { Icon } from './icons.tsx';

export interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
  action?: { label: string; run: () => void };
}

const store = createStore<ToastItem[]>([]);
let counter = 0;

function push(kind: ToastItem['kind'], message: string, action?: ToastItem['action']): void {
  if (!message) return;
  const id = ++counter;
  store.set((list) => [...list.filter((t) => t.message !== message), { id, kind, message, ...(action ? { action } : {}) }].slice(-4));
  window.setTimeout(() => dismiss(id), kind === 'error' ? 9000 : 5000);
}

export function dismiss(id: number): void {
  store.set((list) => list.filter((t) => t.id !== id));
}

export const toast = {
  success: (message: string, action?: ToastItem['action']) => push('success', message, action),
  error: (message: string) => push('error', message),
  info: (message: string, action?: ToastItem['action']) => push('info', message, action),
};

export function ToastHost() {
  const items = store.use();
  return (
    <div className="toasts" role="region" aria-label="Notifications">
      <div aria-live="polite" aria-atomic="false">
        {items.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
            <span className="toast-icon" aria-hidden="true">
              <Icon name={t.kind === 'error' ? 'warning' : t.kind === 'success' ? 'check' : 'info'} size={18} />
            </span>
            <span className="toast-text">{t.message}</span>
            {t.action ? (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  t.action?.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            ) : null}
            <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
