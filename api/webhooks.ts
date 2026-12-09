import { neon } from '@neondatabase/serverless';
import { runMigrations, getSql } from './_db';

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'dev-secret-change-me';

function checkSecret(req: any): boolean {
  const header = req.headers['x-webhook-secret'] || '';
  const query = new URL(req.url || '', `http://localhost`).searchParams.get('secret') || '';
  return header === WEBHOOK_SECRET || query === WEBHOOK_SECRET;
}

export default async function handler(req: any, res: any) {
  await runMigrations();
  const sql = getSql();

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

      const {
        externalId,
        source,
        customer,
        contact,
        site,
        request,
        metadata = {},
      } = req.body || {};

      if (!source || !customer || !contact || !site || !request) {
        res.status(400).json({ error: 'Missing required fields: source, customer, contact, site, request' });
        return;
      }

      // Deduplicate by externalId if provided
      if (externalId) {
        const existing = await sql`SELECT id FROM sf_enquiries WHERE external_id = ${externalId} LIMIT 1`;
        if (existing.length > 0) {
          res.status(200).json({ ok: true, duplicate: true, enquiryId: existing[0].id });
          return;
        }
      }

      const responseBy = new Date(Date.now() + 5 * 60 * 1000).toISOString();

      const [enquiry] = await sql`
        INSERT INTO sf_enquiries (external_id, source, customer, contact, site, request, status, response_mode, response_by, metadata)
        VALUES (${externalId || null}, ${source}, ${customer}, ${contact}, ${site}, ${request}, 'New', NULL, ${responseBy}, ${JSON.stringify(metadata)})
        RETURNING id, external_id, source, customer, contact, site, request, status, response_mode, response_by, received_at
      `;

      // Log the inbound message
      await sql`
        INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai)
        VALUES (${enquiry.id}, 'customer', ${contact}, ${`New ${source} enquiry: ${request}`}, FALSE)
      `;

      res.status(201).json({
        ok: true,
        duplicate: false,
        enquiry: {
          id: enquiry.id,
          externalId: enquiry.external_id,
          source: enquiry.source,
          customer: enquiry.customer,
          contact: enquiry.contact,
          site: enquiry.site,
          request: enquiry.request,
          status: enquiry.status,
          responseMode: enquiry.response_mode,
          responseBy: enquiry.response_by,
          receivedAt: enquiry.received_at,
        },
      });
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

      // Use a transaction with FOR UPDATE row lock
      const result = await sql.transaction(async (tx: any) => {
        const [enquiry] = await tx`
          SELECT * FROM sf_enquiries WHERE id = ${enquiryId} FOR UPDATE
        `;

        if (!enquiry) {
          return { ok: false, shouldSendAi: false, reason: 'not_found' };
        }

        // If human already replied or status is not New, block AI
        if (enquiry.response_mode === 'Human' || enquiry.status !== 'New') {
          return {
            ok: true,
            shouldSendAi: false,
            reason: 'human_active',
            enquiry: {
              id: enquiry.id,
              status: enquiry.status,
              responseMode: enquiry.response_mode,
            },
          };
        }

        // Still New with response_mode IS NULL -> atomically mark as responded by AI
        const now = new Date().toISOString();
        const [updated] = await tx`
          UPDATE sf_enquiries
          SET status = 'Responded', response_mode = 'Automatic', response_by = ${now}
          WHERE id = ${enquiryId}
          RETURNING id, external_id, source, customer, contact, site, request, status, response_mode, response_by
        `;

        // Log the AI auto-reply
        await tx`
          INSERT INTO sf_enquiry_messages (enquiry_id, sender_type, sender_name, message, is_ai)
          VALUES (${enquiryId}, 'system', 'SIAMS RB Auto-Response', ${'Thank you for contacting SIAMS RB Engineering and Refrigeration. We have received your request and will get back to you shortly.'}, TRUE)
        `;

        return {
          ok: true,
          shouldSendAi: true,
          reason: 'ai_triggered',
          enquiry: {
            id: updated.id,
            externalId: updated.external_id,
            source: updated.source,
            customer: updated.customer,
            contact: updated.contact,
            site: updated.site,
            request: updated.request,
            status: updated.status,
            responseMode: updated.response_mode,
            responseBy: updated.response_by,
          },
          suggestedReply: `Thank you for contacting SIAMS RB Engineering and Refrigeration regarding "${updated.request}". Our team has received your ${updated.source} enquiry and will respond within the next 5 minutes.`,
        };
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
