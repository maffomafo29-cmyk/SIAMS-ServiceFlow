export const API = (import.meta as any).env?.VITE_API_URL || '';

async function authHeaders(): Promise<Record<string, string>> {
  const t = localStorage.getItem('sfToken');
  return t ? { Authorization: 'Bearer ' + t } : {};
}

async function safeJson(r: Response): Promise<any> {
  try {
    return await r.json();
  } catch {
    return null;
  }
}

export async function apiGet(path: string) {
  const r = await fetch(API + path, { headers: await authHeaders() });
  if (r.status === 401) {
    localStorage.removeItem('sfToken');
    localStorage.removeItem('sfUser');
    window.location.reload();
  }
  const data = await safeJson(r);
  return { ok: r.ok, status: r.status, data: data || {} };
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
  const data = await safeJson(r);
  return { ok: r.ok, status: r.status, data: data || {} };
}

export async function apiPut(path: string, body: any) {
  const r = await fetch(API + path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(body),
  });
  const data = await safeJson(r);
  return { ok: r.ok, status: r.status, data: data || {} };
}

export async function apiDel(path: string) {
  const r = await fetch(API + path, { headers: await authHeaders(), method: 'DELETE' });
  const data = await safeJson(r);
  return { ok: r.ok, status: r.status, data: data || {} };
}

export async function bootstrapAuth() {
  try {
    const r = await fetch(API + '/auth/bootstrap');
    return await safeJson(r) || { ok: false };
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
  return await safeJson(r) || { ok: false, error: 'Network error' };
}

export async function loadAllData() {
  const results = await Promise.allSettled([
    apiGet('/data/enquiries'),
    apiGet('/data/quotes'),
    apiGet('/data/services'),
    apiGet('/data/customers'),
    apiGet('/data/equipment'),
    apiGet('/data/review_campaigns'),
  ]);
  const getData = (i: number) => results[i].status === 'fulfilled' ? results[i].value.data || [] : [];
  return {
    enquiries: getData(0),
    quotes: getData(1),
    services: getData(2),
    customers: getData(3),
    equipment: getData(4),
    reviewCampaigns: getData(5),
  };
}
