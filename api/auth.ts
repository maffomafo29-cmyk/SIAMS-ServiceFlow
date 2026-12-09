import { neon } from '@neondatabase/serverless';
import { runMigrations, getSql, isDbReady, getDbError } from './_db';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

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

export default async function handler(req: any, res: any) {
  // Ensure migrations run
  await runMigrations();
  const sql = getSql();

  if (!sql) {
    res.status(503).json({ error: 'Database not configured', detail: getDbError() });
    return;
  }

  const { method } = req;
  const url = new URL(req.url || '', `http://localhost`);
  const path = url.pathname.replace('/api/auth', '');

  // CORS preflight
  if (method === 'OPTIONS') {
    res.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    });
    res.end();
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');

  try {
    // Bootstrap: create default admin if no users exist
    if (method === 'POST' && path === '/bootstrap') {
      const { body } = req;
      const { email, password, fullName } = body || {};

      const existing = await sql`SELECT id FROM sf_users LIMIT 1`;
      if (existing.length > 0) {
        res.status(400).json({ error: 'Users already exist' });
        return;
      }

      const adminEmail = email || 'admin@siams.co.zm';
      const adminPassword = password || 'ServiceFlow2026!';
      const adminFullName = fullName || 'SIAMS RB Administrator';
      const passwordHash = hashPassword(adminPassword);

      const [user] = await sql`
        INSERT INTO sf_users (email, password_hash, role, full_name)
        VALUES (${adminEmail}, ${passwordHash}, 'administrator', ${adminFullName})
        RETURNING id, email, role, full_name
      `;

      // Also create a Marketing Executive
      const marketingPassword = hashPassword('Marketing2026!');
      const [marketing] = await sql`
        INSERT INTO sf_users (email, password_hash, role, full_name)
        VALUES ('marketing@siams.co.zm', ${marketingPassword}, 'operations', 'Marketing Executive')
        RETURNING id, email, role, full_name
      `;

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

    // Login
    if (method === 'POST' && path === '/login') {
      const { email, password } = req.body || {};

      if (!email || !password) {
        res.status(400).json({ error: 'Email and password required' });
        return;
      }

      const [user] = await sql`SELECT * FROM sf_users WHERE email = ${email}`;
      if (!user) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }

      if (!verifyPassword(password, user.password_hash)) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }

      const token = generateToken();
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

      await sql`
        INSERT INTO sf_sessions (user_id, token, expires_at)
        VALUES (${user.id}, ${token}, ${expiresAt})
      `;

      res.status(200).json({
        ok: true,
        token,
        user: { id: user.id, email: user.email, role: user.role, full_name: user.full_name },
        expires_at: expiresAt,
      });
      return;
    }

    // Logout
    if (method === 'POST' && path === '/logout') {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.replace('Bearer ', '');

      if (token) {
        await sql`DELETE FROM sf_sessions WHERE token = ${token}`;
      }

      res.status(200).json({ ok: true });
      return;
    }

    // Me / Session verify
    if (method === 'GET' && path === '/me') {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.replace('Bearer ', '');

      if (!token) {
        res.status(401).json({ error: 'No token' });
        return;
      }

      const [session] = await sql`
        SELECT s.*, u.email, u.role, u.full_name, u.id as user_id
        FROM sf_sessions s
        JOIN sf_users u ON u.id = s.user_id
        WHERE s.token = ${token} AND s.expires_at > NOW()
      `;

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
  } catch (err: any) {
    console.error('auth error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
