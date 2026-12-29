import { API_ORIGIN, secureStore } from '../platform.js';
import { t } from '../words.jsx';

let token = null;
export const session = {
  get: () => token,
  load: async () => { token = await secureStore.get().catch(() => null); return token; },
  set: (next) => { token = next; return secureStore.set(next); },
};

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export async function api(path, { method = 'GET', body, as = 'json' } = {}) {
  const headers = {};
  const sent = token;
  if (sent) headers.Authorization = `Bearer ${sent}`;
  const isForm = body instanceof FormData;
  if (body && !isForm) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(`${API_ORIGIN}/api${path}`, { method, headers, body: isForm ? body : body && JSON.stringify(body) });
  } catch {
    throw new ApiError(0, t('common.noConnection'));
  }
  // A late reply to an old token must not sign out someone who has just signed in.
  if (res.status === 401 && sent && sent === token && !path.startsWith('/auth')) onUnauthorized();
  if (res.ok && as === 'text') return res.text();
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data.details?.map((d) => d.message || `${d.field}: invalid`).join(', ');
    throw new ApiError(res.status, detail ? `${data.error}: ${detail}` : data.error || t('common.requestFailed'), data.details);
  }
  return data;
}
