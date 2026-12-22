// Single entry point for all API routes — uses only built-in Node.js modules
// to avoid Vercel serverless function bundling issues with npm packages.
// Database access via Neon HTTP API using fetch (built-in).

import crypto from 'crypto';
import { sendNotification } from 'web-push';

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'dev-secret-change-me';
const DATABASE_URL = process.env.DATABASE_URL || '';

// Parse Neon connection string for HTTP API
let neonApiUrl = '';
let neonApiKey = '';
let neonHost = '';
let neonDbName = '';
if (DATABASE_URL) {
  try {
    const u = new URL(DATABASE_URL);
    neonHost = u.hostname;
    neonDbName = decodeURIComponent(u.pathname.replace(/^\//, ''));
    const user = decodeURIComponent(u.username);
    const password = decodeURIComponent(u.password);
    neonApiUrl = `https://${neonHost}/sql`;
    neonApiKey = Buffer.from(`${user}:${password}`).toString('base64');
  } catch {
    const match = DATABASE_URL.match(/postgres(?:ql)?:\/\/([^:]+):([^@]+)@([^:/]+)(?::(\d+))?\/([^?]+)/);
    if (match) {
      const [, user, password, host] = match;
      neonHost = host;
      neonApiUrl = `https://${host}/sql`;
      neonApiKey = Buffer.from(`${user}:${password}`).toString('base64');
    }
  }
}

async function neonSql(sqlText: string, params: any[] = []): Promise<any[]> {
  if (!neonApiUrl || !neonHost) return [];
  const attempts: Array<{ url: string; body: any; headers: any }> = [];
  const nonPooledHost = neonHost.replace(/-pooler(?=\.)/, '');
  const hosts = nonPooledHost !== neonHost ? [neonHost, nonPooledHost] : [neonHost];
  for (const h of hosts) {
    attempts.push({ url: `https://${h}/sql`, body: { query: sqlText, params }, headers: { 'Neon-Connection-String': DATABASE_URL || '' } });
    attempts.push({ url: `https://${h}/sql`, body: { query: sqlText, params }, headers: { 'Authorization': `Basic ${neonApiKey}`, 'Neon-Connection-String': DATABASE_URL || '' } });
    attempts.push({ url: `https://${h}/sql`, body: { sql: sqlText, params }, headers: { 'Neon-Connection-String': DATABASE_URL || '' } });
  }
  attempts.push({ url: `https://${neonHost}/v1/sql/${neonDbName}`, body: { sql: sqlText, params }, headers: { 'Authorization': `Basic ${neonApiKey}` } });
  for (const a of attempts) {
    try {
      const res = await fetch(a.url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...a.headers }, body: JSON.stringify(a.body) });
      if (!res.ok) { console.error('neonSql HTTP', res.status, a.url.replace(/^https:\/\/[^/]+/, ''), Object.keys(a.body)[0]); continue; }
      const data = await res.json();
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.rows)) return data.rows;
      if (data && Array.isArray(data.results)) return data.results;
      return [];
    } catch (err: any) {
      console.error('neonSql fetch error', String(err && err.message || err).slice(0, 120));
      continue;
    }
  }
  return [];
}


// ========== WEB PUSH (web-push library + VAPID) ==========
const VAPID_PUBLIC_KEY = String(process.env.VAPID_PUBLIC_KEY || '').trim();
// web-push expects the raw 32-byte private scalar (base64url). A DER/PKCS8
// encoded key (138 bytes) makes every send throw "Vapid private key should
// be 32 bytes long when decoded" — normalize both formats to raw scalar.
function normalizeVapidPrivateKey(raw: string): string {
  const v = String(raw || '').trim();
  if (!v) return '';
  try {
    const decoded = Buffer.from(v.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (decoded.length === 32) return v; // already raw scalar
    const key = crypto.createPrivateKey({ key: decoded, format: 'der', type: 'pkcs8' });
    const jwk: any = key.export({ format: 'jwk' });
    if (jwk && jwk.d) return String(jwk.d).trim();
  } catch { /* fall through */ }
  try {
    const key = crypto.createPrivateKey(v);
    const jwk: any = key.export({ format: 'jwk' });
    if (jwk && jwk.d) return String(jwk.d).trim();
  } catch { /* fall through */ }
  return v;
}
const VAPID_PRIVATE_KEY = normalizeVapidPrivateKey(process.env.VAPID_PRIVATE_KEY || '');
const VAPID_SUBJECT = String(process.env.VAPID_SUBJECT || 'mailto:siamsrb@outlook.com').trim();

const vapidDetails = {
  subject: VAPID_SUBJECT,
  publicKey: VAPID_PUBLIC_KEY,
  privateKey: VAPID_PRIVATE_KEY,
};

async function requireAuthUser(req: any) {
  const token = String((req.headers && req.headers.authorization) || '').replace('Bearer ', '');
  if (!token) return null;
  const rows: any = await neonSql(
    `SELECT u.id, u.email, u.role, u.full_name, u.permissions, u.active FROM sf_sessions s JOIN sf_users u ON u.id = s.user_id WHERE s.token = $1 AND s.expires_at > NOW()`,
    [token]
  );
  if (!rows || !rows[0]) return null;
  if (rows[0].active === false) return null;
  return rows[0];
}

async function sendPushToSubscription(sub: any, payload: any): Promise<string> {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return 'unconfigured';
  try {
    const subscription = {
      endpoint: sub.endpoint,
      keys: { p256dh: sub.p256dh, auth: sub.auth },
    };
    await sendNotification(subscription, JSON.stringify({
      title: payload.title || 'SIAMS RB Notification',
      body: payload.body || '',
      icon: payload.icon || '/notification-icon-192.png',
      badge: payload.badge || '/badge-96.png',
      tag: payload.tag || 'siams-notification',
      url: payload.url || '/staff',
      renotify: true,
      timestamp: Date.now(),
    }), { vapidDetails, TTL: 86400, urgency: 'high' });
    return 'sent';
  } catch (err: any) {
    const code = err && err.statusCode;
    if ([400, 403, 404, 410].includes(code)) {
      await neonSql(`DELETE FROM sf_push_subscriptions WHERE endpoint = $1`, [sub.endpoint]);
      return 'gone:' + code + ':' + String((err && err.message) || err).slice(0, 120);
    }
    const detail = String((err && err.message) || err).slice(0, 160);
    if (!code) console.error('push send error', detail);
    if (code && ![400, 403, 404, 410].includes(code)) console.error('push send non-cleanup error', code, detail);
    return 'failed:' + (code || 'ERR') + ':' + detail;
  }
}

async function sendPushToAll(title: string, bodyText: string, urlPath: string = '/staff') {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return { sent: 0, failed: 0, total: 0, errors: [] };
  try {
    await neonSql(`CREATE TABLE IF NOT EXISTS sf_push_subscriptions (id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, user_id TEXT, endpoint TEXT UNIQUE NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, user_agent TEXT, active BOOLEAN DEFAULT TRUE, created_at TIMESTAMPTZ DEFAULT NOW(), last_seen_at TIMESTAMPTZ DEFAULT NOW())`);
    const subs: any = await neonSql(`SELECT * FROM sf_push_subscriptions WHERE active IS DISTINCT FROM FALSE`);
    let sent = 0, failed = 0;
    const errors: string[] = [];
    for (const sub of subs || []) {
      try {
        const r = await sendPushToSubscription(sub, { title, body: bodyText, icon: '/notification-icon-192.png', badge: '/badge-96.png', url: urlPath, tag: 'siams-' + Date.now() });
        if (r === 'sent') sent++;
        else { failed++; let host = ''; try { host = new URL(String(sub.endpoint)).host; } catch { host = 'unknown-host'; } errors.push(`[${host}] ${r}`); }
      } catch (err: any) {
        failed++; errors.push(`exception for ${sub.endpoint}: ${err.message}`);
      }
    }
    return { sent, failed, total: (subs || []).length, errors };
  } catch (err: any) {
    console.error('sendPushToAll error', String((err && err.message) || err).slice(0, 160));
    return { sent: 0, failed: 0, total: 0, errors: ['internal error'] };
  }
}

async function sendPushToAllStaff(title: string, bodyText: string, urlPath: string = '/staff') {
  return sendPushToAll(title, bodyText, urlPath);
}

async function pushSlaWarnings() {
  try {
    const rows: any = await neonSql(`SELECT wo_number, customer_name, request FROM sf_guest_enquiries WHERE guest_type <> 'contract' AND status IN ('New','Assigned') AND created_at < NOW() - INTERVAL '5 minutes' AND created_at > NOW() - INTERVAL '24 hours' ORDER BY created_at ASC LIMIT 5`);
    if (rows && rows.length > 0) {
      const first = rows[0];
      await sendPushToAllStaff('SLA warning — SIAMS RB', rows.length + ' enquir' + (rows.length === 1 ? 'y' : 'ies') + ' past the 5-minute SLA window. First: ' + (first.wo_number || '') + ' — ' + String(first.customer_name || first.request || '').slice(0, 90), '/staff');
      return rows.length;
    }
  } catch { }
  return 0;
}

async function runMigrations() {
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_push_subscriptions (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      user_id TEXT,
      endpoint TEXT UNIQUE NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_users (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'operations',
      full_name TEXT,
      permissions JSONB DEFAULT '{}'::jsonb,
      active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`ALTER TABLE sf_users ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '{}'::jsonb`);
  await neonSql(`ALTER TABLE sf_users ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT TRUE`);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_sessions (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      user_id TEXT NOT NULL,
      token TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_enquiries (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      external_id TEXT UNIQUE,
      source TEXT NOT NULL,
      customer TEXT NOT NULL,
      contact TEXT NOT NULL,
      site TEXT NOT NULL,
      request TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'New',
      response_mode TEXT,
      response_by TIMESTAMPTZ,
      auto_response_due BOOLEAN DEFAULT FALSE,
      received_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      metadata JSONB DEFAULT '{}'
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_enquiry_messages (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      enquiry_id TEXT NOT NULL,
      sender_type TEXT NOT NULL,
      sender_name TEXT,
      message TEXT NOT NULL,
      is_ai BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_outbound_mail (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      enquiry_id TEXT,
      kind TEXT NOT NULL DEFAULT 'human',
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      error TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      sent_at TIMESTAMPTZ
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_quotes (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      customer TEXT NOT NULL,
      job TEXT NOT NULL,
      value NUMERIC NOT NULL DEFAULT 0,
      sent TEXT NOT NULL,
      next TEXT NOT NULL,
      sent_at TIMESTAMPTZ,
      follow_up_at TIMESTAMPTZ,
      last_follow_up_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'Awaiting response',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_services (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      customer TEXT NOT NULL,
      equipment TEXT NOT NULL,
      site TEXT NOT NULL,
      due TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Due soon',
      technician TEXT,
      job_type TEXT,
      previous_service_id TEXT,
      equipment_id TEXT,
      completed_at TIMESTAMPTZ,
      reminder_at TIMESTAMPTZ,
      customer_contacted_at TIMESTAMPTZ,
      work_performed TEXT,
      service_notes TEXT,
      next_maintenance_required BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_customers (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      name TEXT NOT NULL,
      phone TEXT,
      site TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      email TEXT,
      contact_person TEXT,
      avatar TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_equipment (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      customer TEXT NOT NULL,
      name TEXT NOT NULL,
      site TEXT,
      next TEXT,
      installed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_review_campaigns (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      name TEXT NOT NULL,
      description TEXT,
      google_business_profile_id TEXT,
      review_link TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      total_sent INTEGER DEFAULT 0,
      total_reviewed INTEGER DEFAULT 0,
      conversion_rate NUMERIC DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  // ===== Phase 1: Contract companies & branches =====
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_contract_companies (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      name TEXT NOT NULL,
      site TEXT,
      address TEXT,
      logo TEXT,
      active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_contract_branches (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      company_id TEXT NOT NULL,
      name TEXT NOT NULL,
      address TEXT,
      contact_person TEXT,
      phone TEXT,
      email TEXT,
      active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  // ===== Phase 1: Guest enquiries (front-door work orders) =====
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_guest_enquiries (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      wo_number TEXT UNIQUE NOT NULL,
      customer_name TEXT NOT NULL,
      contact TEXT NOT NULL,
      site TEXT NOT NULL,
      request TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'Front Door',
      status TEXT NOT NULL DEFAULT 'New',
      guest_type TEXT NOT NULL DEFAULT 'guest',
      account_email TEXT,
      company_id TEXT,
      branch_id TEXT,
      received_at TIMESTAMPTZ DEFAULT NOW(),
      response_by TIMESTAMPTZ,
      technician TEXT,
      resolution_notes TEXT,
      resolved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`ALTER TABLE sf_guest_enquiries ADD COLUMN IF NOT EXISTS account_email TEXT`);
  await neonSql(`UPDATE sf_guest_enquiries SET guest_type = 'registered' WHERE guest_type = 'guest' AND account_email IS NOT NULL AND lower(account_email) IN (SELECT lower(email) FROM sf_users)`);
  // ===== Phase 2: Catalog items (services & products) =====
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_catalog_items (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      category TEXT NOT NULL CHECK (category IN ('Service','Product')),
      name TEXT NOT NULL,
      code TEXT,
      unit TEXT NOT NULL DEFAULT 'each',
      unit_price NUMERIC NOT NULL DEFAULT 0,
      active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_invoices (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      invoice_number TEXT NOT NULL,
      guest_enquiry_id TEXT,
      customer_name TEXT NOT NULL,
      customer_contact TEXT,
      site TEXT,
      wo_number TEXT,
      status TEXT NOT NULL DEFAULT 'Draft',
      subtotal NUMERIC NOT NULL DEFAULT 0,
      vat NUMERIC NOT NULL DEFAULT 0,
      total NUMERIC NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'ZMW',
      notes TEXT,
      sent_at TIMESTAMPTZ,
      paid_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_invoice_items (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      invoice_id TEXT NOT NULL,
      catalog_item_id TEXT,
      description TEXT NOT NULL,
      category TEXT,
      unit TEXT NOT NULL DEFAULT 'each',
      quantity NUMERIC NOT NULL DEFAULT 1,
      unit_price NUMERIC NOT NULL DEFAULT 0,
      line_total NUMERIC NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  // Pre-seed catalog with realistic Zambian HVAC & Refrigeration items
  const catalogSeed = [
    { category: 'Service', name: 'Refrigerant Gas R404A Recharge', code: 'SVC-R404A', unit: 'kg', unit_price: 850 },
    { category: 'Service', name: 'Cold Room Compressor Replacement', code: 'SVC-COMP', unit: 'each', unit_price: 4500 },
    { category: 'Service', name: 'Commercial Freezer Thermostat Calibration', code: 'SVC-TSTAT', unit: 'each', unit_price: 350 },
    { category: 'Service', name: 'Split Aircon Quarterly Preventive Service', code: 'SVC-PM-Q', unit: 'each', unit_price: 650 },
    { category: 'Service', name: 'Condenser Fan Motor Replacement', code: 'SVC-FAN', unit: 'each', unit_price: 750 },
    { category: 'Product', name: 'Copper Piping & Insulation (per meter)', code: 'PROD-CUPIPE', unit: 'meter', unit_price: 120 },
    { category: 'Product', name: 'R404A Refrigerant Cylinder (10kg)', code: 'PROD-R404A', unit: 'cylinder', unit_price: 3200 },
    { category: 'Product', name: 'Compressor Start Capacitor', code: 'PROD-CAP', unit: 'each', unit_price: 180 },
    { category: 'Service', name: 'Cold Room Door Gasket Replacement', code: 'SVC-GASKET', unit: 'each', unit_price: 450 },
    { category: 'Service', name: 'Refrigeration Leak Test & Repair', code: 'SVC-LEAK', unit: 'each', unit_price: 950 },
  ];
  for (const item of catalogSeed) {
    const exists = await neonSql(`SELECT 1 FROM sf_catalog_items WHERE code = $1`, [item.code]);
    if (!exists || exists.length === 0) {
      await neonSql(
        `INSERT INTO sf_catalog_items (category, name, code, unit, unit_price, active) VALUES ($1,$2,$3,$4,$5,TRUE)`,
        [item.category, item.name, item.code, item.unit, item.unit_price]
      );
    }
  }

  // Contract-client enrichment columns (idempotent)
  for (const ddl of [
    `ALTER TABLE sf_contract_companies ADD COLUMN IF NOT EXISTS contact_person TEXT`,
    `ALTER TABLE sf_contract_companies ADD COLUMN IF NOT EXISTS phone TEXT`,
    `ALTER TABLE sf_contract_companies ADD COLUMN IF NOT EXISTS email TEXT`,
    `ALTER TABLE sf_contract_companies ADD COLUMN IF NOT EXISTS tpin TEXT`,
    `ALTER TABLE sf_contract_companies ADD COLUMN IF NOT EXISTS sla_details TEXT`,
    `ALTER TABLE sf_contract_companies ADD COLUMN IF NOT EXISTS client_code TEXT`,
    `ALTER TABLE sf_catalog_items ADD COLUMN IF NOT EXISTS subcategory TEXT`,
  ]) { try { await neonSql(ddl); } catch (e) { console.error('client/catalog col alter', e); } }

  // Seed HVAC & Refrigeration subcategories for existing catalog rows (idempotent)
  const subcatSeed: Array<[string, string]> = [
    ['SVC-R404A', 'Spare Parts & Refrigerants'],
    ['SVC-COMP', 'Cold Rooms & Chillers'],
    ['SVC-TSTAT', 'Electrical & Controls'],
    ['SVC-PM-Q', 'Air Conditioning'],
    ['SVC-FAN', 'Cold Rooms & Chillers'],
    ['PROD-CUPIPE', 'Construction & Ducting'],
    ['PROD-R404A', 'Spare Parts & Refrigerants'],
    ['PROD-CAP', 'Spare Parts & Refrigerants'],
    ['SVC-GASKET', 'Commercial Refrigeration'],
    ['SVC-LEAK', 'Commercial Refrigeration'],
  ];
  for (const [code, sub] of subcatSeed) {
    try { await neonSql(`UPDATE sf_catalog_items SET subcategory = $1 WHERE code = $2 AND (subcategory IS NULL OR subcategory = '')`, [sub, code]); } catch (e) { console.error('subcat seed', e); }
  }

  // Live quotation workflow columns (idempotent)
  for (const ddl of [
    `ALTER TABLE sf_quotes ADD COLUMN IF NOT EXISTS quote_number TEXT`,
    `ALTER TABLE sf_quotes ADD COLUMN IF NOT EXISTS contact TEXT`,
    `ALTER TABLE sf_quotes ADD COLUMN IF NOT EXISTS site TEXT`,
    `ALTER TABLE sf_quotes ADD COLUMN IF NOT EXISTS wo_number TEXT`,
    `ALTER TABLE sf_quotes ADD COLUMN IF NOT EXISTS subtotal NUMERIC NOT NULL DEFAULT 0`,
    `ALTER TABLE sf_quotes ADD COLUMN IF NOT EXISTS vat NUMERIC NOT NULL DEFAULT 0`,
    `ALTER TABLE sf_quotes ADD COLUMN IF NOT EXISTS total NUMERIC NOT NULL DEFAULT 0`,
    `ALTER TABLE sf_quotes ADD COLUMN IF NOT EXISTS notes TEXT`,
    `ALTER TABLE sf_quotes ADD COLUMN IF NOT EXISTS items JSONB`,
    `ALTER TABLE sf_quotes ADD COLUMN IF NOT EXISTS enquiry_id TEXT`,
  ]) { try { await neonSql(ddl); } catch (e) { console.error('quote col alter', e); } }

  await seedContractClients();
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64);
  return `${salt}:${hash.toString('hex')}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const verifyHash = crypto.scryptSync(password, salt, 64);
  return verifyHash.toString('hex') === hash;
}

// Auto-seed staff accounts so login works even if /api/auth/bootstrap was never called.
// Uses the exact same hashPassword (scrypt salt:hash) format that verifyPassword expects.
async function ensureSeedUsers(): Promise<void> {
  const seeds = [
    { email: 'admin@siams.co.zm', password: 'ServiceFlow2026!', role: 'admin', full_name: 'SIAMS RB Administrator' },
    { email: 'marketing@siams.co.zm', password: 'Marketing2026!', role: 'marketing', full_name: 'Marketing Executive' },
  ];
  for (const seed of seeds) {
    const rows: any[] = await neonSql(`SELECT id, password_hash, role FROM sf_users WHERE lower(email) = $1 LIMIT 1`, [seed.email]);
    const existing = Array.isArray(rows) && rows.length > 0 ? rows[0] : undefined;
    if (!existing) {
      await neonSql(
        `INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1, $2, $3, $4)`,
        [seed.email, hashPassword(seed.password), seed.role, seed.full_name]
      );
    } else if (!existing.password_hash || !verifyPassword(seed.password, existing.password_hash)) {
      // Repair a corrupted/legacy hash so the documented credentials always work
      await neonSql(`UPDATE sf_users SET password_hash = $1 WHERE id = $2`, [hashPassword(seed.password), existing.id]);
    }
  }
}

function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

async function generateWONumber(): Promise<string> {
  const now = new Date();
  const yyyy = now.getFullYear();
  // Retry up to 8 times to guarantee uniqueness against the UNIQUE constraint
  for (let attempt = 0; attempt < 8; attempt++) {
    const xxxx = Math.floor(Math.random() * 9000) + 1000;
    const candidate = `WO-${yyyy}-${xxxx}`;
    const existing: any = await neonSql(`SELECT 1 FROM sf_guest_enquiries WHERE wo_number = $1`, [candidate]);
    if (existing.length === 0) return candidate;
  }
  // Fallback: timestamp-based suffix guarantees uniqueness
  return `WO-${yyyy}-${Date.now().toString().slice(-6)}`;
}

async function seedContractClients() {
  // Pre-seed contracted client companies & branches (idempotent)
  const shoprite: any = await neonSql(`SELECT id FROM sf_contract_companies WHERE name = 'Zambia Retail Cold-Chain (Sample)' LIMIT 1`);
  let shopriteId = shoprite.length > 0 ? shoprite[0].id : null;
  if (!shopriteId) {
    const seedRows: any[] = await neonSql(`INSERT INTO sf_contract_companies (name, site, address) VALUES ('Zambia Retail Cold-Chain (Sample)', 'Lusaka', 'Manda Hill, Lusaka') RETURNING id`);
    const seedRow = Array.isArray(seedRows) && seedRows.length > 0 ? seedRows[0] : undefined;
    shopriteId = seedRow ? seedRow.id : null;
  }
  const absa: any = await neonSql(`SELECT id FROM sf_contract_companies WHERE name = 'Lusaka Commercial Complex (Sample)' LIMIT 1`);
  let absaId = absa.length > 0 ? absa[0].id : null;
  if (!absaId) {
    const seedRows2: any[] = await neonSql(`INSERT INTO sf_contract_companies (name, site, address) VALUES ('Lusaka Commercial Complex (Sample)', 'Lusaka', 'Cairo Road, Lusaka') RETURNING id`);
    const seedRow2 = Array.isArray(seedRows2) && seedRows2.length > 0 ? seedRows2[0] : undefined;
    absaId = seedRow2 ? seedRow2.id : null;
  }
  const branchSeeds = [
    { company_id: shopriteId, name: 'Manda Hill', address: 'Manda Hill Shopping Mall, Great East Road, Lusaka' },
    { company_id: shopriteId, name: 'Cairo Road', address: 'Cairo Road, Lusaka' },
    { company_id: absaId, name: 'Lusaka', address: 'Head Office, Cairo Road, Lusaka' },
  ];
  for (const b of branchSeeds) {
    await neonSql(`INSERT INTO sf_contract_branches (company_id, name, address) SELECT $1, $2, $3 WHERE NOT EXISTS (SELECT 1 FROM sf_contract_branches WHERE company_id = $1 AND name = $2)`, [b.company_id, b.name, b.address]);
  }
}


const COLUMN_WHITELISTS: Record<string, string[]> = {
  sf_contract_companies: ['name', 'site', 'address', 'logo', 'active', 'contact_person', 'phone', 'email', 'tpin', 'sla_details', 'client_code'],
  sf_contract_branches: ['company_id', 'name', 'address', 'contact_person', 'phone', 'email', 'active'],
  sf_guest_enquiries: ['customer_name', 'contact', 'site', 'request', 'source', 'status', 'guest_type', 'account_email', 'company_id', 'branch_id', 'technician', 'resolution_notes', 'response_by'],
  sf_invoices: ['invoice_number', 'guest_enquiry_id', 'customer_name', 'customer_contact', 'site', 'wo_number', 'status', 'subtotal', 'vat', 'total', 'currency', 'notes'],
  sf_invoice_items: ['invoice_id', 'catalog_item_id', 'description', 'category', 'unit', 'quantity', 'unit_price', 'line_total'],
  sf_catalog_items: ['category', 'name', 'code', 'unit', 'unit_price', 'active', 'subcategory'],
  sf_quotes: ['customer', 'job', 'value', 'sent', 'next', 'status', 'quote_number', 'contact', 'site', 'wo_number', 'subtotal', 'vat', 'total', 'notes'],
};

function safeSetClause(entity: string, body: any): { setClause: string; values: any[] } | null {
  const allowed = COLUMN_WHITELISTS[entity] || [];
  const keys = Object.keys(body).filter((k) => allowed.includes(k) && body[k] !== undefined);
  if (keys.length === 0) return null;
  const setClause = keys.map((k, i) => `${k} = $${i + 1}`).join(', ');
  const values = keys.map((k) => body[k]);
  return { setClause, values };
}

function checkSecret(req: any): boolean {
  const header = req.headers['x-webhook-secret'] || '';
  const query = new URL(req.url || '', `http://localhost`).searchParams.get('secret') || '';
  return header === WEBHOOK_SECRET || query === WEBHOOK_SECRET;
}

function calcTotals(items: any[]) {
  const subtotal = items.reduce((sum: number, it: any) => sum + Number(it.quantity || 1) * Number(it.unit_price || 0), 0);
  const vat = Math.round(subtotal * 0.16 * 100) / 100;
  return { subtotal: Math.round(subtotal * 100) / 100, vat, total: Math.round((subtotal + vat) * 100) / 100 };
}
async function nextDocNumber(prefix: string, table: string): Promise<string> {
  const yyyy = new Date().getFullYear();
  for (let a = 0; a < 10; a++) {
    const cand = `${prefix}-${yyyy}-${Math.floor(1000 + Math.random() * 9000)}`;
    const ex: any = await neonSql(`SELECT 1 FROM ${table} WHERE ${prefix === 'INV' ? 'invoice_number' : 'quote_number'} = $1`, [cand]);
    if (!ex || ex.length === 0) return cand;
  }
  return `${prefix}-${yyyy}-${Date.now().toString().slice(-6)}`;
}
async function matchCatalogForText(text: string) {
  const t = (text || '').toLowerCase();
  const rules: Array<[RegExp, string]> = [
    [/compressor/, 'SVC-COMP'], [/thermostat|freezer/, 'SVC-TSTAT'], [/fan motor|condenser fan/, 'SVC-FAN'],
    [/gasket|door seal/, 'SVC-GASKET'], [/leak/, 'SVC-LEAK'], [/refrigerant|gas recharge|r404/, 'SVC-R404A'],
    [/copper|piping|pipe/, 'PROD-CUPIPE'], [/capacitor/, 'PROD-CAP'], [/aircon|air-condition|split.*ac|ac broken|a\/c/, 'SVC-PM-Q'], [/cold room/, 'SVC-LEAK'],
  ];
  const codes: string[] = [];
  for (const [re, code] of rules) if (re.test(t) && !codes.includes(code)) codes.push(code);
  const picked = codes.length ? codes : ['SVC-LEAK'];
  const rows: any = await neonSql(`SELECT * FROM sf_catalog_items WHERE code = ANY($1)`, [picked]);
  const byCode: any = {}; (rows || []).forEach((r: any) => { byCode[r.code] = r; });
  const out = picked.map((c) => byCode[c]).filter(Boolean);
  if (out.length) return out;
  const anySvc: any = await neonSql(`SELECT * FROM sf_catalog_items ORDER BY unit_price ASC LIMIT 1`);
  return anySvc || [];
}


function isEmailLike(v: any): boolean {
  return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

async function insertExternalEnquiry(externalId: string | null, source: string, customer: string, contact: string, site: string, request: string, metadata: any) {
  if (externalId) {
    const existing: any = await neonSql(`SELECT id FROM sf_enquiries WHERE external_id = $1 LIMIT 1`, [externalId]);
    if (existing.length > 0) return { enquiry: existing[0], duplicate: true };
  }
  const responseBy = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  const rows: any[] = await neonSql(
    `INSERT INTO sf_enquiries (external_id, source, customer, contact, site, request, status, response_mode, response_by, metadata) VALUES ($1,$2,$3,$4,$5,$6,'New',NULL,$7,$8) RETURNING *`,
    [externalId || null, source, customer, contact, site || '—', request, responseBy, JSON.stringify(metadata || {})]
  );
  const enquiry = Array.isArray(rows) && rows.length > 0 ? rows[0] : undefined;
  if (enquiry && enquiry.id) {
    await neonSql(
      `INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'customer',$2,$3,FALSE)`,
      [enquiry.id, customer || 'Unknown', request]
    );
    try { await sendPushToAllStaff('New SIAMS RB enquiry', (customer || source || 'Prospect') + ' — ' + String(request || '').slice(0, 120), '/staff'); } catch {}
  }
  return { enquiry, duplicate: false };
}

async function queueOutboundMail(enquiry: any, kind: string, subject: string, body: string) {
  if (!enquiry || !isEmailLike(enquiry.contact)) return null;
  const rows: any[] = await neonSql(
    `INSERT INTO sf_outbound_mail (enquiry_id, kind, recipient, subject, body, status) VALUES ($1,$2,$3,$4,$5,'pending') RETURNING *`,
    [enquiry.id || null, kind, String(enquiry.contact).trim(), subject, body]
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

function parseMetaMessages(body: any): Array<{ externalId: string | null; source: string; customer: string; contact: string; request: string; metadata: any }> {
  const out: any[] = [];
  const entries = Array.isArray(body && body.entry) ? body.entry : [];
  for (const entry of entries) {
    // Facebook Page Messenger
    const messaging = Array.isArray(entry && entry.messaging) ? entry.messaging : [];
    for (const m of messaging) {
      const msg = (m && m.message) || {};
      const text = typeof msg.text === 'string' && msg.text.trim()
        ? msg.text.trim()
        : (Array.isArray(msg.attachments) && msg.attachments.length ? '[Facebook attachment received]' : '');
      if (!text) continue;
      const senderId = String((m.sender && m.sender.id) || 'facebook-user');
      out.push({
        externalId: msg.mid ? String(msg.mid) : null,
        source: 'Facebook',
        customer: senderId,
        contact: senderId,
        request: text,
        metadata: { platform: 'facebook', sender_id: senderId, recipient_id: (m.recipient && m.recipient.id) || null, timestamp: m.timestamp || null },
      });
    }
    // WhatsApp Business Cloud API
    const changes = Array.isArray(entry && entry.changes) ? entry.changes : [];
    for (const ch of changes) {
      const value = (ch && ch.value) || {};
      const contacts = Array.isArray(value.contacts) ? value.contacts : [];
      const nameByWaId: Record<string, string> = {};
      for (const c of contacts) {
        const waId = String((c && c.wa_id) || '');
        const nm = c && c.profile && c.profile.name;
        if (waId && nm) nameByWaId[waId] = String(nm);
      }
      const messages = Array.isArray(value.messages) ? value.messages : [];
      for (const m of messages) {
        const text = m && m.text && typeof m.text.body === 'string' ? m.text.body.trim() : '';
        const request = text || (m && m.type ? `[WhatsApp ${m.type} message received]` : '');
        if (!request) continue;
        const from = String(m.from || 'whatsapp-user');
        out.push({
          externalId: m.id ? String(m.id) : null,
          source: 'WhatsApp',
          customer: nameByWaId[from] || from,
          contact: from,
          request,
          metadata: { platform: 'whatsapp', wa_id: from, type: m.type || null, timestamp: m.timestamp || null },
        });
      }
    }
  }
  return out;
}

export default async function handler(req: any, res: any) {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  const url = new URL(req.url || '', `http://localhost`);
  const path = url.pathname;

  try {
    await runMigrations();
  } catch (err: any) {
    console.error('Migration error:', err);
    res.status(500).json({ error: err.message || 'Migration failed' });
    return;
  }

  try {
    // ========== AUTH ROUTES ==========
    if (path.startsWith('/api/auth')) {
      const subPath = path.replace('/api/auth', '');

      if (req.method === 'POST' && subPath === '/bootstrap') {
        const rows: any = await neonSql(`SELECT id FROM sf_users LIMIT 1`);
        if (rows.length > 0) {
          res.status(400).json({ error: 'Users already exist' });
          return;
        }
        const adminEmail = 'admin@siams.co.zm';
        const adminPassword = 'ServiceFlow2026!';
        const adminFullName = 'SIAMS RB Administrator';
        const passwordHash = hashPassword(adminPassword);
        const userRows: any[] = await neonSql(
          `INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1, $2, $3, $4) RETURNING id, email, role, full_name`,
          [adminEmail, passwordHash, 'administrator', adminFullName]
        );
        const user = Array.isArray(userRows) && userRows.length > 0 ? userRows[0] : { id: null, email: adminEmail, role: 'administrator', full_name: adminFullName };
        const marketingPassword = hashPassword('Marketing2026!');
        const marketingRows: any[] = await neonSql(
          `INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1, $2, $3, $4) RETURNING id, email, role, full_name`,
          ['marketing@siams.co.zm', marketingPassword, 'operations', 'Marketing Executive']
        );
        const marketing = Array.isArray(marketingRows) && marketingRows.length > 0 ? marketingRows[0] : { id: null, email: 'marketing@siams.co.zm', role: 'operations', full_name: 'Marketing Executive' };
        res.status(201).json({
          ok: true,
          message: 'Bootstrap complete',
          users: [
            { id: user.id, email: user.email, role: user.role, full_name: user.full_name, password: adminPassword },
            { id: marketing.id, email: marketing.email, role: marketing.role, full_name: marketing.full_name, password: 'Marketing2026!' },
          ],
        });
        return;
      }

      if (req.method === 'POST' && subPath === '/login') {
        const body = req.body || {};
        const { password } = body;
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : body.email;
        if (!email || !password) {
          res.status(400).json({ error: 'Email and password required' });
          return;
        }
        await ensureSeedUsers();
        const userResult: any = await neonSql(`SELECT * FROM sf_users WHERE lower(email) = $1`, [email]);
        const user = userResult[0];
        if (!user) {
          res.status(401).json({ error: 'Invalid credentials' });
          return;
        }
        if (!verifyPassword(password, user.password_hash)) {
          res.status(401).json({ error: 'Invalid credentials' });
          return;
        }
        if (user.active === false) {
          res.status(403).json({ error: 'This staff account has been deactivated. Contact the administrator.' });
          return;
        }
        const token = generateToken();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        await neonSql(
          `INSERT INTO sf_sessions (user_id, token, expires_at) VALUES ($1, $2, $3)`,
          [user.id, token, expiresAt]
        );
        res.status(200).json({
          ok: true, token,
          user: { id: user.id, email: user.email, role: user.role, full_name: user.full_name, permissions: user.permissions || {}, active: user.active !== false },
          expires_at: expiresAt,
        });
        return;
      }

            if (req.method === 'POST' && subPath === '/signup') {
        const body = req.body || {};
        const { email, password, full_name } = body;
        if (!email || !password) {
          res.status(400).json({ error: 'Email and password required' });
          return;
        }
        const existingRows: any[] = await neonSql(`SELECT id FROM sf_users WHERE email = $1`, [email]);
        const existing = Array.isArray(existingRows) && existingRows.length > 0 ? existingRows[0] : undefined;
        if (existing) {
          res.status(409).json({ error: 'Account already exists for this email' });
          return;
        }
        const passwordHash = hashPassword(password);
        const userRows: any[] = await neonSql(
          `INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1, $2, 'client', $3) RETURNING id, email, role, full_name`,
          [email, passwordHash, full_name || null]
        );
        const user = Array.isArray(userRows) && userRows.length > 0 ? userRows[0] : { id: null, email, role: 'client', full_name: full_name || null };
        res.status(201).json({
          ok: true,
          user: { id: user.id, email: user.email, role: user.role, full_name: user.full_name, permissions: user.permissions || {}, active: user.active !== false },
          message: 'Account created successfully'
        });
        return;
      }

if (req.method === 'POST' && subPath === '/logout') {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.replace('Bearer ', '');
        if (token) {
          await neonSql(`DELETE FROM sf_sessions WHERE token = $1`, [token]);
        }
        res.status(200).json({ ok: true });
        return;
      }

      if (req.method === 'GET' && subPath === '/me') {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.replace('Bearer ', '');
        if (!token) {
          res.status(401).json({ error: 'No token' });
          return;
        }
        const [session]: any = await neonSql(
          `SELECT s.*, u.email, u.role, u.full_name, u.id as user_id FROM sf_sessions s JOIN sf_users u ON u.id = s.user_id WHERE s.token = $1 AND s.expires_at > NOW()`,
          [token]
        );
        if (!session) {
          res.status(401).json({ error: 'Invalid or expired session' });
          return;
        }
        res.status(200).json({
          ok: true,
          user: { id: session.user_id, email: session.email, role: session.role, full_name: session.full_name },
        });
        return;
      }

      res.status(404).json({ error: 'Not found' });
      return;
    }


    // ========== STAFF USERS (admin-only staff accounts & permissions) ==========
    if (path.startsWith('/api/staff-users')) {
      const authUser: any = await requireAuthUser(req);
      if (!authUser) { res.status(401).json({ error: 'Authentication required' }); return; }
      if (authUser.role !== 'admin') { res.status(403).json({ error: 'Admin access required' }); return; }
      const idMatch = path.match(/^\/api\/staff-users\/([A-Za-z0-9-]+)\/?$/);
      const PERM_KEYS = ['manage_quotes_invoices', 'resolve_work_orders', 'edit_catalog', 'delete_records'];
      const cleanPerms = (raw: any, role: string) => {
        const base: any = { manage_quotes_invoices: false, resolve_work_orders: false, edit_catalog: false, delete_records: false };
        if (role === 'admin') PERM_KEYS.forEach(k => { base[k] = true; });
        if (raw && typeof raw === 'object') PERM_KEYS.forEach(k => { if (typeof raw[k] === 'boolean') base[k] = raw[k]; });
        return base;
      };
      const ROLES = ['admin', 'engineer', 'sales', 'accounts', 'operations', 'marketing'];
      try {
        if (req.method === 'GET' && !idMatch) {
          const rows: any = await neonSql(`SELECT id, email, role, full_name, permissions, active, created_at FROM sf_users WHERE role <> 'client' ORDER BY full_name ASC NULLS LAST, email ASC`);
          res.status(200).json({ ok: true, data: rows || [] }); return;
        }
        if (req.method === 'POST' && !idMatch) {
          const body = req.body || {};
          const email = String(body.email || '').trim().toLowerCase();
          const role = String(body.role || 'operations').trim().toLowerCase();
          if (!email || !body.password || !body.full_name) { res.status(400).json({ error: 'Name, email and password are required' }); return; }
          if (!ROLES.includes(role)) { res.status(400).json({ error: 'Invalid role' }); return; }
          const existing: any = await neonSql(`SELECT id FROM sf_users WHERE lower(email) = $1`, [email]);
          if (existing && existing[0]) { res.status(409).json({ error: 'A user with this email already exists' }); return; }
          const perms = cleanPerms(body.permissions, role);
          const [row]: any = await neonSql(`INSERT INTO sf_users (email, password_hash, role, full_name, permissions, active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, email, role, full_name, permissions, active, created_at`,
            [email, hashPassword(String(body.password)), role, String(body.full_name).trim(), JSON.stringify(perms), body.active === false ? false : true]);
          res.status(201).json({ ok: true, data: row }); return;
        }
        if (idMatch && req.method === 'PUT') {
          const id = idMatch[1]; const body = req.body || {};
          const [cur]: any = await neonSql(`SELECT * FROM sf_users WHERE id = $1`, [id]);
          if (!cur) { res.status(404).json({ error: 'Staff user not found' }); return; }
          const role = body.role ? String(body.role).trim().toLowerCase() : cur.role;
          if (body.role && !ROLES.includes(role)) { res.status(400).json({ error: 'Invalid role' }); return; }
          const perms = body.permissions ? cleanPerms(body.permissions, role) : (cur.permissions || {});
          const active = typeof body.active === 'boolean' ? body.active : cur.active !== false;
          const email = body.email ? String(body.email).trim().toLowerCase() : cur.email;
          if (email !== cur.email) {
            const dup: any = await neonSql(`SELECT id FROM sf_users WHERE lower(email) = $1 AND id <> $2`, [email, id]);
            if (dup && dup[0]) { res.status(409).json({ error: 'A user with this email already exists' }); return; }
          }
          const pw = body.password ? hashPassword(String(body.password)) : cur.password_hash;
          const [row]: any = await neonSql(`UPDATE sf_users SET email=$1, password_hash=$2, role=$3, full_name=$4, permissions=$5, active=$6 WHERE id=$7 RETURNING id, email, role, full_name, permissions, active, created_at`,
            [email, pw, role, body.full_name ? String(body.full_name).trim() : cur.full_name, JSON.stringify(perms), active, id]);
          if (!active) await neonSql(`DELETE FROM sf_sessions WHERE user_id = $1`, [id]);
          res.status(200).json({ ok: true, data: row }); return;
        }
        if (idMatch && req.method === 'DELETE') {
          const id = idMatch[1];
          if (id === authUser.id) { res.status(400).json({ error: 'You cannot delete your own account' }); return; }
          const [cur]: any = await neonSql(`SELECT id, role FROM sf_users WHERE id = $1`, [id]);
          if (!cur) { res.status(404).json({ error: 'Staff user not found' }); return; }
          await neonSql(`DELETE FROM sf_sessions WHERE user_id = $1`, [id]);
          await neonSql(`DELETE FROM sf_users WHERE id = $1`, [id]);
          res.status(200).json({ ok: true, deleted: true }); return;
        }
        res.status(405).json({ error: 'Method not allowed' }); return;
      } catch (e: any) {
        res.status(500).json({ error: String(e && e.message || 'Staff users error').slice(0, 200) }); return;
      }
    }



    // ========== PROSPECT: MY ENQUIRIES (signed-up returning prospect on /) ==========
    if (path === '/api/prospect/my-enquiries') {
      const authUser: any = await requireAuthUser(req);
      if (!authUser) { res.status(401).json({ error: 'Authentication required' }); return; }
      if (req.method !== 'GET') { res.status(405).json({ error: 'Method not allowed' }); return; }
      const email = String(authUser.email || '').toLowerCase();
      const rows: any = await neonSql(
        `SELECT id, wo_number, customer_name, contact, site, request, source, status, guest_type, account_email, technician, created_at, response_by, resolved_at FROM sf_guest_enquiries WHERE lower(account_email) = $1 OR lower(contact) = $1 ORDER BY created_at DESC`,
        [email]
      );
      res.status(200).json({ ok: true, data: rows || [], user: { email: authUser.email, full_name: authUser.full_name || null, role: authUser.role } });
      return;
    }

    // ========== WEBHOOK ROUTES ==========
    if (path.startsWith('/api/webhooks')) {
      const subPath = path.replace('/api/webhooks', '');

      // ===== META (Facebook Messenger + WhatsApp Cloud) =====
      if (subPath === '/meta') {
        if (req.method === 'GET') {
          const mode = url.searchParams.get('hub.mode') || '';
          const token = url.searchParams.get('hub.verify_token') || '';
          const challenge = url.searchParams.get('hub.challenge') || '';
          if (mode === 'subscribe' && token === WEBHOOK_SECRET) {
            res.writeHead(200, { 'Content-Type': 'text/plain' });
            res.end(challenge);
            return;
          }
          res.status(403).json({ error: 'Meta webhook verification failed' });
          return;
        }
        if (req.method === 'POST') {
          const body = req.body || {};
          const messages = parseMetaMessages(body);
          let received = 0;
          let duplicates = 0;
          for (const m of messages) {
            const r = await insertExternalEnquiry(m.externalId, m.source, m.customer, m.contact, '—', m.request, m.metadata);
            if (r.duplicate) duplicates++;
            else if (r.enquiry) received++;
          }
          res.status(200).json({ ok: true, received, duplicates, total: messages.length });
          return;
        }
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }

      // ===== OUTBOUND MAIL QUEUE (drained by bridge/outlook-bridge.mjs via SMTP) =====
      if (subPath === '/outbound-mail') {
        if (!checkSecret(req)) {
          res.status(401).json({ error: 'Invalid webhook secret' });
          return;
        }
        if (req.method === 'GET') {
          const rows: any = await neonSql(`SELECT * FROM sf_outbound_mail WHERE status = 'pending' ORDER BY created_at ASC LIMIT 20`);
          res.status(200).json({ ok: true, data: rows });
          return;
        }
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      if (subPath === '/outbound-mail/ack') {
        if (!checkSecret(req)) {
          res.status(401).json({ error: 'Invalid webhook secret' });
          return;
        }
        if (req.method === 'POST') {
          const body = req.body || {};
          const { id, status, error } = body;
          if (!id || !['sent', 'failed'].includes(status)) {
            res.status(400).json({ error: 'Missing id/status' });
            return;
          }
          await neonSql(
            `UPDATE sf_outbound_mail SET status = $2, error = $3, sent_at = CASE WHEN $2 = 'sent' THEN NOW() ELSE sent_at END WHERE id = $1`,
            [id, status, error ? String(error).slice(0, 500) : null]
          );
          res.status(200).json({ ok: true });
          return;
        }
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }

      if (req.method === 'POST' && subPath === '/enquiry') {
        if (!checkSecret(req)) {
          res.status(401).json({ error: 'Invalid webhook secret' });
          return;
        }
        const body = req.body || {};
        const { externalId, source, customer, contact, site, request, metadata } = body;
        if (!customer || !contact || !request) {
          res.status(400).json({ error: 'Missing required fields' });
          return;
        }
        if (externalId) {
          const existing: any = await neonSql(`SELECT id FROM sf_enquiries WHERE external_id = $1 LIMIT 1`, [externalId]);
          if (existing.length > 0) {
            res.status(200).json({ ok: true, duplicate: true, enquiry: existing[0] });
            return;
          }
        }

        const responseBy = new Date(Date.now() + 5 * 60 * 1000).toISOString();
        const enquiryRows: any[] = await neonSql(
          `INSERT INTO sf_enquiries (external_id, source, customer, contact, site, request, status, response_mode, response_by, metadata) VALUES ($1,$2,$3,$4,$5,$6,'New',NULL,$7,$8) RETURNING *`,
          [externalId || null, source || 'Website', customer, contact, site || '—', request, responseBy, JSON.stringify(metadata || {})]
        );
        const enquiry = Array.isArray(enquiryRows) && enquiryRows.length > 0 ? enquiryRows[0] : undefined;
        if (enquiry && enquiry.id) {
          await neonSql(
            `INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'customer',$2,$3,FALSE)`,
            [enquiry.id, customer || 'Unknown', request]
          );
        }
        try { await sendPushToAllStaff('New SIAMS RB enquiry', (customer || 'Prospect') + ' — ' + String(request || '').slice(0, 120), '/staff'); } catch {}
        res.status(201).json({ ok: true, enquiry: enquiry || { customer, contact, site: site || '—', request, status: 'New' } });
        return;
      }

      if (req.method === 'POST' && subPath === '/ai-fallback-check') {
        if (!checkSecret(req)) {
          res.status(401).json({ error: 'Invalid webhook secret' });
          return;
        }
        const body = req.body || {};
        const { enquiryId } = body;
        if (!enquiryId) {
          res.status(400).json({ error: 'Missing enquiryId' });
          return;
        }
        const [enquiry]: any = await neonSql(`SELECT * FROM sf_enquiries WHERE id = $1 FOR UPDATE`, [enquiryId]);
        if (!enquiry) {
          res.status(404).json({ error: 'Enquiry not found' });
          return;
        }
        if (enquiry.response_mode === 'Human' || enquiry.status !== 'New') {
          res.status(200).json({ ok: true, shouldSendAi: false, reason: 'human_active', enquiry });
          return;
        }
        await neonSql(`UPDATE sf_enquiries SET status = 'Responded', response_mode = 'Automatic' WHERE id = $1`, [enquiryId]);
        await neonSql(
          `INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'system','SIAMS RB Auto-Response','Thank you for contacting SIAMS RB Engineering & Refrigeration. We have received your enquiry and will respond shortly.',TRUE)`,
          [enquiryId]
        );
        const suggestedReply = `Thank you for contacting SIAMS RB Engineering & Refrigeration regarding "${enquiry.request}". We have received your enquiry at our ${enquiry.site} site and will assess it shortly. Our team will be in touch via ${enquiry.contact}.`;
        await queueOutboundMail(enquiry, 'ai', `Re: your SIAMS RB enquiry`, suggestedReply);
        res.status(200).json({ ok: true, shouldSendAi: true, enquiry, suggestedReply });
        return;
      }

      res.status(404).json({ error: 'Not found' });
      return;
    }

    // ========== CONTRACT COMPANIES ROUTES ==========
    if (path === '/api/contract_companies' || path === '/api/contract_companies/') {
      if (req.method === 'GET') {
        const rows: any = await neonSql(`SELECT * FROM sf_contract_companies ORDER BY name ASC`);
        res.status(200).json({ ok: true, data: rows });
        return;
      }
      if (req.method === 'POST') {
        const body = req.body || {};
        const { name, site, address, logo, active } = body;
        if (!name) { res.status(400).json({ error: 'Company name required' }); return; }
        const [row]: any = await neonSql(
          `INSERT INTO sf_contract_companies (name, site, address, logo, active) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
          [name, site || null, address || null, logo || null, active !== false]
        );
        res.status(201).json({ ok: true, data: row });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    if (path.match(/^\/api\/contract_companies\/([a-f0-9-]+)$/)) {
      const id = path.match(/^\/api\/contract_companies\/([a-f0-9-]+)$/)[1];
      if (req.method === 'GET') {
        const [row]: any = await neonSql(`SELECT * FROM sf_contract_companies WHERE id = $1`, [id]);
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }
      if (req.method === 'PUT') {
        const body = req.body || {};
        const sc = safeSetClause('sf_contract_companies', body);
        if (!sc) { res.status(400).json({ error: 'No valid fields to update' }); return; }
        const [row]: any = await neonSql(
          `UPDATE sf_contract_companies SET ${sc.setClause} WHERE id = $${sc.values.length + 1} RETURNING *`,
          [...sc.values, id]
        );
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }
      if (req.method === 'DELETE') {
        await neonSql(`DELETE FROM sf_contract_companies WHERE id = $1`, [id]);
        res.status(200).json({ ok: true });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // ========== CONTRACT BRANCHES ROUTES ==========
    if (path === '/api/contract_branches' || path === '/api/contract_branches/') {
      if (req.method === 'GET') {
        const companyId = new URL(req.url || '', `http://localhost`).searchParams.get('company_id');
        let sql = `SELECT * FROM sf_contract_branches`;
        const params: any[] = [];
        if (companyId) {
          sql += ` WHERE company_id = $1`;
          params.push(companyId);
        }
        sql += ` ORDER BY name ASC`;
        const rowsResult: any = await neonSql(sql, params);
        res.status(200).json({ ok: true, data: rowsResult });
        return;
      }
      if (req.method === 'POST') {
        const body = req.body || {};
        const { company_id, name, address, contact_person, phone, email, active } = body;
        if (!company_id || !name) { res.status(400).json({ error: 'Company and branch name required' }); return; }
        const [row]: any = await neonSql(
          `INSERT INTO sf_contract_branches (company_id, name, address, contact_person, phone, email, active) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
          [company_id, name, address || null, contact_person || null, phone || null, email || null, active !== false]
        );
        res.status(201).json({ ok: true, data: row });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    if (path.match(/^\/api\/contract_branches\/([a-f0-9-]+)$/)) {
      const id = path.match(/^\/api\/contract_branches\/([a-f0-9-]+)$/)[1];
      if (req.method === 'GET') {
        const [row]: any = await neonSql(`SELECT * FROM sf_contract_branches WHERE id = $1`, [id]);
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }
      if (req.method === 'PUT') {
        const body = req.body || {};
        const sc = safeSetClause('sf_contract_branches', body);
        if (!sc) { res.status(400).json({ error: 'No valid fields to update' }); return; }
        const [row]: any = await neonSql(
          `UPDATE sf_contract_branches SET ${sc.setClause} WHERE id = $${sc.values.length + 1} RETURNING *`,
          [...sc.values, id]
        );
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }
      if (req.method === 'DELETE') {
        await neonSql(`DELETE FROM sf_contract_branches WHERE id = $1`, [id]);
        res.status(200).json({ ok: true });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // ========== GENERIC ENQUIRIES ALIAS (POST /api/enquiries) ==========
    if (path === '/api/enquiries' || path === '/api/enquiries/') {
      if (req.method === 'GET') {
        const rows: any[] = await neonSql(`SELECT * FROM sf_enquiries ORDER BY created_at DESC`);
        res.status(200).json({ ok: true, data: rows });
        return;
      }
      if (req.method === 'POST') {
        const body = req.body || {};
        const customer_name = body.customer_name || body.customer || body.name || '';
        const contact = body.contact || body.phone || body.email || '';
        const site = body.site || body.address || body.location || '';
        const request = body.request || body.description || body.message || '';
        const source = body.source || 'Website';
        if (!customer_name || !contact || !site || !request) {
          res.status(400).json({ error: 'Missing required fields: customer, contact, site, request' });
          return;
        }
        const wonum = body.wo_number || body.woNumber || ('WO-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000));
        const responseBy = new Date(Date.now() + 5 * 60 * 1000).toISOString();
        const rows: any[] = await neonSql(
          `INSERT INTO sf_guest_enquiries (wo_number, customer_name, contact, site, request, source, status, guest_type, account_email, response_by) VALUES ($1,$2,$3,$4,$5,$6,'New',${(body.wantAccount || body.accountPassword || body.guest_type === 'registered' || body.guestType === 'registered') ? "'registered'" : "'guest'"},$7,$8) RETURNING *`,
          [wonum, customer_name, contact, site, request, source, (body.email || (String(contact).includes('@') ? contact : null)), responseBy]
        );
        const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : undefined;
        // Optional account creation
        let accountCreated = false;
        if (body.wantAccount && body.accountPassword && contact.includes('@')) {
          const existingRows: any[] = await neonSql(`SELECT id FROM sf_users WHERE email = $1`, [contact]);
          const existing = Array.isArray(existingRows) && existingRows.length > 0 ? existingRows[0] : undefined;
          if (!existing) {
            const pwHash = hashPassword(body.accountPassword);
            await neonSql(`INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1,$2,'client',$3)`, [contact, pwHash, customer_name]);
            accountCreated = true;
          } else {
            accountCreated = true; // already exists - graceful
          }
        }
        try { await sendPushToAllStaff('New SIAMS RB enquiry', (customer_name || 'Prospect') + ' — ' + String(request || '').slice(0, 120), '/staff'); } catch {}
        res.status(201).json({ ok: true, data: row || { wo_number: wonum, customer_name, contact, site, request }, wo_number: wonum, accountCreated });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // ========== GUEST ENQUIRIES ROUTES ==========
    if (path === '/api/guest_enquiries' || path === '/api/guest_enquiries/') {
      if (req.method === 'GET') {
        const sp = new URL(req.url || '', `http://localhost`).searchParams;
        const status = sp.get('status');
        const type = sp.get('type'); // 'contract' = /clients fault tickets; 'prospect' = / + external leads
        let sql = `SELECT * FROM sf_guest_enquiries`;
        const params: any[] = [];
        const conds: string[] = [];
        if (status) { params.push(status); conds.push(`status = $${params.length}`); }
        if (type === 'contract') conds.push(`guest_type = 'contract'`);
        if (type === 'prospect') conds.push(`guest_type <> 'contract'`);
        if (conds.length) sql += ` WHERE ` + conds.join(' AND ');
        sql += ` ORDER BY created_at DESC`;
        const rowsResult: any = await neonSql(sql, params);
        res.status(200).json({ ok: true, data: rowsResult });
        return;
      }
      if (req.method === 'POST') {
        const body = req.body || {};
        const { wo_number, company_id, branch_id, wantAccount, accountPassword } = body;
        const customer_name = body.customer_name || body.customer || body.name || '';
        const contact = body.contact || body.phone || body.email || '';
        const site = body.site || body.address || body.location || '';
        const request = body.request || body.description || body.message || '';
        const source = body.source || 'Front Door';
        const account_email = body.email || body.account_email || (contact && String(contact).includes('@') ? contact : null);
        let guest_type = (body.wantAccount || body.accountPassword || body.guest_type === 'registered' || body.guestType === 'registered') ? 'registered' : (body.guest_type || body.guestType || 'guest');
        if (guest_type === 'guest' && account_email) { try { const exAcct: any = await neonSql(`SELECT id FROM sf_users WHERE lower(email) = $1`, [String(account_email).toLowerCase()]); if (exAcct && exAcct[0]) guest_type = 'registered'; } catch {} }
        if (!customer_name || !contact || !site || !request) {
          res.status(400).json({ error: 'Missing required fields' });
          return;
        }
        // Optional account creation
        if (wantAccount && accountPassword && account_email) {
          const existingResult: any = await neonSql(`SELECT id FROM sf_users WHERE email = $1`, [account_email]);
          const existing = Array.isArray(existingResult) && existingResult.length > 0 ? existingResult[0] : undefined;
          if (!existing) {
            const passwordHash = hashPassword(accountPassword);
            const insertResult: any = await neonSql(
              `INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1, $2, 'client', $3) RETURNING id, email`,
              [account_email, passwordHash, customer_name || null]
            );
          }
        }
        const wonum = wo_number || (await generateWONumber());
        const responseBy = new Date(Date.now() + 5 * 60 * 1000).toISOString();
        const insertResult: any[] = await neonSql(
          `INSERT INTO sf_guest_enquiries (wo_number, customer_name, contact, site, request, source, status, guest_type, account_email, company_id, branch_id, response_by) VALUES ($1,$2,$3,$4,$5,$6,'New',$7,$8,$9,$10,$11) RETURNING *`,
          [wonum, customer_name, contact, site, request, source || 'Front Door', guest_type || 'guest', account_email, company_id || null, branch_id || null, responseBy]
        );
        const row = Array.isArray(insertResult) && insertResult.length > 0 ? insertResult[0] : undefined;
        try { await sendPushToAllStaff(guest_type === 'contract' ? 'New contract fault reported' : 'New SIAMS RB enquiry', (customer_name || 'Prospect') + ' — ' + String(request || '').slice(0, 120), '/staff'); } catch {}
        res.status(201).json({ ok: true, data: row || { wo_number: wonum, customer_name, contact, site, request } });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    if (path.match(/^\/api\/guest_enquiries\/([a-f0-9-]+)$/)) {
      const id = path.match(/^\/api\/guest_enquiries\/([a-f0-9-]+)$/)[1];
      if (req.method === 'GET') {
        const [row]: any = await neonSql(`SELECT * FROM sf_guest_enquiries WHERE id = $1`, [id]);
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }
      if (req.method === 'DELETE') {
        const authUser: any = await requireAuthUser(req);
        if (!authUser) { res.status(401).json({ error: 'Authentication required' }); return; }
        await neonSql(`DELETE FROM sf_enquiry_messages WHERE enquiry_id = $1`, [id]);
        await neonSql(`DELETE FROM sf_guest_enquiries WHERE id = $1`, [id]);
        res.status(200).json({ ok: true });
        return;
      }
      if (req.method === 'PUT') {
        const body = req.body || {};
        const sc = safeSetClause('sf_guest_enquiries', body);
        if (!sc) { res.status(400).json({ error: 'No valid fields to update' }); return; }
        const [row]: any = await neonSql(
          `UPDATE sf_guest_enquiries SET ${sc.setClause} WHERE id = $${sc.values.length + 1} RETURNING *`,
          [...sc.values, id]
        );
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    if (path.match(/^\/api\/guest_enquiries\/([a-f0-9-]+)\/resolve$/)) {
      const id = path.match(/^\/api\/guest_enquiries\/([a-f0-9-]+)\/resolve$/)[1];
      if (req.method === 'PUT') {
        const body = req.body || {};
        const { technician, resolution_notes } = body;
        await neonSql(
          `UPDATE sf_guest_enquiries SET status = 'Resolved', technician = COALESCE($1, technician), resolution_notes = COALESCE($2, resolution_notes), resolved_at = NOW() WHERE id = $3 RETURNING *`,
          [technician || null, resolution_notes || null, id]
        );
        const [row]: any = await neonSql(`SELECT * FROM sf_guest_enquiries WHERE id = $1`, [id]);
        res.status(200).json({ ok: true, data: row });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // ========== CLIENT PORTAL DOCS (quotes + invoices auto-synced by company) ==========
    if (path === '/api/client-portal-docs' || path === '/api/client-portal-docs/') {
      if (req.method === 'GET') {
        const company = String(new URL(req.url || '', `http://localhost`).searchParams.get('company') || '').trim();
        if (!company) { res.status(400).json({ error: 'Missing company' }); return; }
        const [comp]: any = await neonSql(`SELECT * FROM sf_contract_companies WHERE lower(name) = lower($1) LIMIT 1`, [company]);
        const phoneDigits = comp && comp.phone ? String(comp.phone).replace(/[^0-9]/g, '').slice(-9) : '';
        const emailLc = comp && comp.email ? String(comp.email).toLowerCase() : '';
        const quotes: any = await neonSql(
          `SELECT * FROM sf_quotes WHERE lower(customer) = lower($1)` +
          (phoneDigits ? ` OR regexp_replace(coalesce(contact,''), '[^0-9]', '', 'g') LIKE '%' || $2` : '') +
          ` ORDER BY created_at DESC LIMIT 100`,
          phoneDigits ? [company, phoneDigits] : [company]
        );
        const invoices: any = await neonSql(
          `SELECT * FROM sf_invoices WHERE lower(customer_name) = lower($1)` +
          (phoneDigits ? ` OR regexp_replace(coalesce(customer_contact,''), '[^0-9]', '', 'g') LIKE '%' || $2` : '') +
          ` ORDER BY created_at DESC LIMIT 100`,
          phoneDigits ? [company, phoneDigits] : [company]
        );
        try {
          const allItems: any = await neonSql(`SELECT * FROM sf_invoice_items ORDER BY created_at ASC`);
          (invoices || []).forEach((r: any) => { r.items = (allItems || []).filter((it: any) => it.invoice_id === r.id); });
        } catch {}
        res.status(200).json({ ok: true, company: comp || null, quotes: quotes || [], invoices: invoices || [] });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // ========== CLIENT FAULT REPORT (public contract portal) ==========
    if (path === '/api/client-fault-report' || path === '/api/client-fault-report/') {
      if (req.method === 'POST') {
        const body = req.body || {};
        const { company, branch, reporter, position, contact, equipment, fault, woNumber } = body;
        if (!reporter || !contact || !equipment || !fault) {
          res.status(400).json({ error: 'Missing required fields' });
          return;
        }
        const wonum = woNumber || 'WO-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
        const responseBy = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
        const rows: any[] = await neonSql(
          `INSERT INTO sf_guest_enquiries (wo_number, customer_name, contact, site, request, source, status, guest_type, company_id, branch_id, response_by) VALUES ($1,$2,$3,$4,$5,$6,'New','contract',$7,$8,$9) RETURNING *`,
          [wonum, reporter || 'Contract Client', contact || '', branch || '', (equipment || '') + ' — ' + (fault || ''), 'Contract Portal', company || null, branch || null, responseBy]
        );
        const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : undefined;
        if (row && row.id) {
          await neonSql(
            `INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'customer',$2,$3,FALSE)`,
            [row.id, reporter || 'Contract Client', (equipment || '') + ' — ' + (fault || '')]
          );
        }
        try { await sendPushToAllStaff('New contract fault reported', (reporter || company || 'Contract client') + ' — ' + String((equipment || '') + ' ' + (fault || '')).slice(0, 120), '/staff'); } catch {}
        res.status(201).json({ ok: true, wo_number: wonum, data: row || { wo_number: wonum } });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    if (path.match(/^\/api\/guest_enquiries\/duplicate-check$/)) {
      if (req.method === 'POST') {
        const body = req.body || {};
        const { branch_id, request } = body;
        if (!branch_id || !request) {
          res.status(400).json({ error: 'Missing branch_id or request' });
          return;
        }
        const keyword = `%${request.split(' ')[0]}%`;
        const existing: any = await neonSql(
          `SELECT * FROM sf_guest_enquiries WHERE branch_id = $1 AND status IN ('New','Assigned','In Progress') AND request ILIKE $2 ORDER BY created_at DESC LIMIT 1`,
          [branch_id, keyword]
        );
        if (existing.length > 0) {
          res.status(200).json({ ok: true, duplicate: true, existing: existing[0] });
          return;
        }
        res.status(200).json({ ok: true, duplicate: false });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // ========== WEB PUSH ROUTES ==========
    if (path.startsWith('/api/push')) {
      const subPath = path.replace('/api/push', '');

      if (req.method === 'GET' && subPath === '/vapid-public-key') {
        res.status(200).json({ ok: true, publicKey: VAPID_PUBLIC_KEY, configured: !!VAPID_PUBLIC_KEY });
        return;
      }

      if (req.method === 'GET' && subPath === '/subscriptions') {
        const authUser: any = await requireAuthUser(req);
        if (!authUser) { res.status(401).json({ error: 'Authentication required' }); return; }
        if (authUser.role !== 'admin') { res.status(403).json({ error: 'Admin only' }); return; }
        const subs: any = await neonSql(
          `SELECT s.id, s.user_id, s.endpoint, s.user_agent, s.active, s.created_at, s.last_seen_at, u.email AS user_email, u.full_name AS user_name
           FROM sf_push_subscriptions s LEFT JOIN sf_users u ON u.id = s.user_id
           ORDER BY s.last_seen_at DESC NULLS LAST, s.created_at DESC`
        );
        const data = (subs || []).map((s: any) => {
          let host = 'unknown-host'; let tail = '';
          try { host = new URL(String(s.endpoint)).host; tail = String(s.endpoint).slice(-6); } catch { /* keep defaults */ }
          return { id: String(s.id).slice(0, 8), userId: s.user_id || null, userEmail: s.user_email || null, userName: s.user_name || null, host, endpointTail: tail, userAgent: s.user_agent || '', active: s.active !== false, createdAt: s.created_at, lastSeenAt: s.last_seen_at };
        });
        res.status(200).json({ ok: true, total: data.length, data });
        return;
      }

      if (req.method === 'POST' && subPath === '/subscribe') {
        const authUser: any = await requireAuthUser(req);
        if (!authUser) { res.status(401).json({ error: 'Authentication required' }); return; }
        const body = req.body || {};
        const sub = body.subscription || body;
        const endpoint = sub && sub.endpoint;
        const keys = sub && sub.keys;
        if (!endpoint || !keys || !keys.p256dh || !keys.auth) { res.status(400).json({ error: 'Invalid subscription' }); return; }
        await neonSql(
          `INSERT INTO sf_push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, active, last_seen_at)
           VALUES ($1,$2,$3,$4,$5,TRUE,NOW())
           ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent, active = TRUE, last_seen_at = NOW()`,
          [authUser.id || null, endpoint, keys.p256dh, keys.auth, body.userAgent || (req.headers && req.headers['user-agent']) || null]
        );
        res.status(201).json({ ok: true });
        return;
      }

      if ((req.method === 'POST' || req.method === 'DELETE') && subPath === '/unsubscribe') {
        const authUser: any = await requireAuthUser(req);
        if (!authUser) { res.status(401).json({ error: 'Authentication required' }); return; }
        const body = req.body || {};
        const endpoint = body.endpoint || (body.subscription && body.subscription.endpoint);
        if (!endpoint) { res.status(400).json({ error: 'Endpoint required' }); return; }
        await neonSql(`UPDATE sf_push_subscriptions SET active = FALSE WHERE endpoint = $1`, [endpoint]);
        res.status(200).json({ ok: true });
        return;
      }

      if (req.method === 'POST' && subPath === '/test') {
        const authUser: any = await requireAuthUser(req);
        if (!authUser) { res.status(401).json({ error: 'Authentication required' }); return; }
        const result: any = await sendPushToAllStaff('SIAMS RB push test', 'Device alerts are working — new enquiries will pop up here.', '/staff');
        res.status(200).json({ ok: true, sent: result.sent, failed: result.failed, total: result.total, errors: result.errors });
        return;
      }

      if (req.method === 'POST' && subPath === '/sla-check') {
        const authUser: any = await requireAuthUser(req);
        if (!authUser && !checkSecret(req)) { res.status(401).json({ error: 'Authentication required' }); return; }
        const count = await pushSlaWarnings();
        res.status(200).json({ ok: true, slaWarnings: count });
        return;
      }

      res.status(404).json({ error: 'Not found' });
      return;
    }

    // ========== EXPLICIT ENQUIRY DELETE (requireAuth) ==========
    if (req.method === 'DELETE' && path.startsWith('/api/enquiries/')) {
      const delId = path.slice('/api/enquiries/'.length);
      const authUser: any = await requireAuthUser(req);
      if (!authUser) { res.status(401).json({ error: 'Authentication required' }); return; }
      await neonSql(`DELETE FROM sf_enquiry_messages WHERE enquiry_id = $1`, [delId]);
      await neonSql(`DELETE FROM sf_enquiries WHERE id = $1`, [delId]);
      res.status(200).json({ ok: true });
      return;
    }

    // ========== DATA ROUTES ==========
    if (path.startsWith('/api/data')) {
      const parts = path.replace('/api/data', '').split('/').filter(Boolean);
      const entity = parts[0];
      const id = parts[1];
      const action = parts[2];
    }

    // ========== CATALOG ITEMS ROUTES ==========
    if (path === '/api/catalog_items' || path === '/api/catalog_items/') {
      if (req.method === 'GET') {
        const activeOnly = new URL(req.url || '', `http://localhost`).searchParams.get('active');
        let sql = `SELECT * FROM sf_catalog_items`;
        const params = [];
        if (activeOnly === 'true') {
          sql += ` WHERE active = TRUE`;
        }
        sql += ` ORDER BY category ASC, name ASC`;
        const rows = await neonSql(sql, params);
        res.status(200).json({ ok: true, data: rows });
        return;
      }
      if (req.method === 'POST') {
        const body = req.body || {};
        const { category, name, code, unit, unit_price, active } = body;
        if (!category || !name) { res.status(400).json({ error: 'Category and name required' }); return; }
        const [row]: any = await neonSql(
          `INSERT INTO sf_catalog_items (category, name, code, unit, unit_price, active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
          [category, name, code || null, unit || 'each', unit_price || 0, active !== false]
        );
        res.status(201).json({ ok: true, data: row });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    if (path.match(/^\/api\/catalog_items\/([a-f0-9-]+)$/)) {
      const id = path.match(/^\/api\/catalog_items\/([a-f0-9-]+)$/)[1];
      if (req.method === 'GET') {
        const [row]: any = await neonSql(`SELECT * FROM sf_catalog_items WHERE id = $1`, [id]);
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }
      if (req.method === 'PUT') {
        const body = req.body || {};
        const sc = safeSetClause('sf_catalog_items', body);
        if (!sc) { res.status(400).json({ error: 'No valid fields to update' }); return; }
        const [row]: any = await neonSql(
          `UPDATE sf_catalog_items SET ${sc.setClause} WHERE id = $${sc.values.length + 1} RETURNING *`,
          [...sc.values, id]
        );
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }
      if (req.method === 'DELETE') {
        await neonSql(`DELETE FROM sf_catalog_items WHERE id = $1`, [id]);
        res.status(200).json({ ok: true });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    
    // ========== GENERATE INVOICE FROM RESOLVED WO ==========
    if (path === '/api/invoices/generate-from-wo') {
      if (req.method === 'POST') {
        const body = req.body || {};
        let guest: any = null;
        if (body.guest_enquiry_id) { const [r]: any = await neonSql(`SELECT * FROM sf_guest_enquiries WHERE id = $1`, [body.guest_enquiry_id]); guest = r; }
        if (!guest && body.wo_number) { const [r]: any = await neonSql(`SELECT * FROM sf_guest_enquiries WHERE wo_number = $1`, [body.wo_number]); guest = r; }
        if (!guest) { res.status(404).json({ error: 'Work order not found' }); return; }
        const existingInv: any = await neonSql(`SELECT * FROM sf_invoices WHERE wo_number = $1 ORDER BY created_at DESC LIMIT 1`, [guest.wo_number]);
        if (existingInv && existingInv.length) {
          const exItems: any = await neonSql(`SELECT * FROM sf_invoice_items WHERE invoice_id = $1 ORDER BY created_at ASC`, [existingInv[0].id]);
          res.status(200).json({ ok: true, data: { ...existingInv[0], items: exItems }, already_existed: true });
          return;
        }
        let companyName = '';
        if (guest.company_id) { try { const [c]: any = await neonSql(`SELECT name FROM sf_contract_companies WHERE id = $1`, [guest.company_id]); if (c) companyName = c.name; } catch {} }
        const customerName = companyName || guest.customer_name || 'Contract Client';
        const catalog = await matchCatalogForText(`${guest.request || ''} ${guest.customer_name || ''}`);
        const items = catalog.map((c: any) => ({ catalog_item_id: c.id, description: c.name, category: c.category, unit: c.unit || 'each', quantity: 1, unit_price: Number(c.unit_price || 0) }));
        const totals = calcTotals(items);
        const invNo = await nextDocNumber('INV', 'sf_invoices');
        const [row]: any = await neonSql(
          `INSERT INTO sf_invoices (invoice_number, guest_enquiry_id, customer_name, customer_contact, site, wo_number, status, subtotal, vat, total, currency, notes) VALUES ($1,$2,$3,$4,$5,$6,'Draft',$7,$8,$9,'ZMW',$10) RETURNING *`,
          [invNo, guest.id, customerName, guest.contact || null, guest.site || null, guest.wo_number, totals.subtotal, totals.vat, totals.total, (guest.request || '')]
        );
        const savedItems: any[] = [];
        for (const it of items) {
          const [ir]: any = await neonSql(`INSERT INTO sf_invoice_items (invoice_id, catalog_item_id, description, category, unit, quantity, unit_price, line_total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
            [row.id, it.catalog_item_id, it.description, it.category, it.unit, it.quantity, it.unit_price, it.quantity * it.unit_price]);
          savedItems.push(ir);
        }
        res.status(201).json({ ok: true, data: { ...row, items: savedItems } });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' }); return;
    }

    // ========== QUOTES (dedicated, catalog-priced) ==========
    if (path === '/api/quotes' || path === '/api/quotes/') {
      if (req.method === 'GET') {
        const rows: any = await neonSql(`SELECT * FROM sf_quotes ORDER BY created_at DESC`);
        res.status(200).json({ ok: true, data: rows }); return;
      }
      if (req.method === 'POST') {
        const body = req.body || {};
        const items = Array.isArray(body.items) ? body.items.filter((it: any) => it && String(it.description || '').trim()) : [];
        const customer = String(body.customer || body.customer_name || '').trim();
        const jobText = String(body.job || body.scope || body.problem || body.description || '').trim();
        const missing: string[] = [];
        if (!customer) missing.push('Customer Name');
        if (!jobText) missing.push('Scope');
        if (!items.length) missing.push('at least one line item');
        if (missing.length) {
          res.status(400).json({ error: 'Please fill in ' + missing.join(' and ') + ' before creating the quotation.' });
          return;
        }
        const totals = calcTotals(items);
        const qno = body.quote_number || await nextDocNumber('QT', 'sf_quotes');
        const [row]: any = await neonSql(
          `INSERT INTO sf_quotes (customer, job, value, sent, next, status, quote_number, contact, site, wo_number, subtotal, vat, total, notes, items, enquiry_id) VALUES ($1,$2,$3,'-','-',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
          [customer, jobText, totals.total, body.status || 'Awaiting response', qno, body.contact || null, body.site || null, body.wo_number || null, totals.subtotal, totals.vat, totals.total, body.notes || null, JSON.stringify(items), body.enquiry_id || null]
        );
        res.status(201).json({ ok: true, data: row }); return;
      }
      res.status(405).json({ error: 'Method not allowed' }); return;
    }

    // ========== INVOICES ROUTES ===========
    if (path === '/api/invoices' || path === '/api/invoices/') {
      if (req.method === 'GET') {
        const status = new URL(req.url || '', `http://localhost`).searchParams.get('status');
        let sql = `SELECT * FROM sf_invoices`;
        const params = [];
        if (status) {
          sql += ` WHERE status = $1`;
          params.push(status);
        }
        sql += ` ORDER BY created_at DESC`;
        const rows: any = await neonSql(sql, params);
        try {
          const allItems: any = await neonSql(`SELECT * FROM sf_invoice_items ORDER BY created_at ASC`);
          rows.forEach((r: any) => { r.items = (allItems || []).filter((it: any) => it.invoice_id === r.id); });
        } catch {}
        res.status(200).json({ ok: true, data: rows });
        return;
      }
      if (req.method === 'POST') {
        const body = req.body || {};
        const incomingItems = Array.isArray(body.items) ? body.items.filter((it: any) => it && String(it.description || '').trim()) : [];
        const t = incomingItems.length ? calcTotals(incomingItems) : null;
        const customerName = String(body.customer_name || body.customer || '').trim();
        if (!customerName) { res.status(400).json({ error: 'Please fill in Customer Name before creating the invoice.' }); return; }
        const invoiceNumber = body.invoice_number || await nextDocNumber('INV', 'sf_invoices');
        const [row]: any = await neonSql(
          `INSERT INTO sf_invoices (invoice_number, guest_enquiry_id, customer_name, customer_contact, site, wo_number, status, subtotal, vat, total, currency, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
          [invoiceNumber, body.guest_enquiry_id || body.enquiry_id || null, customerName, body.customer_contact || body.contact || null, body.site || null, body.wo_number || null, body.status || 'Draft', t ? t.subtotal : (body.subtotal || 0), t ? t.vat : (body.vat || 0), t ? t.total : (body.total || 0), body.currency || 'ZMW', body.notes || null]
        );
        let out: any = row;
        if (row && incomingItems.length) {
          for (const it of incomingItems) {
            await neonSql(`INSERT INTO sf_invoice_items (invoice_id, catalog_item_id, description, category, unit, quantity, unit_price, line_total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
              [row.id, it.catalog_item_id || null, it.description, it.category || null, it.unit || 'each', Number(it.quantity || 1), Number(it.unit_price || 0), Number(it.quantity || 1) * Number(it.unit_price || 0)]);
          }
          const itemsNow: any = await neonSql(`SELECT * FROM sf_invoice_items WHERE invoice_id = $1 ORDER BY created_at ASC`, [row.id]);
          out = { ...row, items: itemsNow };
        }
        res.status(201).json({ ok: true, data: out });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    if (path.match(/^\/api\/invoices\/([a-f0-9-]+)$/)) {
      const id = path.match(/^\/api\/invoices\/([a-f0-9-]+)$/)[1];
      if (req.method === 'GET') {
        const [row]: any = await neonSql(`SELECT * FROM sf_invoices WHERE id = $1`, [id]);
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }
      if (req.method === 'PUT') {
        const body = req.body || {};
        const incomingItems = Array.isArray(body.items) ? body.items : null;
        const cleanBody: any = { ...body }; delete cleanBody.items;
        if (incomingItems) { const t = calcTotals(incomingItems); cleanBody.subtotal = t.subtotal; cleanBody.vat = t.vat; cleanBody.total = t.total; }
        const sc = safeSetClause('sf_invoices', cleanBody);
        if (!sc && !incomingItems) { res.status(400).json({ error: 'No valid fields to update' }); return; }
        let row: any = null;
        if (sc) {
          [row] = await neonSql(`UPDATE sf_invoices SET ${sc.setClause}, updated_at = NOW() WHERE id = $${sc.values.length + 1} RETURNING *`, [...sc.values, id]);
        } else {
          [row] = await neonSql(`SELECT * FROM sf_invoices WHERE id = $1`, [id]);
        }
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        if (incomingItems) {
          await neonSql(`DELETE FROM sf_invoice_items WHERE invoice_id = $1`, [id]);
          for (const it of incomingItems) {
            await neonSql(`INSERT INTO sf_invoice_items (invoice_id, catalog_item_id, description, category, unit, quantity, unit_price, line_total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
              [id, it.catalog_item_id || null, it.description || 'Item', it.category || null, it.unit || 'each', Number(it.quantity || 1), Number(it.unit_price || 0), Number(it.quantity || 1) * Number(it.unit_price || 0)]);
          }
        }
        if (cleanBody.status === 'Sent') { try { await neonSql(`UPDATE sf_invoices SET sent_at = COALESCE(sent_at, NOW()) WHERE id = $1`, [id]); } catch {} }
        if (cleanBody.status === 'Paid') { try { await neonSql(`UPDATE sf_invoices SET paid_at = COALESCE(paid_at, NOW()) WHERE id = $1`, [id]); } catch {} }
        const [fresh]: any = await neonSql(`SELECT * FROM sf_invoices WHERE id = $1`, [id]);
        const itemsNow: any = await neonSql(`SELECT * FROM sf_invoice_items WHERE invoice_id = $1 ORDER BY created_at ASC`, [id]);
        res.status(200).json({ ok: true, data: { ...(fresh || row), items: itemsNow } });
        return;
      }
      if (req.method === 'DELETE') {
        await neonSql(`DELETE FROM sf_invoices WHERE id = $1`, [id]);
        res.status(200).json({ ok: true });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // ========== INVOICE ITEMS ROUTES ==========
    if (path === '/api/invoice_items' || path === '/api/invoice_items/') {
      if (req.method === 'POST') {
        const body = req.body || {};
        const { invoice_id, catalog_item_id, description, category, unit, quantity, unit_price, line_total } = body;
        if (!invoice_id || !description) { res.status(400).json({ error: 'Invoice and description required' }); return; }
        const [row]: any = await neonSql(
          `INSERT INTO sf_invoice_items (invoice_id, catalog_item_id, description, category, unit, quantity, unit_price, line_total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
          [invoice_id, catalog_item_id || null, description, category || null, unit || 'each', quantity || 1, unit_price || 0, line_total || 0]
        );
        res.status(201).json({ ok: true, data: row });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    if (path.match(/^\/api\/invoice_items\/([a-f0-9-]+)$/)) {
      const id = path.match(/^\/api\/invoice_items\/([a-f0-9-]+)$/)[1];
      if (req.method === 'GET') {
        const [row]: any = await neonSql(`SELECT * FROM sf_invoice_items WHERE id = $1`, [id]);
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }
      if (req.method === 'PUT') {
        const body = req.body || {};
        const sc = safeSetClause('sf_invoice_items', body);
        if (!sc) { res.status(400).json({ error: 'No valid fields to update' }); return; }
        const [row]: any = await neonSql(
          `UPDATE sf_invoice_items SET ${sc.setClause} WHERE id = $${sc.values.length + 1} RETURNING *`,
          [...sc.values, id]
        );
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }
      if (req.method === 'DELETE') {
        await neonSql(`DELETE FROM sf_invoice_items WHERE id = $1`, [id]);
        res.status(200).json({ ok: true });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    if (path.match(/^\/api\/invoices\/([a-f0-9-]+)\/items$/)) {
      const id = path.match(/^\/api\/invoices\/([a-f0-9-]+)\/items$/)[1];
      if (req.method === 'GET') {
        const rows = await neonSql(`SELECT * FROM sf_invoice_items WHERE invoice_id = $1 ORDER BY created_at ASC`, [id]);
        res.status(200).json({ ok: true, data: rows });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // ========== DAILY BRIEFING CRON ==========
    if (path === '/api/cron/daily-briefing') {
      if (req.method === 'POST' || req.method === 'GET') {
        try {
          const unresolved = await neonSql(`SELECT * FROM sf_guest_enquiries WHERE guest_type = 'contract' AND status IN ('New','Assigned','In Progress','Responded','Assessment','Quoted') ORDER BY created_at ASC`);
          const resolved = await neonSql(`SELECT * FROM sf_guest_enquiries WHERE guest_type = 'contract' AND status = 'Resolved' ORDER BY resolved_at DESC`);
          const invoices = await neonSql(`SELECT * FROM sf_invoices ORDER BY created_at DESC`);
          const overdue5 = unresolved.filter((e: any) => e.created_at && Date.now() - new Date(e.created_at).getTime() > 5 * 24 * 60 * 60 * 1000);
          const sentInv = invoices.filter((i: any) => i.status === 'Sent');
          const pendingInv = invoices.filter((i: any) => i.status === 'Pending Payment');
          const prospectGuest: any = await neonSql(`SELECT COUNT(*)::int AS c FROM sf_guest_enquiries WHERE guest_type <> 'contract' AND status IN ('New','Assigned','In Progress','Responded','Assessment','Quoted','Open','Pending')`);
          const prospectExt: any = await neonSql(`SELECT COUNT(*)::int AS c FROM sf_enquiries WHERE status IN ('New','Assigned','In Progress','Responded','Assessment','Quoted','Open','Pending')`);
          const prospectOpen = Number((prospectGuest[0] && prospectGuest[0].c) || 0) + Number((prospectExt[0] && prospectExt[0].c) || 0);
          const paidInv = invoices.filter((i: any) => i.status === 'Paid');
          const toDaysOpen = (e: any) => Math.floor((Date.now() - new Date(e.created_at).getTime()) / 86400000);
          const briefing = {
            generated_at: new Date().toISOString(),
            prospect_open_count: prospectOpen,
            unresolved_count: unresolved.length,
            unresolved_overdue_5days: overdue5.length,
            overdue_items: overdue5.map((e: any) => ({ wo: e.wo_number, customer: e.customer_name, request: e.request, days_open: toDaysOpen(e) })),
            unresolved_items: unresolved.slice(0, 20).map((e: any) => ({ wo: e.wo_number, customer: e.customer_name, request: e.request, status: e.status, days_open: toDaysOpen(e), overdue_5days: Date.now() - new Date(e.created_at).getTime() > 5 * 24 * 60 * 60 * 1000 })),
            resolved_count: resolved.length,
            resolved_items: resolved.slice(0, 10).map((e: any) => ({ wo: e.wo_number, customer: e.customer_name, request: e.request, resolved_at: e.resolved_at, created_at: e.created_at })),
            invoices_sent: sentInv.length,
            invoices_pending_payment: pendingInv.length,
            invoices_pending_items: pendingInv.slice(0, 20).map((i: any) => ({ invoice_number: i.invoice_number, customer_name: i.customer_name, total: Number(i.total || 0), status: i.status, created_at: i.created_at })),
            invoices_paid_count: paidInv.length,
            invoices_paid_items: paidInv.slice(0, 20).map((i: any) => ({ invoice_number: i.invoice_number, customer_name: i.customer_name, total: Number(i.total || 0), status: i.status, paid_at: i.paid_at, created_at: i.created_at })),
            total_paid: paidInv.reduce((sum: number, i: any) => sum + Number(i.total || 0), 0),
            total_outstanding: pendingInv.reduce((sum: number, i: any) => sum + Number(i.total || 0), 0),
          };
          try { await pushSlaWarnings(); } catch {}
          res.status(200).json({ ok: true, briefing });
          return;
        } catch (err: any) {
          res.status(500).json({ error: err.message || 'Briefing failed' });
          return;
        }
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }
    // ========== DATA ROUTES ==========
    if (path.match(/^\/api\/([a-z_]+)(?:\/([a-f0-9-]+))?(?:\/(takeover|reply))?$/)) {
      const match = path.match(/^\/api\/([a-z_]+)(?:\/([a-f0-9-]+))?(?:\/(takeover|reply))?$/);
      const entity = match[1];
      const id = match[2];
      const action = match[3];

      const validEntities = ['enquiries', 'quotes', 'services', 'customers', 'equipment', 'review_campaigns', 'contract_companies', 'contract_branches', 'guest_enquiries', 'catalog_items', 'invoices', 'invoice_items'];
      if (!validEntities.includes(entity)) {
        res.status(404).json({ error: 'Unknown entity' });
        return;
      }

      // Simple auth check
      const authHeader = req.headers.authorization || '';
      const token = authHeader.replace('Bearer ', '');
      if (!token && req.method !== 'OPTIONS') {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const tableName = `sf_${entity}`;

      if (req.method === 'GET' && !id) {
        const rows: any = await neonSql(`SELECT * FROM ${tableName} ORDER BY created_at DESC`);
        res.status(200).json({ ok: true, data: rows });
        return;
      }

      if (req.method === 'GET' && id) {
        const [row]: any = await neonSql(`SELECT * FROM ${tableName} WHERE id = $1`, [id]);
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }

      if (req.method === 'POST' && !id) {
        const body = req.body || {};
        const columns = Object.keys(body);
        const values = Object.values(body);
        const paramPlaceholders = values.map((_, i) => `$${i + 1}`).join(',');
        const colList = columns.join(',');
        const [row]: any = await neonSql(
          `INSERT INTO ${tableName} (${colList}) VALUES (${paramPlaceholders}) RETURNING *`,
          values
        );
        res.status(201).json({ ok: true, data: row });
        return;
      }

      if (req.method === 'PUT' && id) {
        const body = req.body || {};
        const setClause = Object.keys(body).map((k, i) => `${k} = $${i + 1}`).join(', ');
        const values = Object.values(body);
        const [row]: any = await neonSql(
          `UPDATE ${tableName} SET ${setClause} WHERE id = $${values.length + 1} RETURNING *`,
          [...values, id]
        );
        if (!row) { res.status(404).json({ error: 'Not found' }); return; }
        res.status(200).json({ ok: true, data: row });
        return;
      }

      if (req.method === 'DELETE' && id) {
        await neonSql(`DELETE FROM ${tableName} WHERE id = $1`, [id]);
        res.status(200).json({ ok: true });
        return;
      }

      // Takeover
      if (req.method === 'POST' && entity === 'enquiries' && id && action === 'takeover') {
        await neonSql(`UPDATE sf_enquiries SET response_mode = 'Human', status = 'Responded', response_by = NOW() WHERE id = $1`, [id]);
        await neonSql(
          `INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'staff','Staff','Human takeover — AI fallback paused.',FALSE)`,
          [id]
        );
        res.status(200).json({ ok: true, message: 'Takeover recorded' });
        return;
      }

      // Reply
      if (req.method === 'POST' && entity === 'enquiries' && id && action === 'reply') {
        const body = req.body || {};
        const { message } = body;
        const [enquiryRow]: any = await neonSql(`SELECT * FROM sf_enquiries WHERE id = $1`, [id]);
        await neonSql(`UPDATE sf_enquiries SET response_mode = 'Human', status = 'Responded' WHERE id = $1`, [id]);
        await neonSql(
          `INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'staff','Staff',$2,FALSE)`,
          [id, message || 'No message provided']
        );
        if (enquiryRow && message) {
          await queueOutboundMail(enquiryRow, 'human', `Re: your SIAMS RB enquiry`, String(message));
        }
        res.status(200).json({ ok: true, message: 'Reply recorded' });
        return;
      }

      res.status(404).json({ error: 'Not found' });
      return;
    }

    res.status(404).json({ error: 'Not found' });
  } catch (err: any) {
    console.error('API error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
