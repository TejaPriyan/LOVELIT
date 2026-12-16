// The small inputs the studio's panels are made of. They are controlled, report every change as it happens
// (so the page follows a slider while it is dragged) and leave it to the caller to decide how changes are
// grouped for undo.

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../lib/icons.tsx';

/** The colours offered in every colour menu: the brand palette first, then shades that sit well with it. */
export const SWATCHES: readonly string[] = [
  '#30262C', '#675760', '#FFFFFF', '#FFF8F1', '#F4DCE3', '#E8B7C4',
  '#C98799', '#8B4F63', '#733F51', '#DDE8D6', '#9DB894', '#5D7A56',
  '#E9E0F4', '#B7A3D6', '#7C65A8', '#EAD9C5', '#B08A5E', '#D9B25F',
  '#F2C6A0', '#E58F7B', '#A9C7D8', '#5F8FA8', '#2F4A5A', '#1E1A1D',
];

/** '8b4f63', '#8B4' and '#8b4f63' all become '#8B4F63'; anything that is not a colour becomes null. */
export function normalizeHex(input: string): string | null {
  let s = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) s = s.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(s)) return null;
  return `#${s.toUpperCase()}`;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const roundTo = (v: number, decimals: number) => {
  const k = 10 ** decimals;
  return Math.round(v * k) / k;
};

// ---- colour ----------------------------------------------------------------------------------------------

export interface ColorFieldProps {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  /** offer a way to have no colour at all (for a box fill, an outline, a border) */
  allowNone?: boolean;
  noneLabel?: string;
}

export function ColorField({ label, value, onChange, allowNone = false, noneLabel = 'No colour' }: ColorFieldProps) {
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState<string | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const popId = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (root.current && e.target instanceof Node && !root.current.contains(e.target)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);

  const current = value ?? '';
  const pick = (c: string | null) => {
    onChange(c);
    setHex(null);
  };
  return (
    <div className="ins-row color-field" ref={root}>
      <span className="ins-label" id={`${popId}-l`}>
        {label}
      </span>
      <button ref={button} type="button" className="swatch-button" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? popId : undefined} aria-labelledby={`${popId}-l ${popId}-v`} onClick={() => setOpen((o) => !o)}>
        <span className={value ? 'swatch' : 'swatch swatch-none'} style={value ? { background: value } : undefined} />
        <span className="swatch-hex" id={`${popId}-v`}>
          {value ? value.slice(0, 7).toUpperCase() : noneLabel}
        </span>
        <Icon name="down" size={14} />
      </button>
      {open ? (
        <div className="color-pop" id={popId} role="dialog" aria-label={`${label}: choose a colour`}>
          <div className="swatch-grid">
            {SWATCHES.map((c) => (
              <button key={c} type="button" className={current.slice(0, 7).toUpperCase() === c.toUpperCase() ? 'swatch-cell is-on' : 'swatch-cell'} style={{ background: c }} aria-label={c} aria-pressed={current.slice(0, 7).toUpperCase() === c.toUpperCase()} onClick={() => pick(c)} />
            ))}
          </div>
          <div className="color-custom">
            <input id={`${popId}-picker`} name="colorPicker" type="color" aria-label={`${label}: pick any colour`} value={value ? value.slice(0, 7) : '#ffffff'} onChange={(e) => pick(e.target.value.toUpperCase())} />
            <input
              id={`${popId}-hex`}
              name="colorHex"
              type="text"
              className="input input-small"
              aria-label={`${label}: colour code`}
              spellCheck={false}
              autoComplete="off"
              maxLength={9}
              placeholder="#8B4F63"
              value={hex ?? (value ? value.slice(0, 7).toUpperCase() : '')}
              onChange={(e) => {
                setHex(e.target.value);
                const n = normalizeHex(e.target.value);
                if (n) onChange(n);
              }}
              onBlur={() => setHex(null)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const n = normalizeHex(e.currentTarget.value);
                  if (n) pick(n);
                  setOpen(false);
                  button.current?.focus();
                }
              }}
            />
          </div>
          {hex !== null && normalizeHex(hex) === null && hex.trim() !== '' ? <p className="field-error small">Use a colour code such as #8B4F63.</p> : null}
          {allowNone ? (
            <button type="button" className="btn btn-quiet btn-small btn-block" onClick={() => pick(null)}>
              {noneLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ---- numbers ---------------------------------------------------------------------------------------------

export interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  decimals?: number;
  disabled?: boolean;
}

export function NumberField({ label, value, onChange, min = -Infinity, max = Infinity, step = 1, unit, decimals = 0, disabled }: NumberFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(roundTo(value, decimals));
  const settle = () => {
    if (draft !== null) {
      const v = Number(draft);
      if (draft.trim() !== '' && Number.isFinite(v)) onChange(clamp(roundTo(v, decimals), min, max));
      setDraft(null);
    }
  };
  return (
    <div className="num">
      <label htmlFor={id}>{label}</label>
      <div className="num-box">
        <input
          id={id}
          className="input input-small"
          type="number"
          inputMode="decimal"
          value={shown}
          min={Number.isFinite(min) ? min : undefined}
          max={Number.isFinite(max) ? max : undefined}
          step={step}
          disabled={disabled}
          onChange={(e) => {
            setDraft(e.target.value);
            const v = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) onChange(roundTo(v, decimals));
          }}
          onBlur={settle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              settle();
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              setDraft(null);
              e.currentTarget.blur();
            }
          }}
        />
        {unit ? <span className="num-unit">{unit}</span> : null}
      </div>
    </div>
  );
}

export interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** how the value is written next to the label */
  format?: (value: number) => string;
  disabled?: boolean;
}

export function SliderField({ label, value, min, max, step = 1, onChange, format, disabled }: SliderFieldProps) {
  const id = useId();
  const text = format ? format(value) : String(value);
  return (
    <div className="slider">
      <div className="slider-head">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{text}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={clamp(value, min, max)} disabled={disabled} aria-valuetext={text} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

// ---- choices and buttons ---------------------------------------------------------------------------------

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  /** show only the icon (the label is still read out) */
  iconOnly?: boolean;
  disabled?: boolean;
}

export function Choice<T extends string>({ label, value, options, onChange, wrap = false, dense = false }: { label: string; value: T; options: ChoiceOption<T>[]; onChange: (v: T) => void; wrap?: boolean; dense?: boolean }) {
  return (
    <div className={['choice', wrap ? 'choice-wrap' : '', dense ? 'choice-dense' : ''].filter(Boolean).join(' ')} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} disabled={o.disabled} title={o.icon && o.iconOnly ? o.label : undefined} onClick={() => onChange(o.value)}>
          {o.icon ? <Icon name={o.icon} size={18} /> : null}
          {o.icon && o.iconOnly ? <span className="sr-only">{o.label}</span> : <span>{o.label}</span>}
        </button>
      ))}
    </div>
  );
}

export interface ToolButtonProps {
  icon: IconName;
  label: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  /** a short text beside the icon */
  text?: string;
}

export function ToolButton({ icon, label, onClick, pressed, disabled, text }: ToolButtonProps) {
  return (
    <button type="button" className={text ? 'tool-button tool-button-text' : 'tool-button'} aria-label={text ? undefined : label} title={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <Icon name={icon} size={18} />
      {text ? <span>{text}</span> : null}
    </button>
  );
}

export function TextField({ label, value, onChange, placeholder, maxLength, multiline, rows = 3, hint }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number; multiline?: boolean; rows?: number; hint?: string }) {
  const id = useId();
  return (
    <div className="ins-field">
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea id={id} className="textarea textarea-small" rows={rows} value={value} maxLength={maxLength} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} className="input input-small" type="text" value={value} maxLength={maxLength} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint ? <p className="ins-hint">{hint}</p> : null}
    </div>
  );
}

export function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <section className="ins-section">
      <h3 className="ins-title">{title}</h3>
      {hint ? <p className="ins-hint">{hint}</p> : null}
      {children}
    </section>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ins-row">
      <span className="ins-label">{label}</span>
      <div className="ins-control">{children}</div>
    </div>
  );
}
