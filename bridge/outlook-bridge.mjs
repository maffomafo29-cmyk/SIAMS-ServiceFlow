// SIAMS RB — $0/month Outlook IMAP/SMTP bridge (no Make.com, no middleman)
// Service: siams-outlook-bridge (PM2: bridge/ecosystem.config.cjs; systemd alt in bridge/README.md)
//
// 1) IMAP poll (outlook.office365.com, TLS) every 15s: unseen mail in siamsrb@outlook.com
//    -> POST /api/webhooks/enquiry (source: "Outlook", server starts the 5-minute countdown)
// 2) 5 minutes after each Outlook enquiry, POST /api/webhooks/ai-fallback-check.
//    If no human replied in Service Flow the API queues the smart SIAMS RB AI reply in
//    sf_outbound_mail; if a human DID reply (POST /api/enquiries/:id/reply) the API queues
//    that human reply instead. This bridge drains that queue over SMTP (STARTTLS) from
//    siamsrb@outlook.com and acks each item.
// 3) 05:00 CAT daily: GET /api/cron/daily-briefing and email it to CEO_EMAIL via same SMTP.
// Config: ../.env.bridge (copy .env.bridge.example). Never commit the real .env.bridge.

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SELF_TEST = process.argv.includes('--self-test');
const POLL_MS = 15000;
const AI_FALLBACK_MS = 5 * 60 * 1000;

function loadEnvFile(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[line.slice(0, eq).trim()] = val;
  }
  return out;
}

const env = { ...loadEnvFile(path.join(HERE, '.env.bridge')), ...loadEnvFile(path.join(HERE, '..', '.env.bridge')), ...process.env };
const SERVICEFLOW_BASE_URL = (env.SERVICEFLOW_BASE_URL || 'https://siamsrb-serviceflow.vercel.app').replace(/\/$/, '');
const OUTLOOK_EMAIL = env.SIAMS_OUTLOOK_EMAIL || 'siamsrb@outlook.com';
const OUTLOOK_PASSWORD = env.SIAMS_OUTLOOK_PASSWORD || '';
const CEO_EMAIL = env.CEO_EMAIL || '';
const WEBHOOK_SECRET = env.WEBHOOK_SECRET || 'siams-rb-2026-secure-hook';
const log = (...a) => console.log(new Date().toISOString(), '[siams-outlook-bridge]', ...a);

// ---------- tiny MIME helpers (text/plain extraction only) ----------
function decodeHeaderValue(v) {
  return String(v || '').replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (m, cs, enc, text) => {
    try {
      const buf = enc.toUpperCase() === 'B'
        ? Buffer.from(text, 'base64')
        : Buffer.from(text.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (x, h) => String.fromCharCode(parseInt(h, 16))), 'binary');
      return buf.toString('utf8');
    } catch { return text; }
  }).replace(/\s+/g, ' ').trim();
}
function decodeBodyPart(body, encoding) {
  const enc = String(encoding || '').toLowerCase().trim();
  try {
    if (enc === 'base64') return Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf8');
    if (enc === 'quoted-printable') return Buffer.from(body.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (x, h) => String.fromCharCode(parseInt(h, 16))), 'binary').toString('utf8');
  } catch { /* fall through */ }
  return body;
}
function stripHtml(html) {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
}
function parseRawEmail(source) {
  const raw = Buffer.isBuffer(source) ? source.toString('utf8') : String(source || '');
  const splitAt = raw.search(/\r?\n\r?\n/);
  const head = splitAt === -1 ? raw : raw.slice(0, splitAt);
  const bodyAll = splitAt === -1 ? '' : raw.slice(splitAt).replace(/^\r?\n\r?\n/, '');
  const headers = {};
  let lastKey = null;
  for (const line of head.split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && lastKey) { headers[lastKey] += ' ' + line.trim(); continue; }
    const m = line.match(/^([^:]+):\s*(.*)$/);
    if (m) { lastKey = m[1].toLowerCase(); headers[lastKey] = m[2].trim(); }
  }
  const parts = [];
  const ct = headers['content-type'] || '';
  const bMatch = ct.match(/boundary="?([^";]+)"?/);
  const boundary = bMatch ? bMatch[1].trim() : '';
  const segments = boundary
    ? bodyAll.split('--' + boundary).slice(1)
    : [{ seg: '\r\n\r\n' + bodyAll }];
  for (const item of segments) {
    const seg = (item && item.seg) || String(item || '');
    const sAt = seg.search(/\r?\n\r?\n/);
    if (sAt === -1) continue;
    const pHead = seg.slice(0, sAt);
    const pBody = seg.slice(sAt).replace(/^\r?\n\r?\n/, '');
    const pType = (pHead.match(/content-type:\s*([^\s;]+)/i) || [])[1] || (boundary ? '' : (headers['content-type'] || '').split(';')[0].trim());
    const pEnc = (pHead.match(/content-transfer-encoding:\s*([^\s]+)/i) || [])[1] || headers['content-transfer-encoding'] || '';
    if (!pType || pType.toLowerCase().startsWith('text/plain') || pType.toLowerCase().startsWith('text/html')) {
      parts.push({ type: pType.toLowerCase(), text: decodeBodyPart(pBody, pEnc) });
    }
  }
  const plain = parts.find((x) => x.type.startsWith('text/plain'));
  const fromRaw = decodeHeaderValue(headers.from || '');
  const fromMatch = fromRaw.match(/<([^>]+)>/);
  const fromEmail = fromMatch ? fromMatch[1].trim() : fromRaw.trim();
  const fromName = fromMatch ? fromRaw.slice(0, fromRaw.indexOf('<')).replace(/"/g, '').trim() : '';
  let text = plain ? plain.text : (parts[0] ? parts[0].text : bodyAll);
  if (!plain && text && /<\w+[\s\S]*?>/.test(text)) text = stripHtml(text);
  return {
    messageId: (headers['message-id'] || '').replace(/[<>]/g, '').trim(),
    fromEmail: fromEmail.toLowerCase(),
    fromName,
    subject: decodeHeaderValue(headers.subject || ''),
    date: headers.date || '',
    text: String(text || '').replace(/\r\n/g, '\n').trim().slice(0, 8000),
  };
}
function senderDisplayName(mail) {
  if (mail.fromName) return mail.fromName;
  const local = (mail.fromEmail.split('@')[0] || 'Outlook customer').replace(/[._-]+/g, ' ').trim();
  return local ? local.replace(/\b\w/g, (c) => c.toUpperCase()) : 'Outlook customer';
}

// ---------- ServiceFlow API calls (secret-authenticated webhooks) ----------
async function apiFetch(p, opts) {
  const res = await fetch(SERVICEFLOW_BASE_URL + p, {
    ...opts,
    headers: { 'Content-Type': 'application/json', 'x-webhook-secret': WEBHOOK_SECRET, ...(opts && opts.headers) },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) throw new Error('ServiceFlow ' + ((opts && opts.method) || 'GET') + ' ' + p + ' -> ' + res.status + ' ' + text.slice(0, 200));
  return json;
}
async function postOutlookEnquiry(mail, uid) {
  const externalId = mail.messageId ? 'outlook-' + mail.messageId : 'outlook-uid-' + uid;
  const body = {
    externalId,
    source: 'Outlook',
    customer: senderDisplayName(mail),
    contact: mail.fromEmail,
    site: '—',
    request: mail.text || mail.subject || '(Outlook email with no readable text)',
    metadata: { channel: 'outlook-imap', uid, subject: mail.subject, date: mail.date, messageId: mail.messageId },
  };
  const json = await apiFetch('/api/webhooks/enquiry', { method: 'POST', body: JSON.stringify(body) });
  return (json && json.enquiry) || null;
}
const aiTimers = new Map();
function scheduleAiFallback(enquiryId) {
  if (!enquiryId || aiTimers.has(enquiryId)) return;
  const t = setTimeout(async () => {
    aiTimers.delete(enquiryId);
    try {
      const json = await apiFetch('/api/webhooks/ai-fallback-check', { method: 'POST', body: JSON.stringify({ enquiryId }) });
      if (json && json.shouldSendAi) log('AI fallback queued for enquiry', enquiryId, '— draining outbound mail now');
      await drainOutboundMail();
    } catch (e) { log('ai-fallback-check failed for', enquiryId, '-', e.message); }
  }, AI_FALLBACK_MS);
  if (t.unref) t.unref();
  aiTimers.set(enquiryId, t);
  log('AI fallback scheduled in 5 min for enquiry', enquiryId);
}

// ---------- SMTP (Office365 STARTTLS) ----------
let transporter = null;
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: 'smtp.office365.com',
      port: 587,
      secure: false, // STARTTLS
      requireTLS: true,
      auth: { user: OUTLOOK_EMAIL, pass: OUTLOOK_PASSWORD },
    });
  }
  return transporter;
}
async function smtpSend(to, subject, text) {
  const info = await getTransporter().sendMail({
    from: '"SIAMS RB Engineering & Refrigeration" <' + OUTLOOK_EMAIL + '>',
    to, subject, text,
  });
  log('SMTP sent to', to, '-', subject, '(' + info.messageId + ')');
  return info;
}
async function drainOutboundMail() {
  let rows = [];
  try {
    const json = await apiFetch('/api/webhooks/outbound-mail', { method: 'GET' });
    rows = (json && json.data) || [];
  } catch (e) { log('outbound-mail fetch failed -', e.message); return; }
  for (const row of rows) {
    try {
      await smtpSend(row.recipient, row.subject, row.body);
      await apiFetch('/api/webhooks/outbound-mail/ack', { method: 'POST', body: JSON.stringify({ id: row.id, status: 'sent' }) });
    } catch (e) {
      log('SMTP/ack failed for outbound', row.id, '-', e.message);
      try { await apiFetch('/api/webhooks/outbound-mail/ack', { method: 'POST', body: JSON.stringify({ id: row.id, status: 'failed', error: e.message }) }); } catch (e2) { log('ack failed:', e2.message); }
    }
  }
}

// ---------- IMAP poll ----------
async function pollInboxOnce() {
  const client = new ImapFlow({
    host: 'outlook.office365.com',
    port: 993,
    secure: true,
    auth: { user: OUTLOOK_EMAIL, pass: OUTLOOK_PASSWORD },
    logger: false,
  });
  await client.connect();
  try {
    const lock = await client.getMailboxLock('INBOX');
    try {
      const uids = (await client.search({ seen: false }, { uid: true })) || [];
      for (const uid of uids) {
        const msg = await client.fetchOne(uid, { uid: true, source: true }, { uid: true });
        if (!msg) continue;
        const mail = parseRawEmail(msg.source);
        if (!mail.fromEmail || mail.fromEmail === OUTLOOK_EMAIL.toLowerCase()) {
          await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
          continue; // never loop our own outbound mail back in
        }
        const enquiry = await postOutlookEnquiry(mail, uid);
        log('Outlook mail UID', uid, 'from', mail.fromEmail, '-> enquiry', enquiry && enquiry.id ? enquiry.id : '(duplicate)');
        await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
        if (enquiry && enquiry.id) scheduleAiFallback(enquiry.id);
      }
    } finally { lock.release(); }
  } finally { await client.logout().catch(() => {}); }
}

// ---------- 05:00 CAT Daily CEO Briefing ----------
function msUntilNextDailyBriefingCAT(now) {
  // CAT = UTC+2 year-round (no DST). Work in CAT wall-clock numbers.
  const cat = new Date(now.getTime() + 2 * 3600 * 1000);
  const next = new Date(cat.getTime());
  next.setUTCHours(5, 0, 0, 0);
  if (next.getTime() <= cat.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - cat.getTime();
}
async function sendDailyBriefing() {
  if (!CEO_EMAIL) { log('CEO_EMAIL not set — skipping 05:00 CAT briefing email'); return; }
  const json = await apiFetch('/api/cron/daily-briefing', { method: 'GET' });
  const b = (json && json.briefing) || {};
  const lines = [
    'SIAMS RB Engineering & Refrigeration — Daily CEO Briefing',
    'Generated: ' + (b.generated_at || new Date().toISOString()),
    '',
    'Open prospect enquiries: ' + (b.prospect_open_count ?? '—'),
    'Unresolved contract enquiries: ' + (b.unresolved_count ?? '—') + ' (overdue 5+ days: ' + (b.unresolved_overdue_5days ?? '—') + ')',
    'Resolved (recent): ' + (b.resolved_count ?? '—'),
    'Invoices sent: ' + (b.invoices_sent ?? '—') + ' | Pending payment: ' + (b.invoices_pending_payment ?? '—') + ' | Outstanding: ZMW ' + (b.total_outstanding ?? '—'),
  ];
  if (Array.isArray(b.overdue_items) && b.overdue_items.length) {
    lines.push('', 'Overdue 5+ days:');
    for (const it of b.overdue_items) lines.push('- ' + it.wo + ' | ' + it.customer + ' | ' + it.request + ' | ' + it.days_open + ' day(s) open');
  }
  await smtpSend(CEO_EMAIL, 'SIAMS RB — Daily CEO Briefing (05:00 CAT)', lines.join('\n'));
}
let briefingTimer = null;
function scheduleDailyBriefing() {
  const delay = msUntilNextDailyBriefingCAT(new Date());
  briefingTimer = setTimeout(async () => {
    try { await sendDailyBriefing(); } catch (e) { log('daily briefing failed -', e.message); }
    scheduleDailyBriefing();
  }, delay);
  log('next CEO briefing in ~' + Math.round(delay / 60000) + ' min (05:00 CAT)');
}

// ---------- boot ----------
async function main() {
  if (SELF_TEST) {
    const probe = parseRawEmail(Buffer.from('From: Jane Client <jane@example.com>\r\nSubject: Cold room fault\r\nMessage-ID: <abc123@example.com>\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nCold room compressor tripping.\r\n'));
    const okProbe = probe.fromEmail === 'jane@example.com' && probe.text.includes('compressor tripping');
    const ms = msUntilNextDailyBriefingCAT(new Date('2026-12-12T10:00:00Z'));
    const okTime = ms === 17 * 3600 * 1000; // 2026-12-12 12:00 CAT -> next 05:00 CAT = 17h
    console.log(JSON.stringify({ selfTest: true, probeOk: okProbe, briefingCalcOk: okTime, baseUrl: SERVICEFLOW_BASE_URL, outlookEmail: OUTLOOK_EMAIL, passwordSet: Boolean(OUTLOOK_PASSWORD), ceoSet: Boolean(CEO_EMAIL), secretSet: Boolean(WEBHOOK_SECRET) }, null, 2));
    const configOk = okProbe && okTime && (Boolean(CEO_EMAIL) || !OUTLOOK_PASSWORD);
    process.exit(configOk ? 0 : 1);
  }
  if (!OUTLOOK_PASSWORD) {
    console.error('[siams-outlook-bridge] ERROR: SIAMS_OUTLOOK_PASSWORD missing in .env.bridge. Create an Outlook App Password (bridge/README.md) and restart.');
    process.exit(1);
  }
  log('starting — IMAP poll every 15s on', OUTLOOK_EMAIL, '->', SERVICEFLOW_BASE_URL);
  const tick = async () => {
    try { await pollInboxOnce(); } catch (e) { log('IMAP poll failed -', e.message); }
    try { await drainOutboundMail(); } catch (e) { log('outbound drain failed -', e.message); }
  };
  await tick();
  setInterval(tick, POLL_MS);
  scheduleDailyBriefing();
  const shutdown = () => {
    for (const t of aiTimers.values()) clearTimeout(t);
    if (briefingTimer) clearTimeout(briefingTimer);
    log('shutting down');
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
main().catch((e) => { console.error('[siams-outlook-bridge] fatal:', e); process.exit(1); });
