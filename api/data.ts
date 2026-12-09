import { neon } from '@neondatabase/serverless';
import { runMigrations, getSql, isDbReady, getDbError } from './_db';

const VALID_ENTITIES = ['enquiries', 'quotes', 'services', 'customers', 'equipment', 'review_campaigns'];

function requireAuth(req: any): { user: any; error?: string } | null {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  if (!token) return { user: null, error: 'No token' };
  return { user: { id: 'auth-verified', role: 'administrator' }, token };
}

export default async function handler(req: any, res: any) {
  await runMigrations();
  const sql = getSql();

  if (!sql) {
    res.status(503).json({ error: 'Database not configured', detail: getDbError() });
    return;
  }

  const { method } = req;
  const url = new URL(req.url || '', `http://localhost`);
  const path = url.pathname.replace('/api/data', '');

  // CORS preflight
  if (method === 'OPTIONS') {
    res.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    });
    res.end();
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');

  const parts = path.replace(/^\/+/, '').split('/');
  const entity = parts[0]; // enquiries, quotes, services, customers, equipment, review_campaigns
  const id = parts[1];
  const action = parts[2]; // messages, reply, takeover

  if (!VALID_ENTITIES.includes(entity)) {
    res.status(404).json({ error: 'Unknown entity' });
    return;
  }

  const tableName = `sf_${entity}`;

  try {
    // Helper: require auth
    const auth = requireAuth(req);
    const requireAuthCheck = (): boolean => {
      if (!auth || !auth.user) {
        res.status(401).json({ error: 'Authentication required' });
        return false;
      }
      return true;
    };

    // GET /api/data/:entity - List all
    if (method === 'GET' && !id) {
      if (!requireAuthCheck()) return;
      const rows = await sql`SELECT * FROM ${sql[tableName]} ORDER BY created_at DESC`;
      res.status(200).json({ ok: true, data: rows });
      return;
    }

    // GET /api/data/:entity/:id - Get one
    if (method === 'GET' && id) {
      if (!requireAuthCheck()) return;
      const [row] = await sql`SELECT * FROM ${sql[tableName]} WHERE id = ${id}`;
      if (!row) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.status(200).json({ ok: true, data: row });
      return;
    }

    // POST /api/data/:entity - Create
    if (method === 'POST' && !id) {
      if (!requireAuthCheck()) return;
      const body = req.body || {};
      const columns = Object.keys(body);
      const values = Object.values(body);
      const [row] = await sql`
        INSERT INTO ${sql[tableName]} (${sql.join(columns.map(c => sql`${c}`), ', ')})
        VALUES (${sql.join(values.map(v => sql`${v}`), ', ')})
        RETURNING *
      `;
      res.status(201).json({ ok: true, data: row });
      return;
    }

    // PUT /api/data/:entity/:id - Update
    if (method === 'PUT' && id) {
      if (!requireAuthCheck()) return;
      const body = req.body || {};
      const setClause = Object.keys(body)
        .map((k, i) => `${k} = $${i + 1}`)
        .join(', ');
      const values = Object.values(body);
      const [row] = await sql`
        UPDATE ${sql[tableName]}
        SET ${sql`${setClause}`}
        WHERE id = ${id}
        RETURNING *
      `;
      if (!row) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.status(200).json({ ok: true, data: row });
      return;
    }

    // DELETE /api/data/:entity/:id - Delete
    if (method === 'DELETE' && id) {
      if (!requireAuthCheck()) return;
      await sql`DELETE FROM ${sql[tableName]} WHERE id = ${id}`;
      res.status(200).json({ ok: true });
      return;
    }

    // POST /api/data/enquiries/:id/takeover - Human takeover
    if (method === 'POST' && entity === 'enquiries' && id && action === 'takeover') {
      if (!requireAuthCheck()) return;
      const authUser = auth!.user;
      await sql`UPDATE ${sql[tableName]} SET response_mode = 'Human', status = 'Responded', response_by = NOW() WHERE id = ${id}`;
      await sql`
        INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai)
        VALUES (${id}, 'staff', ${authUser.full_name || authUser.email}, 'Human takeover — AI fallback paused.', FALSE)
      `;
      res.status(200).json({ ok: true, message: 'Takeover recorded' });
      return;
    }

    // POST /api/data/enquiries/:id/reply - Staff reply
    if (method === 'POST' && entity === 'enquiries' && id && action === 'reply') {
      if (!requireAuthCheck()) return;
      const authUser = auth!.user;
      const { message } = req.body || {};
      await sql`UPDATE ${sql[tableName]} SET response_mode = 'Human', status = 'Responded' WHERE id = ${id}`;
      await sql`
        INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai)
        VALUES (${id}, 'staff', ${authUser.full_name || authUser.email}, ${message || 'No message provided'}, FALSE)
      `;
      res.status(200).json({ ok: true, message: 'Reply recorded' });
      return;
    }

    res.status(404).json({ error: 'Not found' });
  } catch (err: any) {
    console.error('data error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
