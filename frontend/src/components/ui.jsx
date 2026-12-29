import { useEffect, useId, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { t } from '../words.jsx';

// ---- Actions ---------------------------------------------------------------
// look: "primary" for the main action, "danger" for sending or deleting,
// "quiet" (default) for the rest, "plain" for text-only.
export function Button({ look = 'quiet', type = 'button', ...props }) {
  return <button type={type} className={`btn btn-${look}`} {...props} />;
}

// ---- Structure -------------------------------------------------------------
export function PageHead({ title, intro, children }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {children}
      {intro && <p className="intro">{intro}</p>}
    </header>
  );
}

export function Card({ title, aside, tone, children, as: Tag = 'section', ...props }) {
  return (
    <Tag className={`card${tone ? ` card-${tone}` : ''}`} {...props}>
      {title && <div className="card-head"><h2>{title}</h2>{aside}</div>}
      {children}
    </Tag>
  );
}

export const Rows = ({ children, ...props }) => <ul className="rows" {...props}>{children}</ul>;

// One line of a list. With onOpen the whole row opens the item; `before` holds
// a checkbox and `after` a status or button.
export function Row({ title, detail, note, before, after, done, onOpen, openLabel }) {
  const text = (
    <>
      <span className="row-title">{title}</span>
      {detail && <span className="row-detail">{detail}</span>}
      {note && <span className="row-note">{note}</span>}
    </>
  );
  return (
    <li className={done ? 'row done' : 'row'}>
      {before}
      {onOpen
        ? <button type="button" className="row-main" onClick={onOpen} aria-label={openLabel}>{text}</button>
        : <div className="row-main">{text}</div>}
      {after}
      {onOpen && <ChevronRight aria-hidden="true" className="icon chevron" />}
    </li>
  );
}

// Shows a list or screen once it's loaded, and one consistent message when it
// is loading, failed or empty.
export function Loaded({ query, isEmpty, empty, children }) {
  if (!query.data && query.error) {
    return <p className="state" role="alert">{t('common.loadFailed')} {query.error.message} <Button look="plain" onClick={query.reload}>{t('common.tryAgain')}</Button></p>;
  }
  if (!query.data) return <p className="state">{t('common.loading')}</p>;
  if (isEmpty?.(query.data)) return <p className="state">{empty}</p>;
  return children(query.data);
}

// ---- Status ----------------------------------------------------------------
export function Alert({ kind = 'error', children }) {
  if (!children) return null;
  return <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

const TONES = {
  waiting: ['checkin_pending', 'awaiting_admin', 'awaiting_trustee', 'scheduled', 'dispatching', 'sending', 'retrying', 'invited'],
  bad: ['failed', 'undelivered', 'declined'],
};
// `words` is the group in words.json that names each status.
export function Status({ value, words }) {
  const tone = Object.keys(TONES).find((k) => TONES[k].includes(value)) || 'good';
  return <span className={`status status-${tone}`}>{t(`${words}.${value}`)}</span>;
}

export function Progress({ value, total, label }) {
  const percent = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

// ---- Fields ----------------------------------------------------------------
// All take { label, hint, value, onChange(value) } plus the usual input attributes.
function Field({ label, hint, children }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': hint ? `${id}-hint` : undefined })}
      {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}

export const TextField = ({ label, hint, onChange, ...props }) => (
  <Field label={label} hint={hint}>{(ids) => <input {...ids} {...props} onChange={(e) => onChange(e.target.value)} />}</Field>
);

export const NumberField = ({ onChange, ...props }) => (
  <TextField type="number" inputMode="numeric" required onChange={(v) => onChange(v === '' ? '' : Number(v))} {...props} />
);

export const PasswordField = ({ label = t('common.yourPassword'), fresh = false, ...props }) => (
  <TextField label={label} type="password" required autoComplete={fresh ? 'new-password' : 'current-password'}
    hint={fresh ? t('common.passwordHint') : undefined} {...props} />
);

export const AreaField = ({ label, hint, onChange, ...props }) => (
  <Field label={label} hint={hint}>{(ids) => <textarea {...ids} {...props} onChange={(e) => onChange(e.target.value)} />}</Field>
);

export const SelectField = ({ label, hint, options, onChange, ...props }) => (
  <Field label={label} hint={hint}>
    {(ids) => (
      <select {...ids} {...props} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    )}
  </Field>
);

export const CheckField = ({ label, detail, value, onChange, look = 'check', ...props }) => (
  <label className="check">
    <input type="checkbox" className={look} role={look === 'switch' ? 'switch' : undefined} checked={value} onChange={(e) => onChange(e.target.checked)} {...props} />
    <span>{label}{detail && <span className="row-detail">{detail}</span>}</span>
  </label>
);
export const SwitchField = (props) => <CheckField look="switch" {...props} />;

// ---- Sheets ----------------------------------------------------------------
// A centered dialog on wide screens, a sheet from the bottom on narrow ones.
// Native <dialog> keeps focus inside and closes on Escape for free.
export function Modal({ open, title, onClose, children }) {
  const ref = useRef(null);
  const openRef = useRef(open);
  const id = useId();
  useEffect(() => {
    openRef.current = open;
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  // Only report closes the person caused (Escape), not ones driven by the open prop.
  const closed = () => { if (openRef.current) onClose(); };
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={id} onClose={closed}>
      <h2 id={id}>{title}</h2>
      {open && children}
    </dialog>
  );
}

// A form that saves something: shows its own problems, blocks double taps, and
// offers Delete when the thing already exists.
export function FormBody({ submit, submitLabel = t('common.save'), look = 'primary', disabled, onCancel, cancelLabel = t('common.cancel'), onDelete, children }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await submit();
    } catch (err) {
      if (alive.current) setError(err.message);
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  return (
    <form onSubmit={send}>
      <Alert>{error}</Alert>
      {children}
      <div className="actions">
        {onDelete && <Button look="plain" className="btn btn-plain btn-delete" onClick={onDelete}>{t('common.delete')}</Button>}
        {onCancel && <Button onClick={onCancel}>{cancelLabel}</Button>}
        <Button type="submit" look={look} disabled={busy || disabled}>{submitLabel}</Button>
      </div>
    </form>
  );
}

export function FormSheet({ open, title, onClose, ...form }) {
  return <Modal open={open} title={title} onClose={onClose}><FormBody onCancel={onClose} {...form} /></Modal>;
}
