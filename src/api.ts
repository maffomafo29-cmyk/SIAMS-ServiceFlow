export const API = (import.meta as any).env?.VITE_API_URL || '';

async function authHeaders(): Promise<Record<string, string>> {
  const t = localStorage.getItem('sfToken');
  return t ? { Authorization: 'Bearer ' + t } : {};
}

export async function apiGet(path: string) {
  const r = await fetch(API + path, { headers: await authHeaders() });
  if (r.status === 401) {
    localStorage.removeItem('sfToken');
    localStorage.removeItem('sfUser');
    window.location.reload();
  }
  return r.json();
}

export async function apiPost(path: string, body: any) {
  const r = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(body),
  });
  if (r.status === 401) {
    localStorage.removeItem('sfToken');
    localStorage.removeItem('sfUser');
    window.location.reload();
  }
  return r.json();
}

export async function apiPut(path: string, body: any) {
  const r = await fetch(API + path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(body),
  });
  return r.json();
}

export async function apiDel(path: string) {
  const r = await fetch(API + path, { headers: await authHeaders(), method: 'DELETE' });
  return r.json();
}

export async function bootstrapAuth() {
  try {
    const r = await fetch(API + '/auth/bootstrap');
    return await r.json();
  } catch {
    return { ok: false };
  }
}

export async function loginAuth(email: string, password: string) {
  const r = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return r.json();
}

export async function loadAllData() {
  const [e, q, s, c, eq, rc] = await Promise.all([
    apiGet('/data/enquiries'),
    apiGet('/data/quotes'),
    apiGet('/data/services'),
    apiGet('/data/customers'),
    apiGet('/data/equipment'),
    apiGet('/data/review_campaigns'),
  ]);
  return {
    enquiries: e.data || [],
    quotes: q.data || [],
    services: s.data || [],
    customers: c.data || [],
    equipment: eq.data || [],
    reviewCampaigns: rc.data || [],
  };
}
