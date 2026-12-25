// Fetch wrapper with session cookie, CSRF header and active business header.
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.details = details || null;
  }
}

let businessId = null;
let unauthorizedHandler = null;

export function setBusinessId(id) { businessId = id; }
export function getBusinessId() { return businessId; }
export function onUnauthorized(fn) { unauthorizedHandler = fn; }

export async function api(method, path, body, { binary = false } = {}) {
  const headers = { 'x-requested-with': '1flow' };
  if (businessId) headers['x-business-id'] = String(businessId);
  const opts = { method, headers, credentials: 'same-origin' };
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    throw new ApiError(0, 'NETWORK', 'Network error. Check your connection and try again.');
  }
  const ct = res.headers.get('content-type') || '';
  if (binary) {
    if (!res.ok) {
      let data = {};
      try { data = await res.json(); } catch { /* ignore */ }
      throw new ApiError(res.status, data.error || 'ERROR', data.message || 'Request failed', data.details);
    }
    return { text: await res.text(), headers: res.headers };
  }
  let data = null;
  if (ct.includes('json')) {
    try { data = await res.json(); } catch { /* ignore */ }
  }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/login') && !path.startsWith('/api/auth/me')) {
      if (unauthorizedHandler) unauthorizedHandler();
    }
    throw new ApiError(res.status, data?.error || 'ERROR', data?.message || `Request failed (${res.status})`, data?.details);
  }
  return data;
}

export const get = (p) => api('GET', p);
export const post = (p, b = {}) => api('POST', p, b);
export const patch = (p, b = {}) => api('PATCH', p, b);
export const del = (p) => api('DELETE', p);

export async function download(path, fallbackName = 'export.csv') {
  const { text, headers } = await api('GET', path, undefined, { binary: true });
  const cd = headers.get('content-disposition') || '';
  const m = /filename="?([^";]+)"?/i.exec(cd);
  const name = m ? m[1] : fallbackName;
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
