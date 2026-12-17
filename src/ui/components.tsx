import React, { useEffect, useId, useRef, useState } from 'react';
import { attachSwipeDismiss } from './gestures';
import { Icon } from './icons';

export function Card({
  children,
  className = '',
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div className={`card ${className}`} style={style}>
      {children}
    </div>
  );
}

export function CardHead({
  title,
  icon,
  hint,
  right,
}: {
  title: string;
  icon?: React.ReactNode;
  hint?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="card-head">
      <div className="row" style={{ gap: 9 }}>
        {icon && (
          <span className="stat-ico" style={{ width: 26, height: 26, fontSize: 13 }}>
            {icon}
          </span>
        )}
        <div>
          <h3>{title}</h3>
          {hint && <div className="hint">{hint}</div>}
        </div>
      </div>
      {right}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  const titleId = useId();
  const overlayRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const [rendered, setRendered] = useState(open);
  const [phase, setPhase] = useState<'enter' | 'open' | 'closing'>(open ? 'open' : 'closing');

  // Keep mounted through short exit transition so animations never abruptly chop
  useEffect(() => {
    if (open) {
      prevFocusRef.current = document.activeElement as HTMLElement | null;
      setRendered(true);
      setPhase('enter');
      const raf = window.requestAnimationFrame(() => setPhase('open'));
      document.body.classList.add('modal-open');
      return () => window.cancelAnimationFrame(raf);
    }
    if (!rendered) return;
    setPhase('closing');
    document.body.classList.remove('modal-open');
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(() => {
      setRendered(false);
      prevFocusRef.current?.focus?.();
    }, reduced ? 0 : 190);
    return () => window.clearTimeout(t);
  }, [open, rendered]);

  useEffect(() => () => { document.body.classList.remove('modal-open'); }, []);

  // Focus initial control inside modal & trap Tab + handle Escape
  useEffect(() => {
    if (!open || !rendered) return;
    const sheet = sheetRef.current;
    if (!sheet) return;
    const focusables = () =>
      Array.from(
        sheet.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
    const t = window.setTimeout(() => {
      if (!sheet.contains(document.activeElement)) {
        (focusables()[0] ?? sheet).focus();
      }
    }, 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        const list = focusables();
        if (!list.length) return;
        const first = list[0];
        const last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, rendered, onClose]);

  // 1:1 downward swipe-to-dismiss on mobile bottom sheets
  useEffect(() => {
    if (!open || !rendered) return;
    const sheet = sheetRef.current;
    const overlay = overlayRef.current;
    if (!sheet) return;
    return attachSwipeDismiss(sheet, {
      axis: 'y',
      direction: 1,
      dismissRatio: 0.32,
      velocityThreshold: 0.45,
      canStart: (e) => {
        if (window.innerWidth > 640) return false;
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-sheet-handle]') || sheet.scrollTop <= 0) {
          return !target?.closest('button, a, input, select, textarea');
        }
        return false;
      },
      onProgress: (p) => {
        if (overlay) overlay.style.opacity = String(Math.max(0.2, 1 - p * 0.8));
      },
      onDismiss: () => {
        if (overlay) overlay.style.opacity = '';
        onClose();
      },
    });
  }, [open, rendered, onClose]);

  if (!rendered) return null;
  return (
    <div
      ref={overlayRef}
      className="overlay"
      data-state={phase}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={sheetRef} tabIndex={-1} className={`modal ${wide ? 'wide' : ''}`} data-state={phase}>
        <div className="sheet-grab" data-sheet-handle aria-hidden="true">
          <span />
        </div>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Confirm({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel = 'Delete',
  tone = 'bad',
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: string;
  confirmLabel?: string;
  tone?: 'bad' | 'warn' | 'primary';
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className={`btn ${tone}`}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="soft">{body}</p>
    </Modal>
  );
}

export function Empty({
  icon,
  title,
  hint,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <div className="big">{icon ?? <Icon name="today" size={26} />}</div>
      <div className="title">{title}</div>
      {hint && <div className="small">{hint}</div>}
      {action}
    </div>
  );
}

export function Bar({
  value,
  tone = 'accent',
  thin,
}: {
  value: number;
  tone?: 'accent' | 'ok' | 'warn' | 'bad' | 'geo';
  thin?: boolean;
}) {
  return (
    <div className={`bar ${tone === 'accent' ? '' : tone} ${thin ? 'thin' : ''}`}>
      <div style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Seg<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.value} className={o.value === value ? 'active' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function HubTabs({
  tabs,
  current,
  onNavigate,
}: {
  tabs: Array<{ to: string; label: string; badge?: number }>;
  current: string;
  onNavigate: (to: string) => void;
}) {
  if (tabs.length <= 1) return null;
  return (
    <nav className="hub-tabs" aria-label="Section switcher">
      {tabs.map((t) => (
        <button
          key={t.to}
          className={`hub-tab ${current === t.to ? 'active' : ''}`}
          aria-current={current === t.to ? 'page' : undefined}
          onClick={() => onNavigate(t.to)}
        >
          <span>{t.label}</span>
          {t.badge && t.badge > 0 ? <span className="hub-tab-badge">{t.badge}</span> : null}
        </button>
      ))}
    </nav>
  );
}

export function RChip({ count }: { count: number }) {
  if (count <= 0) return <span className="chip">R0</span>;
  return <span className={`r-chip r${Math.min(count, 5)}`}>R{Math.min(count, 5)}</span>;
}

export function Field({
  label,
  children,
  className = '',
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`field ${className}`}>
      <label>{label}</label>
      {children}
    </div>
  );
}

export function StatusChip({ status }: { status: string }) {
  if (status === 'revised') return <span className="chip geo">Revised</span>;
  if (status === 'completed') return <span className="chip ok">Completed</span>;
  if (status === 'in_progress') return <span className="chip info">In Progress</span>;
  return <span className="chip">To Do</span>;
}

export function todayInput(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
