import { neon } from '@neondatabase/serverless';
import { runMigrations, getSql, isDbReady, getDbError } from './_db';

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'dev-secret-change-me';

function checkSecret(req: any): boolean {
  const header = req.headers['x-webhook-secret'] || '';
  const query = new URL(req.url || '', `http://localhost`).searchParams.get('secret') || '';
  return header === WEBHOOK_SECRET || query === WEBHOOK_SECRET;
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
  const path = url.pathname.replace('/api/webhooks', '');

  // CORS preflight
  if (method === 'OPTIONS') {
    res.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST,GET,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,x-webhook-secret,Authorization',
    });
    res.end();
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-webhook-secret,Authorization');

  try {
    // POST /api/webhooks/enquiry - Incoming enquiry from Make.com or Website form
    if (method === 'POST' && path === '/enquiry') {
      if (!checkSecret(req)) {
        res.status(401).json({ error: 'Invalid webhook secret' });
        return;
      }

      const { externalId, source, customer, contact, site, request, metadata } = req.body || {};

      if (!customer || !contact || !request) {
        res.status(400).json({ error: 'Missing required fields: customer, contact, request' });
        return;
      }

      // Deduplicate by externalId
      if (externalId) {
        const existing = await sql`SELECT id FROM sf_enquiries WHERE external_id = ${externalId} LIMIT 1`;
        if (existing.length > 0) {
          res.status(200).json({ ok: true, duplicate: true, enquiry: existing[0] });
          return;
        }
      }

      const responseBy = new Date(Date.now() + 5 * 60 * 1000).toISOString();

      const [enquiry] = await sql`
        INSERT INTO sf_enquiries (external_id, source, customer, contact, site, request, status, response_mode, response_by, metadata)
        VALUES (${externalId || null}, ${source || 'Website'}, ${customer}, ${contact}, ${site || '—'}, ${request}, 'New', NULL, ${responseBy}, ${JSON.stringify(metadata || {})})
        RETURNING *
      `;

      // Log inbound message
      await sql`
        INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai)
        VALUES (${enquiry.id}, 'customer', ${customer || 'Unknown'}, ${request}, FALSE)
      `;

      res.status(201).json({ ok: true, enquiry });
      return;
    }

    // POST /api/webhooks/ai-fallback-check - Called by Make.com after 5-minute sleep
    if (method === 'POST' && path === '/ai-fallback-check') {
      if (!checkSecret(req)) {
        res.status(401).json({ error: 'Invalid webhook secret' });
        return;
      }

      const { enquiryId } = req.body || {};
      if (!enquiryId) {
        res.status(400).json({ error: 'Missing enquiryId' });
        return;
      }

      // Transactional FOR UPDATE row lock
      const result = await sql.transaction(async (tx: any) => {
        const [enquiry] = await tx`
          SELECT * FROM sf_enquiries WHERE id = ${enquiryId} FOR UPDATE
        `;

        if (!enquiry) {
          return { ok: false, error: 'Enquiry not found' };
        }

        // If human already replied or status changed, block AI
        if (enquiry.response_mode === 'Human' || enquiry.status !== 'New') {
          return { ok: true, shouldSendAi: false, reason: 'human_active', enquiry };
        }

        // Atomically mark as responded by AI
        await tx`
          UPDATE sf_enquiries
          SET status = 'Responded', response_mode = 'Automatic'
          WHERE id = ${enquiryId}
        `;

        // Log the AI auto-reply
        await tx`
          INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai)
          VALUES (${enquiryId}, 'system', 'SIAMS RB Auto-Response', 'Thank you for contacting SIAMS RB Engineering & Refrigeration. We have received your enquiry and will respond shortly.', TRUE)
        `;

        const suggestedReply = `Thank you for contacting SIAMS RB Engineering & Refrigeration regarding "${enquiry.request}". We have received your enquiry at our ${enquiry.site} site and will assess it shortly. Our team will be in touch via ${enquiry.contact}.`;

        return { ok: true, shouldSendAi: true, enquiry, suggestedReply };
      });

      res.status(200).json(result);
      return;
    }

    res.status(404).json({ error: 'Not found' });
  } catch (err: any) {
    console.error('webhook error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
