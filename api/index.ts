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

async function neonSql(sqlText: string, params: any[] = []): Promise<any> {
  if (!neonApiUrl) throw new Error('DATABASE_URL not configured');
  const res = await fetch(neonApiUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${neonApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql: sqlText, params }),
  });
  if (!res.ok) throw new Error(`Neon API error: ${res.status}`);
  return res.json();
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

function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function checkSecret(req: any): boolean {
  const header = req.headers['x-webhook-secret'] || '';
  const query = new URL(req.url || '', `http://localhost`).searchParams.get('secret') || '';
  return header === WEBHOOK_SECRET || query === WEBHOOK_SECRET;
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
        const [user]: any = await neonSql(
          `INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1, $2, $3, $4) RETURNING id, email, role, full_name`,
          [adminEmail, passwordHash, 'administrator', adminFullName]
        );
        const marketingPassword = hashPassword('Marketing2026!');
        const [marketing]: any = await neonSql(
          `INSERT INTO sf_users (email, password_hash, role, full_name) VALUES ($1, $2, $3, $4) RETURNING id, email, role, full_name`,
          ['marketing@siams.co.zm', marketingPassword, 'operations', 'Marketing Executive']
        );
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
        const [user]: any = await neonSql(`SELECT * FROM sf_users WHERE email = $1`, [email]);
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
        await neonSql(
          `INSERT INTO sf_sessions (user_id, token, expires_at) VALUES ($1, $2, $3)`,
          [user.id, token, expiresAt]
        );
        res.status(200).json({
          ok: true, token,
          user: { id: user.id, email: user.email, role: user.role, full_name: user.full_name },
          expires_at,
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
          const existing: any = await neonSql(`SELECT id FROM sf_enquiries WHERE external_id = $1 LIMIT 1`, [externalId]);
          if (existing.length > 0) {
            res.status(200).json({ ok: true, duplicate: true, enquiry: existing[0] });
            return;
          }
        }
        const responseBy = new Date(Date.now() + 5 * 60 * 1000).toISOString();
        const [enquiry]: any = await neonSql(
          `INSERT INTO sf_enquiries (external_id, source, customer, contact, site, request, status, response_mode, response_by, metadata) VALUES ($1,$2,$3,$4,$5,$6,'New',NULL,$7,$8) RETURNING *`,
          [externalId || null, source || 'Website', customer, contact, site || '—', request, responseBy, JSON.stringify(metadata || {})]
        );
        await neonSql(
          `INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'customer',$2,$3,FALSE)`,
          [enquiry.id, customer || 'Unknown', request]
        );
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
        res.status(200).json({ ok: true, shouldSendAi: true, enquiry, suggestedReply });
        return;
      }

      res.status(404).json({ error: 'Not found' });
      return;
    }

    // ========== DATA ROUTES ==========
    if (path.startsWith('/api/data')) {
      const parts = path.replace('/api/data', '').split('/').filter(Boolean);
      const entity = parts[0];
      const id = parts[1];
      const action = parts[2];
      const validEntities = ['enquiries', 'quotes', 'services', 'customers', 'equipment', 'review_campaigns'];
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
        await neonSql(`UPDATE sf_enquiries SET response_mode = 'Human', status = 'Responded' WHERE id = $1`, [id]);
        await neonSql(
          `INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai) VALUES ($1,'staff','Staff',$2,FALSE)`,
          [id, message || 'No message provided']
        );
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
