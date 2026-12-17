import React, { createContext, useCallback, useContext } from 'react';
import { Toaster, toast } from 'sonner';
import { Icon } from './icons';

export type ToastKind = 'info' | 'ok' | 'bad';

interface ToastCtx {
  push: (msg: string, kind?: ToastKind) => void;
}

const Ctx = createContext<ToastCtx>({ push: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const push = useCallback((msg: string, kind: ToastKind = 'info') => {
    const duration = kind === 'bad' ? 5200 : 3200;
    const iconName = kind === 'ok' ? 'check' : kind === 'bad' ? 'alert' : 'today';

    toast.custom(
      (id) => (
        <div
          role={kind === 'bad' ? 'alert' : 'status'}
          className={`toast ${kind}`}
        >
          <span className={`toast-ico ${kind}`} aria-hidden="true">
            <Icon name={iconName} size={14} />
          </span>
          <span className="toast-msg">{msg}</span>
          <button
            type="button"
            className="toast-close"
            aria-label="Dismiss notification"
            onClick={() => toast.dismiss(id)}
          >
            <Icon name="close" size={13} />
          </button>
        </div>
      ),
      { duration },
    );
  }, []);

  return (
    <Ctx.Provider value={{ push }}>
      {children}
      <Toaster
        position="bottom-right"
        visibleToasts={4}
        gap={8}
        offset={20}
        mobileOffset={{ bottom: 72, left: 12, right: 12 }}
      />
    </Ctx.Provider>
  );
}

export function useToast() {
  return useContext(Ctx);
}
