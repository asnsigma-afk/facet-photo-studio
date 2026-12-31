import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { Check, Info, TriangleAlert } from 'lucide-react';
import type { HistogramData, ToastMessage } from '../types';

/* ---------- Brand mark ---------- */

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#F2A65A" />
      <circle cx="16" cy="16" r="7.4" fill="none" stroke="#171812" strokeWidth="2.1" />
      <path d="M16 8.6 20.8 16h-9.6L16 8.6Z" fill="#171812" />
    </svg>
  );
}

/* ---------- Sliders & toggles ---------- */

interface RangeControlProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  onBegin?: () => void;
  onEnd?: () => void;
  min?: number;
  max?: number;
  step?: number;
  signed?: boolean;
  unit?: string;
  disabled?: boolean;
  /** When set, double-clicking the control resets to this value. */
  resetValue?: number;
}

export function RangeControl({
  label,
  value,
  onChange,
  onBegin,
  onEnd,
  min = 0,
  max = 100,
  step = 1,
  signed = false,
  unit = '',
  disabled = false,
  resetValue,
}: RangeControlProps) {
  const id = useId();
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));

  // Fast slider drags fire many change events per frame. Coalesce them into one
  // update per animation frame so each edit costs a single render.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const pendingRef = useRef<number | null>(null);
  const frameRef = useRef(0);

  const flush = () => {
    if (frameRef.current) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    }
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending !== null) onChangeRef.current(pending);
  };

  const queue = (next: number) => {
    pendingRef.current = next;
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      const pending = pendingRef.current;
      pendingRef.current = null;
      if (pending !== null) onChangeRef.current(pending);
    });
  };

  useEffect(
    () => () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    },
    [],
  );

  const finish = () => {
    flush();
    onEnd?.();
  };

  const canReset = resetValue !== undefined && !disabled;
  const reset = () => {
    if (!canReset || resetValue === undefined) return;
    flush();
    onBegin?.();
    onChangeRef.current(resetValue);
    onEnd?.();
  };

  return (
    <div
      className={`control ${disabled ? 'is-disabled' : ''}`}
      title={canReset ? 'Double-click to reset' : undefined}
      onDoubleClick={canReset ? reset : undefined}
    >
      <div className="control-head">
        <label className="control-label" htmlFor={id}>
          {label}
        </label>
        <output className="control-value" htmlFor={id}>
          {signed && value > 0 ? '+' : ''}
          {value}
          {unit}
        </output>
      </div>
      <input
        id={id}
        className="range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        style={{ '--fill': `${pct}%` } as CSSProperties}
        onChange={(event) => queue(Number(event.target.value))}
        onPointerDown={() => {
          flush();
          onBegin?.();
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
        onKeyDown={(event) => {
          if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') onBegin?.();
        }}
        onKeyUp={(event) => {
          if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') finish();
        }}
        onBlur={finish}
      />
    </div>
  );
}

interface ToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Toggle({ label, description, checked, onChange }: ToggleProps) {
  const id = useId();
  return (
    <div className="toggle-row">
      <div className="toggle-copy">
        <label className="toggle-label" htmlFor={id}>
          {label}
        </label>
        {description ? <span className="toggle-desc">{description}</span> : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className="switch"
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}

/* ---------- Small building blocks ---------- */

export function StatusPill({
  tone,
  children,
}: {
  tone: 'local' | 'ai' | 'hybrid';
  children: ReactNode;
}) {
  return (
    <span
      className={`status-pill ${tone === 'ai' ? 'ai' : tone === 'hybrid' ? 'hybrid' : ''}`}
    >
      <span className="dot" aria-hidden="true" />
      {children}
    </span>
  );
}

export function Callout({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'warn' | 'ok';
  children: ReactNode;
}) {
  const Icon = tone === 'ok' ? Check : tone === 'warn' ? Info : Info;
  return (
    <div className={`callout ${tone}`}>
      <Icon size={14} strokeWidth={2.1} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

export function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel-section">
      <div className="section-head">
        <h3 className="section-title">{title}</h3>
        {aside ? <span className="section-note">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

/* ---------- Histogram ---------- */

function linePath(values: number[]): string {
  return values
    .map((value, index) => `${index === 0 ? 'M' : 'L'}${index.toFixed(2)} ${(28 - value * 26).toFixed(2)}`)
    .join(' ');
}

export function Histogram({ data }: { data: HistogramData | null }) {
  return (
    <div className="histogram-card">
      <div className="histogram-head">
        <span className="histogram-title">Live histogram</span>
        <span className="histogram-legend" aria-hidden="true">
          <span>
            <i style={{ background: '#e27868' }} />R
          </span>
          <span>
            <i style={{ background: '#9fbf8f' }} />G
          </span>
          <span>
            <i style={{ background: '#7d9ee8' }} />B
          </span>
        </span>
      </div>
      {data ? (
        <svg
          className="histogram-svg"
          viewBox="0 0 43 28"
          preserveAspectRatio="none"
          role="img"
          aria-label="Color histogram of the current image"
        >
          <line x1="0" y1="27.5" x2="43" y2="27.5" stroke="rgba(244,239,229,.1)" strokeWidth="0.3" />
          <g style={{ mixBlendMode: 'screen' }}>
            <path d={`${linePath(data.r)} L43 28 L0 28 Z`} fill="#e27868" opacity="0.16" />
            <path d={linePath(data.r)} fill="none" stroke="#e27868" strokeWidth="0.45" opacity="0.8" />
            <path d={`${linePath(data.g)} L43 28 L0 28 Z`} fill="#9fbf8f" opacity="0.14" />
            <path d={linePath(data.g)} fill="none" stroke="#9fbf8f" strokeWidth="0.45" opacity="0.8" />
            <path d={`${linePath(data.b)} L43 28 L0 28 Z`} fill="#7d9ee8" opacity="0.16" />
            <path d={linePath(data.b)} fill="none" stroke="#7d9ee8" strokeWidth="0.45" opacity="0.8" />
          </g>
        </svg>
      ) : (
        <div className="histogram-empty">Reading tones…</div>
      )}
    </div>
  );
}

/* ---------- Toasts ---------- */

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}) {
  const icons = {
    ok: Check,
    info: Info,
    warn: TriangleAlert,
  };
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => {
        const Icon = icons[toast.tone];
        return (
          <div key={toast.id} className={`toast ${toast.tone}`} role="status">
            <span className="toast-icon" aria-hidden="true">
              <Icon size={14} strokeWidth={2.2} />
            </span>
            <span className="toast-text">{toast.text}</span>
            <button
              type="button"
              className="toast-close"
              aria-label="Dismiss message"
              onClick={() => onDismiss(toast.id)}
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
