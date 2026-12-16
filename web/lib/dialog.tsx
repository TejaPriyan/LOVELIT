// Dialogs. Built on the browser's own <dialog> element, which traps focus inside, makes the rest of the page
// inert, closes on Escape and hands focus back to whatever opened it. confirmAction() asks a yes/no question
// from anywhere and returns the answer.

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from './icons.tsx';
import { createStore } from './store.ts';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** a sentence under the title that says what the dialog is for */
  description?: string;
}

/**
 * A modal dialog that the page stops drawing while it is still open (the Share and Preview dialogs work that
 * way) never goes through close(), and the browser then leaves the keyboard on nothing at all: the person who
 * pressed Escape has to tab through the whole page again. This remembers what had the keyboard when the dialog
 * opened and gives it back when the dialog goes away. A dialog that closes itself is handed back by the browser.
 * It has to be called before the effect that shows the dialog, which is what moves the keyboard into it.
 */
export function useReturnFocus(open = true): void {
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    return () => {
      const now = document.activeElement;
      if (opener?.isConnected && (!now || now === document.body)) opener.focus();
    };
  }, [open]);
}

export function Modal({ open, onClose, title, children, footer, size = 'md', description }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useReturnFocus(open);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`modal modal-${size}`}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        // a press on the dimmed area outside the panel closes the dialog
        if (e.target === ref.current) onClose();
      }}
    >
      {open ? (
        <div className="modal-panel">
          <header className="modal-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
              <Icon name="close" />
            </button>
          </header>
          {description ? (
            <p id={descId} className="modal-desc">
              {description}
            </p>
          ) : null}
          <div className="modal-body">{children}</div>
          {footer ? <footer className="modal-foot">{footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}

interface ConfirmRequest {
  id: number;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: 'normal' | 'danger';
  resolve: (answer: boolean) => void;
}

const pending = createStore<ConfirmRequest[]>([]);
let counter = 0;

export function confirmAction(opts: { title: string; message: string; confirmLabel?: string; cancelLabel?: string; tone?: 'normal' | 'danger' }): Promise<boolean> {
  return new Promise((resolve) => {
    const id = ++counter;
    pending.set((l) => [...l, { id, title: opts.title, message: opts.message, confirmLabel: opts.confirmLabel ?? 'Confirm', cancelLabel: opts.cancelLabel ?? 'Cancel', tone: opts.tone ?? 'normal', resolve }]);
  });
}

export function ConfirmHost() {
  const list = pending.use();
  const current = list[0];
  const answer = (value: boolean) => {
    if (!current) return;
    pending.set((l) => l.filter((r) => r.id !== current.id));
    current.resolve(value);
  };
  return (
    <Modal
      open={!!current}
      onClose={() => answer(false)}
      title={current?.title ?? ''}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-quiet" onClick={() => answer(false)}>
            {current?.cancelLabel ?? 'Cancel'}
          </button>
          <button type="button" className={current?.tone === 'danger' ? 'btn btn-danger' : 'btn btn-primary'} onClick={() => answer(true)}>
            {current?.confirmLabel ?? 'Confirm'}
          </button>
        </>
      }
    >
      <p>{current?.message}</p>
    </Modal>
  );
}
