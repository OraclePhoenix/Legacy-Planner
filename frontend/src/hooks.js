import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api/client.js';

// Last answer per path, so moving between screens shows what was there and
// refreshes it, instead of flashing empty. Memory only, cleared on sign-out.
const cache = new Map();
export const clearCache = () => cache.clear();

// Loads a GET endpoint and exposes reload() for after changes.
export function useApi(path) {
  const [state, setState] = useState({ path, data: cache.get(path) ?? null, error: null });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const data = await api(path);
      if (turn !== latest.current) return;
      cache.set(path, data);
      setState({ path, data, error: null });
    } catch (error) {
      if (turn === latest.current) setState((s) => ({ path, data: s.path === path ? s.data : null, error }));
    }
  }, [path]);

  useEffect(() => {
    reload();
    return () => { latest.current += 1; };
  }, [reload]);

  const fresh = state.path === path;
  return { data: fresh ? state.data : cache.get(path) ?? null, error: fresh ? state.error : null, reload };
}

// One object of field values. bind('name') gives a field its value and onChange.
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const bind = (name) => ({ value: values[name], onChange: (value) => setValues((v) => ({ ...v, [name]: value })) });
  return [values, bind, setValues];
}

export const formatDateTime = (value) =>
  value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';

export const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' }) : '';

// Due dates are calendar days, so compare them with the reader's own today.
export function isOverdue(dueDate, now = new Date()) {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return Boolean(dueDate) && dueDate.slice(0, 10) < today;
}

export const fillName = (body, name) => body.replace(/\{\{\s*name\s*\}\}/gi, () => name);
