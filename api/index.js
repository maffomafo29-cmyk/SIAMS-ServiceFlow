// Single entry point for all API routes — uses only built-in Node.js modules
// to avoid Vercel serverless function bundling issues with npm packages.
// Database access via Neon HTTP API using fetch (built-in).
import crypto from 'crypto';
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'dev-secret-change-me';
const DATABASE_URL = process.env.DATABASE_URL || '';
// Parse Neon connection string for HTTP API
let neonApiUrl = '';
let neonApiKey = '';
if (DATABASE_URL) {
    // postgresql://user:password@host:port/database?options
    const match = DATABASE_URL.match(/postgresql:\/\/([^:]+):([^@]+)@([^:/]+):(\d+)\/([^?]+)/);
    if (match) {
        const [, user, password, host, port, database] = match;
        neonApiUrl = `https://${host}/v1/sql/${database}`;
        neonApiKey = Buffer.from(`${user}:${password}`).toString('base64');
    }
}
async function neonSql(sqlText, params = []) {
    if (!neonApiUrl)
        return { error: 'DATABASE_URL not configured' };
    try {
        const res = await fetch(neonApiUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Basic ${neonApiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ sql: sqlText, params }),
        });
        if (!res.ok)
            return { error: `Neon API error: ${res.status}` };
        return res.json();
    }
    catch (err) {
        return { error: err.message || 'Database error' };
    }
}
async function runMigrations() {
    await neonSql(`
    CREATE TABLE IF NOT EXISTS sf_users (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'operations',
      full_name TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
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
            await neonSql(`INSERT INTO sf_catalog_items (category, name, code, unit, unit_price, active) VALUES ($1,$2,$3,$4,$5,TRUE)`, [item.category, item.name, item.code, item.unit, item.unit_price]);
        }
    }
    await seedContractClients();
}
function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64);
    return `${salt}:${hash.toString('hex')}`;
}
function verifyPassword(password, stored) {
    const [salt, hash] = stored.split(':');
    if (!salt || !hash)
        return false;
    const verifyHash = crypto.scryptSync(password, salt, 64);
    return verifyHash.toString('hex') === hash;
}
function generateToken() {
    return crypto.randomBytes(32).toString('hex');
}
async function generateWONumber() {
    const now = new Date();
    const yyyy = now.getFullYear();
    // Retry up to 8 times to guarantee uniqueness against the UNIQUE constraint
    for (let attempt = 0; attempt < 8; attempt++) {
        const xxxx = Math.floor(Math.random() * 9000) + 1000;
        const candidate = `WO-${yyyy}-${xxxx}`;
        const existing = await neonSql(`SELECT 1 FROM sf_guest_enquiries WHERE wo_number = $1`, [candidate]);
        if (existing.length === 0)
            return candidate;
    }
    // Fallback: timestamp-based suffix guarantees uniqueness
    return `WO-${yyyy}-${Date.now().toString().slice(-6)}`;
}
async function seedContractClients() {
    // Pre-seed contracted client companies & branches (idempotent)
    const shoprite = await neonSql(`SELECT id FROM sf_contract_companies WHERE name = 'Zambia Retail Cold-Chain (Sample)' LIMIT 1`);
    let shopriteId = shoprite.length > 0 ? shoprite[0].id : null;
    if (!shopriteId) {
        const [row] = await neonSql(`INSERT INTO sf_contract_companies (name, site, address) VALUES ('Zambia Retail Cold-Chain (Sample)', 'Lusaka', 'Manda Hill, Lusaka') RETURNING id`);
        shopriteId = row.id;
    }
    const absa = await neonSql(`SELECT id FROM sf_contract_companies WHERE name = 'Lusaka Commercial Complex (Sample)' LIMIT 1`);
    let absaId = absa.length > 0 ? absa[0].id : null;
    if (!absaId) {
        const [row] = await neonSql(`INSERT INTO sf_contract_companies (name, site, address) VALUES ('Lusaka Commercial Complex (Sample)', 'Lusaka', 'Cairo Road, Lusaka') RETURNING id`);
        absaId = row.id;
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
const COLUMN_WHITELISTS = {
    sf_contract_companies: ['name', 'site', 'address', 'logo', 'active'],
    sf_contract_branches: ['company_id', 'name', 'address', 'contact_person', 'phone', 'email', 'active'],
    sf_guest_enquiries: ['customer_name', 'contact', 'site', 'request', 'source', 'status', 'guest_type', 'company_id', 'branch_id', 'technician', 'resolution_notes', 'response_by'],
};
function safeSetClause(entity, body) {
    const allowed = COLUMN_WHITELISTS[entity] || [];
    const keys = Object.keys(body).filter((k) => allowed.includes(k) && body[k] !== undefined);
    if (keys.length === 0)
        return null;
    const setClause = keys.map((k, i) => `${k} = $${i + 1}`).join(', ');
    const values = keys.map((k) => body[k]);
    return { setClause, values };
}
function checkSecret(req) {
    const header = req.headers['x-webhook-secret'] || '';
    const query = new URL(req.url || '', `http://localhost`).searchParams.get('secret') || '';
    return header === WEBHOOK_SECRET || query === WEBHOOK_SECRET;
}
export default async function handler(req, res) {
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
        // ========== AUTH ROUTES ==========
        if (path.startsWith('/api/auth')) {
            const subPath = path.replace('/api/auth', '');
            if (req.method === 'POST' && subPath === '/bootstrap') {
                const rows = await neonSql(`SELECT id FROM sf_users LIMIT 1`);
                if (rows.length > 0) {
                    res.status(400).json({ error: 'Users already exist' });
                    return;
                }
                const adminEmail = 'admin@siams.co.zm';
                const adminPassword = 'ServiceFlow2026!';
                const adminFullName = 'SIAMS RB Administrator';
                const passwordHash = hashPassword(adminPassword);
                const [user] = await neonSql(`INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1, $2, $3, $4) RETURNING id, email, role, full_name`, [adminEmail, passwordHash, 'administrator', adminFullName]);
                const marketingPassword = hashPassword('Marketing2026!');
                const [marketing] = await neonSql(`INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1, $2, $3, $4) RETURNING id, email, role, full_name`, ['marketing@siams.co.zm', marketingPassword, 'operations', 'Marketing Executive']);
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
                const { email, password } = body;
                if (!email || !password) {
                    res.status(400).json({ error: 'Email and password required' });
                    return;
                }
                const userResult = await neonSql(`SELECT * FROM sf_users WHERE email = $1`, [email]);
                if (userResult?.error) {
                    res.status(500).json({ ok: false, error: userResult.error });
                    return;
                }
                const user = userResult[0];
                if (!user) {
                    res.status(401).json({ error: 'Invalid credentials' });
                    return;
                }
                if (!verifyPassword(password, user.password_hash)) {
                    res.status(401).json({ error: 'Invalid credentials' });
                    return;
                }
                const token = generateToken();
                const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
                await neonSql(`INSERT INTO sf_sessions (user_id, token, expires_at) VALUES ($1, $2, $3)`, [user.id, token, expiresAt]);
                res.status(200).json({
                    ok: true, token,
                    user: { id: user.id, email: user.email, role: user.role, full_name: user.full_name },
                    expires_at,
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
                const [existing] = await neonSql(`SELECT id FROM sf_users WHERE email = $1`, [email]);
                if (existing) {
                    res.status(409).json({ error: 'Account already exists for this email' });
                    return;
                }
                const passwordHash = hashPassword(password);
                const [user] = await neonSql(`INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1, $2, 'client', $3) RETURNING id, email, role, full_name`, [email, passwordHash, full_name || null]);
                res.status(201).json({
                    ok: true,
                    user: { id: user.id, email: user.email, role: user.role, full_name: user.full_name },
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
                const [session] = await neonSql(`SELECT s.*, u.email, u.role, u.full_name, u.id as user_id FROM sf_sessions s JOIN sf_users u ON u.id = s.user_id WHERE s.token = $1 AND s.expires_at > NOW()`, [token]);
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
        // ========== WEBHOOK ROUTES ==========
        if (path.startsWith('/api/webhooks')) {
            const subPath = path.replace('/api/webhooks', '');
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
                    const existing = await neonSql(`SELECT id FROM sf_enquiries WHERE external_id = $1 LIMIT 1`, [externalId]);
                    if (existing.length > 0) {
                        res.status(200).json({ ok: true, duplicate: true, enquiry: existing[0] });
                        return;
                    }
                }
                const responseBy = new Date(Date.now() + 5 * 60 * 1000).toISOString();
                const [enquiry] = await neonSql(`INSERT INTO sf_enquiries (external_id, source, customer, contact, site, request, status, response_mode, response_by, metadata) VALUES ($1,$2,$3,$4,$5,$6,'New',NULL,$7,$8) RETURNING *`, [externalId || null, source || 'Website', customer, contact, site || '—', request, responseBy, JSON.stringify(metadata || {})]);
                await neonSql(`INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'customer',$2,$3,FALSE)`, [enquiry.id, customer || 'Unknown', request]);
                res.status(201).json({ ok: true, enquiry });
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
                const [enquiry] = await neonSql(`SELECT * FROM sf_enquiries WHERE id = $1 FOR UPDATE`, [enquiryId]);
                if (!enquiry) {
                    res.status(404).json({ error: 'Enquiry not found' });
                    return;
                }
                if (enquiry.response_mode === 'Human' || enquiry.status !== 'New') {
                    res.status(200).json({ ok: true, shouldSendAi: false, reason: 'human_active', enquiry });
                    return;
                }
                await neonSql(`UPDATE sf_enquiries SET status = 'Responded', response_mode = 'Automatic' WHERE id = $1`, [enquiryId]);
                await neonSql(`INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'system','SIAMS RB Auto-Response','Thank you for contacting SIAMS RB Engineering & Refrigeration. We have received your enquiry and will respond shortly.',TRUE)`, [enquiryId]);
                const suggestedReply = `Thank you for contacting SIAMS RB Engineering & Refrigeration regarding "${enquiry.request}". We have received your enquiry at our ${enquiry.site} site and will assess it shortly. Our team will be in touch via ${enquiry.contact}.`;
                res.status(200).json({ ok: true, shouldSendAi: true, enquiry, suggestedReply });
                return;
            }
            res.status(404).json({ error: 'Not found' });
            return;
        }
        // ========== CONTRACT COMPANIES ROUTES ==========
        if (path === '/api/contract_companies' || path === '/api/contract_companies/') {
            if (req.method === 'GET') {
                const rows = await neonSql(`SELECT * FROM sf_contract_companies ORDER BY name ASC`);
                res.status(200).json({ ok: true, data: rows });
                return;
            }
            if (req.method === 'POST') {
                const body = req.body || {};
                const { name, site, address, logo, active } = body;
                if (!name) {
                    res.status(400).json({ error: 'Company name required' });
                    return;
                }
                const [row] = await neonSql(`INSERT INTO sf_contract_companies (name, site, address, logo, active) VALUES ($1,$2,$3,$4,$5) RETURNING *`, [name, site || null, address || null, logo || null, active !== false]);
                res.status(201).json({ ok: true, data: row });
                return;
            }
            res.status(405).json({ error: 'Method not allowed' });
            return;
        }
        if (path.match(/^\/api\/contract_companies\/([a-f0-9-]+)$/)) {
            const id = path.match(/^\/api\/contract_companies\/([a-f0-9-]+)$/)[1];
            if (req.method === 'GET') {
                const [row] = await neonSql(`SELECT * FROM sf_contract_companies WHERE id = $1`, [id]);
                if (!row) {
                    res.status(404).json({ error: 'Not found' });
                    return;
                }
                res.status(200).json({ ok: true, data: row });
                return;
            }
            if (req.method === 'PUT') {
                const body = req.body || {};
                const sc = safeSetClause('sf_contract_companies', body);
                if (!sc) {
                    res.status(400).json({ error: 'No valid fields to update' });
                    return;
                }
                const [row] = await neonSql(`UPDATE sf_contract_companies SET ${sc.setClause} WHERE id = $${sc.values.length + 1} RETURNING *`, [...sc.values, id]);
                if (!row) {
                    res.status(404).json({ error: 'Not found' });
                    return;
                }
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
                const params = [];
                if (companyId) {
                    sql += ` WHERE company_id = $1`;
                    params.push(companyId);
                }
                sql += ` ORDER BY name ASC`;
                const rowsResult = await neonSql(sql, params);
                if (rowsResult?.error) {
                    res.status(500).json({ ok: false, error: rowsResult.error });
                    return;
                }
                res.status(200).json({ ok: true, data: rowsResult });
                return;
            }
            if (req.method === 'POST') {
                const body = req.body || {};
                const { company_id, name, address, contact_person, phone, email, active } = body;
                if (!company_id || !name) {
                    res.status(400).json({ error: 'Company and branch name required' });
                    return;
                }
                const [row] = await neonSql(`INSERT INTO sf_contract_branches (company_id, name, address, contact_person, phone, email, active) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [company_id, name, address || null, contact_person || null, phone || null, email || null, active !== false]);
                res.status(201).json({ ok: true, data: row });
                return;
            }
            res.status(405).json({ error: 'Method not allowed' });
            return;
        }
        if (path.match(/^\/api\/contract_branches\/([a-f0-9-]+)$/)) {
            const id = path.match(/^\/api\/contract_branches\/([a-f0-9-]+)$/)[1];
            if (req.method === 'GET') {
                const [row] = await neonSql(`SELECT * FROM sf_contract_branches WHERE id = $1`, [id]);
                if (!row) {
                    res.status(404).json({ error: 'Not found' });
                    return;
                }
                res.status(200).json({ ok: true, data: row });
                return;
            }
            if (req.method === 'PUT') {
                const body = req.body || {};
                const sc = safeSetClause('sf_contract_branches', body);
                if (!sc) {
                    res.status(400).json({ error: 'No valid fields to update' });
                    return;
                }
                const [row] = await neonSql(`UPDATE sf_contract_branches SET ${sc.setClause} WHERE id = $${sc.values.length + 1} RETURNING *`, [...sc.values, id]);
                if (!row) {
                    res.status(404).json({ error: 'Not found' });
                    return;
                }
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
        // ========== GUEST ENQUIRIES ROUTES ==========
        if (path === '/api/guest_enquiries' || path === '/api/guest_enquiries/') {
            if (req.method === 'GET') {
                const status = new URL(req.url || '', `http://localhost`).searchParams.get('status');
                let sql = `SELECT * FROM sf_guest_enquiries`;
                const params = [];
                if (status) {
                    sql += ` WHERE status = $1`;
                    params.push(status);
                }
                sql += ` ORDER BY created_at DESC`;
                const rowsResult = await neonSql(sql, params);
                if (rowsResult?.error) {
                    res.status(500).json({ ok: false, error: rowsResult.error });
                    return;
                }
                res.status(200).json({ ok: true, data: rowsResult });
                return;
            }
            if (req.method === 'POST') {
                const body = req.body || {};
                const { wo_number, customer_name, contact, site, request, source, guest_type, company_id, branch_id, createAccount, accountPassword } = body;
                if (!customer_name || !contact || !site || !request) {
                    res.status(400).json({ error: 'Missing required fields' });
                    return;
                }
                // Optional account creation
                if (createAccount && accountPassword) {
                    const existingResult = await neonSql(`SELECT id FROM sf_users WHERE email = $1`, [contact]);
                    if (existingResult?.error) {
                        res.status(500).json({ ok: false, error: existingResult.error });
                        return;
                    }
                    const existing = existingResult[0];
                    if (!existing) {
                        const passwordHash = hashPassword(accountPassword);
                        const insertResult = await neonSql(`INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1, $2, 'client', $3) RETURNING id, email`, [contact, passwordHash, customer_name || null]);
                        if (insertResult?.error) {
                            res.status(500).json({ ok: false, error: insertResult.error });
                            return;
                        }
                    }
                }
                const wonum = wo_number || (await generateWONumber());
                const responseBy = new Date(Date.now() + 5 * 60 * 1000).toISOString();
                const insertResult = await neonSql(`INSERT INTO sf_guest_enquiries (wo_number, customer_name, contact, site, request, source, status, guest_type, company_id, branch_id, response_by) VALUES ($1,$2,$3,$4,$5,$6,'New',$7,$8,$9,$10) RETURNING *`, [wonum, customer_name, contact, site, request, source || 'Front Door', guest_type || 'guest', company_id || null, branch_id || null, responseBy]);
                if (insertResult?.error) {
                    res.status(500).json({ ok: false, error: insertResult.error });
                    return;
                }
                const [row] = insertResult;
                res.status(201).json({ ok: true, data: row });
                return;
            }
            res.status(405).json({ error: 'Method not allowed' });
            return;
        }
        if (path.match(/^\/api\/guest_enquiries\/([a-f0-9-]+)$/)) {
            const id = path.match(/^\/api\/guest_enquiries\/([a-f0-9-]+)$/)[1];
            if (req.method === 'GET') {
                const [row] = await neonSql(`SELECT * FROM sf_guest_enquiries WHERE id = $1`, [id]);
                if (!row) {
                    res.status(404).json({ error: 'Not found' });
                    return;
                }
                res.status(200).json({ ok: true, data: row });
                return;
            }
            if (req.method === 'PUT') {
                const body = req.body || {};
                const sc = safeSetClause('sf_guest_enquiries', body);
                if (!sc) {
                    res.status(400).json({ error: 'No valid fields to update' });
                    return;
                }
                const [row] = await neonSql(`UPDATE sf_guest_enquiries SET ${sc.setClause} WHERE id = $${sc.values.length + 1} RETURNING *`, [...sc.values, id]);
                if (!row) {
                    res.status(404).json({ error: 'Not found' });
                    return;
                }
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
                await neonSql(`UPDATE sf_guest_enquiries SET status = 'Resolved', technician = COALESCE($1, technician), resolution_notes = COALESCE($2, resolution_notes), resolved_at = NOW() WHERE id = $3 RETURNING *`, [technician || null, resolution_notes || null, id]);
                const [row] = await neonSql(`SELECT * FROM sf_guest_enquiries WHERE id = $1`, [id]);
                res.status(200).json({ ok: true, data: row });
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
                const [row] = await neonSql(`INSERT INTO sf_guest_enquiries (wo_number, customer_name, contact, site, request, source, status, guest_type, company_id, branch_id, response_by) VALUES ($1,$2,$3,$4,$5,$6,'New','contract',$7,$8,$9) RETURNING *`, [wonum, reporter || 'Contract Client', contact || '', branch || '', (equipment || '') + ' — ' + (fault || ''), 'Contract Portal', company || null, branch || null, responseBy]);
                await neonSql(`INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'customer',$2,$3,FALSE)`, [row.id, reporter || 'Contract Client', (equipment || '') + ' — ' + (fault || '')]);
                res.status(201).json({ ok: true, wo_number: wonum, data: row });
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
                const existing = await neonSql(`SELECT * FROM sf_guest_enquiries WHERE branch_id = $1 AND status IN ('New','Assigned','In Progress') AND request ILIKE $2 ORDER BY created_at DESC LIMIT 1`, [branch_id, keyword]);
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
        // ========== DATA ROUTES ==========
        if (path.startsWith('/api/data')) {
            const parts = path.replace('/api/data', '').split('/').filter(Boolean);
            const entity = parts[0];
            const id = parts[1];
            const action = parts[2];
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
                    if (!category || !name) {
                        res.status(400).json({ error: 'Category and name required' });
                        return;
                    }
                    const [row] = await neonSql(`INSERT INTO sf_catalog_items (category, name, code, unit, unit_price, active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, [category, name, code || null, unit || 'each', unit_price || 0, active !== false]);
                    res.status(201).json({ ok: true, data: row });
                    return;
                }
                res.status(405).json({ error: 'Method not allowed' });
                return;
            }
            if (path.match(/^\/api\/catalog_items\/([a-f0-9-]+)$/)) {
                const id = path.match(/^\/api\/catalog_items\/([a-f0-9-]+)$/)[1];
                if (req.method === 'GET') {
                    const [row] = await neonSql(`SELECT * FROM sf_catalog_items WHERE id = $1`, [id]);
                    if (!row) {
                        res.status(404).json({ error: 'Not found' });
                        return;
                    }
                    res.status(200).json({ ok: true, data: row });
                    return;
                }
                if (req.method === 'PUT') {
                    const body = req.body || {};
                    const sc = safeSetClause('sf_catalog_items', body);
                    if (!sc) {
                        res.status(400).json({ error: 'No valid fields to update' });
                        return;
                    }
                    const [row] = await neonSql(`UPDATE sf_catalog_items SET ${sc.setClause} WHERE id = $${sc.values.length + 1} RETURNING *`, [...sc.values, id]);
                    if (!row) {
                        res.status(404).json({ error: 'Not found' });
                        return;
                    }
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
            // ========== INVOICES ROUTES ==========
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
                    const rows = await neonSql(sql, params);
                    res.status(200).json({ ok: true, data: rows });
                    return;
                }
                if (req.method === 'POST') {
                    const body = req.body || {};
                    const { invoice_number, guest_enquiry_id, customer_name, customer_contact, site, wo_number, status, subtotal, vat, total, currency, notes } = body;
                    if (!invoice_number || !customer_name) {
                        res.status(400).json({ error: 'Invoice number and customer name required' });
                        return;
                    }
                    const [row] = await neonSql(`INSERT INTO sf_invoices (invoice_number, guest_enquiry_id, customer_name, customer_contact, site, wo_number, status, subtotal, vat, total, currency, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`, [invoice_number, guest_enquiry_id || null, customer_name, customer_contact || null, site || null, wo_number || null, status || 'Draft', subtotal || 0, vat || 0, total || 0, currency || 'ZMW', notes || null]);
                    res.status(201).json({ ok: true, data: row });
                    return;
                }
                res.status(405).json({ error: 'Method not allowed' });
                return;
            }
            if (path.match(/^\/api\/invoices\/([a-f0-9-]+)$/)) {
                const id = path.match(/^\/api\/invoices\/([a-f0-9-]+)$/)[1];
                if (req.method === 'GET') {
                    const [row] = await neonSql(`SELECT * FROM sf_invoices WHERE id = $1`, [id]);
                    if (!row) {
                        res.status(404).json({ error: 'Not found' });
                        return;
                    }
                    res.status(200).json({ ok: true, data: row });
                    return;
                }
                if (req.method === 'PUT') {
                    const body = req.body || {};
                    const sc = safeSetClause('sf_invoices', body);
                    if (!sc) {
                        res.status(400).json({ error: 'No valid fields to update' });
                        return;
                    }
                    const [row] = await neonSql(`UPDATE sf_invoices SET ${sc.setClause}, updated_at = NOW() WHERE id = $${sc.values.length + 1} RETURNING *`, [...sc.values, id]);
                    if (!row) {
                        res.status(404).json({ error: 'Not found' });
                        return;
                    }
                    res.status(200).json({ ok: true, data: row });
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
                    if (!invoice_id || !description) {
                        res.status(400).json({ error: 'Invoice and description required' });
                        return;
                    }
                    const [row] = await neonSql(`INSERT INTO sf_invoice_items (invoice_id, catalog_item_id, description, category, unit, quantity, unit_price, line_total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [invoice_id, catalog_item_id || null, description, category || null, unit || 'each', quantity || 1, unit_price || 0, line_total || 0]);
                    res.status(201).json({ ok: true, data: row });
                    return;
                }
                res.status(405).json({ error: 'Method not allowed' });
                return;
            }
            if (path.match(/^\/api\/invoice_items\/([a-f0-9-]+)$/)) {
                const id = path.match(/^\/api\/invoice_items\/([a-f0-9-]+)$/)[1];
                if (req.method === 'GET') {
                    const [row] = await neonSql(`SELECT * FROM sf_invoice_items WHERE id = $1`, [id]);
                    if (!row) {
                        res.status(404).json({ error: 'Not found' });
                        return;
                    }
                    res.status(200).json({ ok: true, data: row });
                    return;
                }
                if (req.method === 'PUT') {
                    const body = req.body || {};
                    const sc = safeSetClause('sf_invoice_items', body);
                    if (!sc) {
                        res.status(400).json({ error: 'No valid fields to update' });
                        return;
                    }
                    const [row] = await neonSql(`UPDATE sf_invoice_items SET ${sc.setClause} WHERE id = $${sc.values.length + 1} RETURNING *`, [...sc.values, id]);
                    if (!row) {
                        res.status(404).json({ error: 'Not found' });
                        return;
                    }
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
                        const unresolved = await neonSql(`SELECT * FROM sf_guest_enquiries WHERE status IN ('New','Assigned','In Progress','Responded','Assessment','Quoted') ORDER BY created_at ASC`);
                        const resolved = await neonSql(`SELECT * FROM sf_guest_enquiries WHERE status = 'Resolved' ORDER BY resolved_at DESC`);
                        const invoices = await neonSql(`SELECT * FROM sf_invoices ORDER BY created_at DESC`);
                        const overdue5 = unresolved.filter((e) => e.created_at && Date.now() - new Date(e.created_at).getTime() > 5 * 24 * 60 * 60 * 1000);
                        const sentInv = invoices.filter((i) => i.status === 'Sent');
                        const pendingInv = invoices.filter((i) => i.status === 'Pending Payment');
                        const briefing = {
                            generated_at: new Date().toISOString(),
                            unresolved_count: unresolved.length,
                            unresolved_overdue_5days: overdue5.length,
                            overdue_items: overdue5.map((e) => ({ wo: e.wo_number, customer: e.customer_name, request: e.request, days_open: Math.floor((Date.now() - new Date(e.created_at).getTime()) / 86400000) })),
                            resolved_count: resolved.length,
                            invoices_sent: sentInv.length,
                            invoices_pending_payment: pendingInv.length,
                            total_outstanding: pendingInv.reduce((sum, i) => sum + Number(i.total || 0), 0),
                        };
                        res.status(200).json({ ok: true, briefing });
                        return;
                    }
                    catch (err) {
                        res.status(500).json({ error: err.message || 'Briefing failed' });
                        return;
                    }
                }
                res.status(405).json({ error: 'Method not allowed' });
                return;
            }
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
                const rows = await neonSql(`SELECT * FROM ${tableName} ORDER BY created_at DESC`);
                res.status(200).json({ ok: true, data: rows });
                return;
            }
            if (req.method === 'GET' && id) {
                const [row] = await neonSql(`SELECT * FROM ${tableName} WHERE id = $1`, [id]);
                if (!row) {
                    res.status(404).json({ error: 'Not found' });
                    return;
                }
                res.status(200).json({ ok: true, data: row });
                return;
            }
            if (req.method === 'POST' && !id) {
                const body = req.body || {};
                const columns = Object.keys(body);
                const values = Object.values(body);
                const paramPlaceholders = values.map((_, i) => `$${i + 1}`).join(',');
                const colList = columns.join(',');
                const [row] = await neonSql(`INSERT INTO ${tableName} (${colList}) VALUES (${paramPlaceholders}) RETURNING *`, values);
                res.status(201).json({ ok: true, data: row });
                return;
            }
            if (req.method === 'PUT' && id) {
                const body = req.body || {};
                const setClause = Object.keys(body).map((k, i) => `${k} = $${i + 1}`).join(', ');
                const values = Object.values(body);
                const [row] = await neonSql(`UPDATE ${tableName} SET ${setClause} WHERE id = $${values.length + 1} RETURNING *`, [...values, id]);
                if (!row) {
                    res.status(404).json({ error: 'Not found' });
                    return;
                }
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
                await neonSql(`INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'staff','Staff','Human takeover — AI fallback paused.',FALSE)`, [id]);
                res.status(200).json({ ok: true, message: 'Takeover recorded' });
                return;
            }
            // Reply
            if (req.method === 'POST' && entity === 'enquiries' && id && action === 'reply') {
                const body = req.body || {};
                const { message } = body;
                await neonSql(`UPDATE sf_enquiries SET response_mode = 'Human', status = 'Responded' WHERE id = $1`, [id]);
                await neonSql(`INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'staff','Staff',$2,FALSE)`, [id, message || 'No message provided']);
                res.status(200).json({ ok: true, message: 'Reply recorded' });
                return;
            }
            res.status(404).json({ error: 'Not found' });
            return;
        }
        res.status(404).json({ error: 'Not found' });
    }
    catch (err) {
        console.error('API error:', err);
        res.status(500).json({ error: err.message || 'Internal server error' });
    }
}
