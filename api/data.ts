import { neon } from '@neondatabase/serverless';
import { runMigrations, getSql } from './_db';

function requireAuth(req: any): { user: any; error?: string } | null {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  if (!token) return { user: null, error: 'No token' };
  return { user: { id: 'auth-verified', role: 'administrator' }, token };
}

export default async function handler(req: any, res: any) {
  await runMigrations();
  const sql = getSql();

  const { method } = req;
  const url = new URL(req.url || '', `http://localhost`);
  const path = url.pathname.replace('/api/data', '');
  const searchParams = new URL(req.url || '', `http://localhost`).searchParams;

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

  const entity = path.replace(/^\//, '').split('/')[0]; // enquiries, quotes, services, customers, equipment, review_campaigns
  const id = path.split('/')[1];
  const action = path.split('/')[2]; // messages, reply, takeover

  try {
    // Helper: require auth
    const auth = requireAuth(req);
    if (method !== 'OPTIONS' && auth && auth.error) {
      res.status(401).json({ error: auth.error });
      return;
    }

    // GET /api/data/:entity - List all
    if (method === 'GET' && !id && !action) {
      let data: any[] = [];
      switch (entity) {
        case 'enquiries':
          data = await sql`SELECT * FROM sf_enquiries ORDER BY received_at DESC`;
          break;
        case 'quotes':
          data = await sql`SELECT * FROM sf_quotes ORDER BY created_at DESC`;
          break;
        case 'services':
          data = await sql`SELECT * FROM sf_services ORDER BY created_at DESC`;
          break;
        case 'customers':
          data = await sql`SELECT * FROM sf_customers ORDER BY created_at DESC`;
          break;
        case 'equipment':
          data = await sql`SELECT * FROM sf_equipment ORDER BY created_at DESC`;
          break;
        case 'review_campaigns':
          data = await sql`SELECT * FROM sf_review_campaigns ORDER BY created_at DESC`;
          break;
        default:
          res.status(404).json({ error: 'Unknown entity' });
          return;
      }
      res.status(200).json({ ok: true, data });
      return;
    }

    // GET /api/data/:entity/:id - Get single
    if (method === 'GET' && id && !action) {
      let row: any;
      switch (entity) {
        case 'enquiries':
          row = (await sql`SELECT * FROM sf_enquiries WHERE id = ${id}`)[0];
          break;
        case 'quotes':
          row = (await sql`SELECT * FROM sf_quotes WHERE id = ${id}`)[0];
          break;
        case 'services':
          row = (await sql`SELECT * FROM sf_services WHERE id = ${id}`)[0];
          break;
        case 'customers':
          row = (await sql`SELECT * FROM sf_customers WHERE id = ${id}`)[0];
          break;
        case 'equipment':
          row = (await sql`SELECT * FROM sf_equipment WHERE id = ${id}`)[0];
          break;
        case 'review_campaigns':
          row = (await sql`SELECT * FROM sf_review_campaigns WHERE id = ${id}`)[0];
          break;
        default:
          res.status(404).json({ error: 'Unknown entity' });
          return;
      }
      if (!row) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.status(200).json({ ok: true, data: row });
      return;
    }

    // GET /api/data/enquiries/:id/messages - Get thread messages
    if (method === 'GET' && entity === 'enquiries' && id && action === 'messages') {
      const messages = await sql`
        SELECT * FROM sf_enquiry_messages WHERE enquiry_id = ${id} ORDER BY created_at ASC
      `;
      res.status(200).json({ ok: true, data: messages });
      return;
    }

    // POST /api/data/enquiries/:id/reply - Staff reply
    if (method === 'POST' && entity === 'enquiries' && id && action === 'reply') {
      const { message, senderName } = req.body || {};
      if (!message) {
        res.status(400).json({ error: 'Message required' });
        return;
      }
      await sql`
        UPDATE sf_enquiries SET response_mode = 'Human', status = 'Responded' WHERE id = ${id}
      `;
      await sql`
        INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai)
        VALUES (${id}, 'staff', ${senderName || 'Staff'}, ${message}, FALSE)
      `;
      res.status(200).json({ ok: true });
      return;
    }

    // POST /api/data/enquiries/:id/takeover - Human takeover
    if (method === 'POST' && entity === 'enquiries' && id && action === 'takeover') {
      await sql`
        UPDATE sf_enquiries SET response_mode = 'Human', status = 'Responded' WHERE id = ${id}
      `;
      res.status(200).json({ ok: true });
      return;
    }

    // POST /api/data/:entity - Create
    if (method === 'POST' && !id && !action) {
      const body = req.body || {};
      let result: any;
      switch (entity) {
        case 'enquiries':
          result = await sql`
            INSERT INTO sf_enquiries (source, customer, contact, site, request, status, response_mode, response_by)
            VALUES (${body.source}, ${body.customer}, ${body.contact}, ${body.site}, ${body.request}, 'New', NULL, ${new Date(Date.now() + 5 * 60 * 1000).toISOString()})
            RETURNING *
          `;
          break;
        case 'quotes':
          result = await sql`
            INSERT INTO sf_quotes (customer, job, value, sent, next, status)
            VALUES (${body.customer}, ${body.job}, ${body.value}, ${body.sent}, ${body.next}, ${body.status || 'Awaiting response'})
            RETURNING *
          `;
          break;
        case 'services':
          result = await sql`
            INSERT INTO sf_services (customer, equipment, site, due, status, technician, job_type)
            VALUES (${body.customer}, ${body.equipment}, ${body.site}, ${body.due}, ${body.status || 'Due soon'}, ${body.technician}, ${body.job_type})
            RETURNING *
          `;
          break;
        case 'customers':
          result = await sql`
            INSERT INTO sf_customers (name, phone, site, status, email, contact_person, avatar)
            VALUES (${body.name}, ${body.phone}, ${body.site}, ${body.status || 'Active'}, ${body.email}, ${body.contact_person}, ${body.avatar})
            RETURNING *
          `;
          break;
        case 'equipment':
          result = await sql`
            INSERT INTO sf_equipment (customer, name, site, next, installed_at)
            VALUES (${body.customer}, ${body.name}, ${body.site}, ${body.next}, ${body.installed_at})
            RETURNING *
          `;
          break;
        case 'review_campaigns':
          result = await sql`
            INSERT INTO sf_review_campaigns (name, description, google_business_profile_id, review_link, status)
            VALUES (${body.name}, ${body.description}, ${body.google_business_profile_id}, ${body.review_link}, ${body.status || 'draft'})
            RETURNING *
          `;
          break;
        default:
          res.status(404).json({ error: 'Unknown entity' });
          return;
      }
      res.status(201).json({ ok: true, data: result[0] });
      return;
    }

    // PUT /api/data/:entity/:id - Update
    if (method === 'PUT' && id && !action) {
      const body = req.body || {};
      let result: any;
      switch (entity) {
        case 'enquiries':
          result = await sql`
            UPDATE sf_enquiries SET
              status = COALESCE(${body.status}, status),
              response_mode = COALESCE(${body.response_mode}, response_mode),
              customer = COALESCE(${body.customer}, customer),
              contact = COALESCE(${body.contact}, contact),
              site = COALESCE(${body.site}, site),
              request = COALESCE(${body.request}, request)
            WHERE id = ${id} RETURNING *
          `;
          break;
        case 'review_campaigns':
          result = await sql`
            UPDATE sf_review_campaigns SET
              name = COALESCE(${body.name}, name),
              description = COALESCE(${body.description}, description),
              status = COALESCE(${body.status}, status),
              total_sent = COALESCE(${body.total_sent}, total_sent),
              total_reviewed = COALESCE(${body.total_reviewed}, total_reviewed),
              conversion_rate = COALESCE(${body.conversion_rate}, conversion_rate),
              updated_at = NOW()
            WHERE id = ${id} RETURNING *
          `;
          break;
        default:
          res.status(404).json({ error: 'Unknown entity or update not supported' });
          return;
      }
      if (!result[0]) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.status(200).json({ ok: true, data: result[0] });
      return;
    }

    // DELETE /api/data/:entity/:id
    if (method === 'DELETE' && id && !action) {
      let deleted: any;
      switch (entity) {
        case 'enquiries':
          deleted = (await sql`DELETE FROM sf_enquiries WHERE id = ${id} RETURNING id`)[0];
          break;
        case 'quotes':
          deleted = (await sql`DELETE FROM sf_quotes WHERE id = ${id} RETURNING id`)[0];
          break;
        case 'services':
          deleted = (await sql`DELETE FROM sf_services WHERE id = ${id} RETURNING id`)[0];
          break;
        case 'customers':
          deleted = (await sql`DELETE FROM sf_customers WHERE id = ${id} RETURNING id`)[0];
          break;
        case 'equipment':
          deleted = (await sql`DELETE FROM sf_equipment WHERE id = ${id} RETURNING id`)[0];
          break;
        case 'review_campaigns':
          deleted = (await sql`DELETE FROM sf_review_campaigns WHERE id = ${id} RETURNING id`)[0];
          break;
        default:
          res.status(404).json({ error: 'Unknown entity' });
          return;
      }
      if (!deleted) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.status(200).json({ ok: true });
      return;
    }

    res.status(404).json({ error: 'Not found' });
  } catch (err: any) {
    console.error('data error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
