import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { attachSwipeDismiss } from './gestures';
import { Icon } from './icons';

interface ToastItem {
  id: number;
  msg: string;
  kind: 'info' | 'ok' | 'bad';
  leaving?: boolean;
}
interface ToastCtx {
  push: (msg: string, kind?: ToastItem['kind']) => void;
}

const Ctx = createContext<ToastCtx>({ push: () => {} });
let seq = 1;

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: number) => void;
}) {
  const elRef = useRef<HTMLDivElement>(null);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    return attachSwipeDismiss(elRef.current, {
      axis: 'x',
      direction: 'both',
      dismissRatio: 0.3,
      velocityThreshold: 0.4,
      onDismiss: () => onDismiss(toast.id),
    });
  }, [toast.id, onDismiss]);

  const iconName = toast.kind === 'ok' ? 'check' : toast.kind === 'bad' ? 'alert' : 'today';

  return (
    <div
      ref={elRef}
      role={toast.kind === 'bad' ? 'alert' : 'status'}
      className={`toast ${toast.kind} ${entered && !toast.leaving ? 'is-visible' : 'is-hidden'}`}
    >
      <span className={`toast-ico ${toast.kind}`} aria-hidden="true">
        <Icon name={iconName} size={14} />
      </span>
      <span className="toast-msg">{toast.msg}</span>
      <button
        type="button"
        className="toast-close"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(toast.id)}
      >
        <Icon name="close" size={13} />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<Map<number, number>>(new Map());

  const dismiss = useCallback((id: number) => {
    const active = timers.current.get(id);
    if (active) {
      window.clearTimeout(active);
      timers.current.delete(id);
    }
    setToasts((list) => list.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    window.setTimeout(() => {
      setToasts((list) => list.filter((x) => x.id !== id));
    }, 180);
  }, []);

  const push = useCallback(
    (msg: string, kind: ToastItem['kind'] = 'info') => {
      const id = seq++;
      const duration = kind === 'bad' ? 5200 : 3200;
      setToasts((t) => [...t.slice(-3), { id, msg, kind }]);
      const timer = window.setTimeout(() => dismiss(id), duration);
      timers.current.set(id, timer);
    },
    [dismiss],
  );

  useEffect(
    () => () => {
      for (const t of timers.current.values()) window.clearTimeout(t);
      timers.current.clear();
    },
    [],
  );

  return (
    <Ctx.Provider value={{ push }}>
      {children}
      <div className="toast-zone" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  return useContext(Ctx);
}
