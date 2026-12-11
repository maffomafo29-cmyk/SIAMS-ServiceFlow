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
  if (!r.ok) {
    return { ok: false, status: r.status, error: data?.error || data?.message || `HTTP ${r.status}` };
  }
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
    const r = await fetch(API + '/api/auth/bootstrap');
    return await safeJson(r) || { ok: false };
  } catch {
    return { ok: false };
  }
}

export async function loginAuth(email: string, password: string) {
  try {
    const r = await fetch(API + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: String(email || '').trim(), password }),
    });
    const data: any = await safeJson(r);
    // API returns a flat shape: { ok:true, token, user, expires_at }
    // (older/alternate shape nests the payload under `data`). Accept both
    // so callers never silently no-op on a 200 OK.
    const token: string = data?.token || data?.data?.token || '';
    const user: any = data?.user || data?.data?.user || null;
    const expiresAt: string = data?.expires_at || data?.data?.expires_at || '';
    const ok = r.ok && !!token;
    return {
      ok,
      status: r.status,
      token,
      user,
      expires_at: expiresAt,
      data: { token, user, expires_at: expiresAt },
      error: data?.error || data?.message || (ok ? undefined : 'Invalid email or password'),
    };
  } catch {
    return {
      ok: false,
      status: 0,
      token: '',
      user: null,
      expires_at: '',
      data: null,
      error: 'Network error — please try again.',
    };
  }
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

// ===== Phase 1: Contract Companies =====
export async function getContractCompanies() {
  const r = await fetch(API + '/contract_companies');
  return await safeJson(r) || { ok: false, data: [] };
}
export async function createContractCompany(body: any) {
  const r = await fetch(API + '/contract_companies', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function updateContractCompany(id: string, body: any) {
  const r = await fetch(API + '/contract_companies/' + id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function deleteContractCompany(id: string) {
  const r = await fetch(API + '/contract_companies/' + id, { method: 'DELETE' });
  return await safeJson(r) || { ok: false };
}

// ===== Phase 1: Contract Branches =====
export async function getContractBranches(companyId?: string) {
  const url = companyId ? API + '/contract_branches?company_id=' + encodeURIComponent(companyId) : API + '/contract_branches';
  const r = await fetch(url);
  return await safeJson(r) || { ok: false, data: [] };
}
export async function createContractBranch(body: any) {
  const r = await fetch(API + '/contract_branches', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function updateContractBranch(id: string, body: any) {
  const r = await fetch(API + '/contract_branches/' + id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function deleteContractBranch(id: string) {
  const r = await fetch(API + '/contract_branches/' + id, { method: 'DELETE' });
  return await safeJson(r) || { ok: false };
}

// ===== Phase 1: Guest Enquiries =====
export async function getGuestEnquiries(status?: string) {
  const url = status ? API + '/guest_enquiries?status=' + encodeURIComponent(status) : API + '/guest_enquiries';
  const r = await fetch(url);
  return await safeJson(r) || { ok: false, data: [] };
}
export async function createGuestEnquiry(body: any) {
  const r = await fetch(API + '/guest_enquiries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function getGuestEnquiry(id: string) {
  const r = await fetch(API + '/guest_enquiries/' + id);
  return await safeJson(r) || { ok: false };
}
export async function updateGuestEnquiry(id: string, body: any) {
  const r = await fetch(API + '/guest_enquiries/' + id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function resolveGuestEnquiry(id: string, technician?: string, resolutionNotes?: string) {
  const r = await fetch(API + '/guest_enquiries/' + id + '/resolve', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ technician, resolution_notes: resolutionNotes }),
  });
  return await safeJson(r) || { ok: false };
}
export async function checkDuplicateGuestEnquiry(branchId: string, request: string) {
  const r = await fetch(API + '/guest_enquiries/duplicate-check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ branch_id: branchId, request }),
  });
  return await safeJson(r) || { ok: false, duplicate: false };
}


// ===== Phase 2: Catalog Items =====
export async function getCatalogItems(activeOnly?: boolean) {
  const url = activeOnly ? API + '/api/catalog_items?active=true' : API + '/api/catalog_items';
  const r = await fetch(url);
  return await safeJson(r) || { ok: false, data: [] };
}
export async function createCatalogItem(body: any) {
  const r = await fetch(API + '/api/catalog_items', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function updateCatalogItem(id: string, body: any) {
  const r = await fetch(API + '/api/catalog_items/' + id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function deleteCatalogItem(id: string) {
  const r = await fetch(API + '/api/catalog_items/' + id, { method: 'DELETE' });
  return await safeJson(r) || { ok: false };
}

// ===== Phase 2: Invoices =====
export async function getInvoices(status?: string) {
  const url = status ? API + '/api/invoices?status=' + encodeURIComponent(status) : API + '/api/invoices';
  const r = await fetch(url);
  return await safeJson(r) || { ok: false, data: [] };
}
export async function createInvoice(body: any) {
  const r = await fetch(API + '/api/invoices', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function updateInvoice(id: string, body: any) {
  const r = await fetch(API + '/api/invoices/' + id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function deleteInvoice(id: string) {
  const r = await fetch(API + '/api/invoices/' + id, { method: 'DELETE' });
  return await safeJson(r) || { ok: false };
}
export async function getInvoiceItems(invoiceId: string) {
  const r = await fetch(API + '/api/invoices/' + invoiceId + '/items');
  return await safeJson(r) || { ok: false, data: [] };
}
export async function createInvoiceItem(body: any) {
  const r = await fetch(API + '/api/invoice_items', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function updateInvoiceItem(id: string, body: any) {
  const r = await fetch(API + '/api/invoice_items/' + id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await safeJson(r) || { ok: false };
}
export async function deleteInvoiceItem(id: string) {
  const r = await fetch(API + '/api/invoice_items/' + id, { method: 'DELETE' });
  return await safeJson(r) || { ok: false };
}

// ===== Phase 2: Daily Briefing Cron =====
export async function getDailyBriefing() {
  const r = await fetch(API + '/cron/daily-briefing');
  return await safeJson(r) || { ok: false };
}
