import { useEffect, type ReactNode } from 'react';

interface SheetProps {
  title?: string;
  onClose: () => void;
  children: ReactNode;
}

/** A bottom sheet over a dimmed backdrop. Tap outside or press Escape to close. */
export function Sheet({ title, onClose, children }: SheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        {title && <h2 className="sheet-title">{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export interface ConfirmRequest {
  title: string;
  message?: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

export function ConfirmSheet({ request, onClose }: { request: ConfirmRequest; onClose: () => void }) {
  return (
    <Sheet title={request.title} onClose={onClose}>
      {request.message && <p className="sheet-text">{request.message}</p>}
      <div className="sheet-actions">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          className={`btn ${request.danger ? 'btn-danger' : 'btn-primary'}`}
          onClick={() => {
            onClose();
            request.onConfirm();
          }}
        >
          {request.confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}
