// SIAMS RB — $0/month provider-agnostic IMAP/SMTP bridge (Gmail + Outlook, no Make.com)
// Default Outlook: outlook.office365.com / smtp.office365.com. Gmail intake:
// set SIAMS_INTAKE_EMAIL to the Gmail address (or IMAP_HOST/SMTP_HOST explicitly)
// and Outlook auto-forwarding to that inbox still works — the original customer
// is recovered from forwarded headers (see extractForwardedSender).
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
import PDFDocument from 'pdfkit';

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
// Provider-agnostic intake config. New names win; legacy SIAMS_OUTLOOK_* still honoured.
const INTAKE_EMAIL = env.SIAMS_INTAKE_EMAIL || env.SIAMS_OUTLOOK_EMAIL || env.MAIL_USER || 'siamsrb@outlook.com';
const INTAKE_PASSWORD = env.SIAMS_INTAKE_PASSWORD || env.SIAMS_OUTLOOK_PASSWORD || env.MAIL_PASSWORD || '';
const OUTLOOK_EMAIL = INTAKE_EMAIL; // back-compat alias
const OUTLOOK_PASSWORD = INTAKE_PASSWORD; // back-compat alias
const REPLY_TO_EMAIL = env.REPLY_TO_EMAIL || 'siamsrb@outlook.com';
const PROVIDER = /gmail.com$/.test(INTAKE_EMAIL.toLowerCase()) ? 'gmail' : 'outlook';
function normalizeMailHost(raw, kind) {
  let h = String(raw || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
  if (!h) h = kind === 'imap' ? (PROVIDER === 'gmail' ? 'imap.gmail.com' : 'outlook.office365.com') : (PROVIDER === 'gmail' ? 'smtp.gmail.com' : 'smtp.office365.com');
  const map = { 'gmail.com': kind === 'imap' ? 'imap.gmail.com' : 'smtp.gmail.com', 'mail.google.com': kind === 'imap' ? 'imap.gmail.com' : 'smtp.gmail.com', 'office365.com': kind === 'imap' ? 'outlook.office365.com' : 'smtp.office365.com', 'outlook.com': kind === 'imap' ? 'outlook.office365.com' : 'smtp.office365.com' };
  return map[h] || h;
}
const IMAP_HOST = normalizeMailHost(env.IMAP_HOST, 'imap');
const SMTP_HOST = normalizeMailHost(env.SMTP_HOST, 'smtp');
const IMAP_PORT = parseInt(env.IMAP_PORT || '993', 10);
const SMTP_PORT = parseInt(env.SMTP_PORT || '587', 10);
const FORWARDING_ADDRESSES = new Set([INTAKE_EMAIL.toLowerCase(), REPLY_TO_EMAIL.toLowerCase(), 'siamsrb@outlook.com', OUTLOOK_EMAIL.toLowerCase()]);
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
function parseAddress(raw) {
  const t = decodeHeaderValue(raw || '');
  const m = t.match(/<([^>]+)>/);
  const email = (m ? m[1] : t).trim().toLowerCase();
  const name = m ? t.slice(0, t.indexOf('<')).replace(/"/g, '').trim() : '';
  return { email: /^[^\s@<>]+@[^\s@<>]+$/.test(email) ? email : '', name };
}
function extractForwardedSender(text, top) {
  const own = (e) => !e || FORWARDING_ADDRESSES.has(String(e).toLowerCase());
  const body = String(text || '');
  // 1) Forwarded-message blocks: Outlook/Gmail/Yahoo style "From:" lines in body.
  const fwdBlock = body.match(/(?:Begin forwarded message|Forwarded message|---------- Forwarded message|Begin forwarded email)[\s\S]{0,2000}/i);
  const scope = fwdBlock ? fwdBlock[0] : body;
  const lines = [scope.match(/^\s*(?:From|Reply-To|Sender|Original From|Customer|Email)\s*:\s*(.+)$/im), scope.match(/(?:original sender|original from|customer(?: email)?)\s*[:\-]?\s*([^\n]+)/i)];
  for (const hit of lines) {
    if (hit) { const a = parseAddress(hit[1]); if (a.email && !own(a.email)) return { email: a.email, name: a.name, via: 'forwarded-header' }; }
  }
  // 2) Any customer address quoted inside the forwarded block (excluding our own).
  if (fwdBlock) {
    const emails = scope.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
    for (const e of emails) { const em = e.toLowerCase(); if (!own(em)) return { email: em, name: '', via: 'forwarded-body' }; }
  }
  // 3) Top-level Reply-To when the visible From is our forwarding identity.
  if (own(top.fromEmail) && top.replyToEmail && !own(top.replyToEmail)) return { email: top.replyToEmail, name: top.replyToName || '', via: 'reply-to' };
  // 4) Normal direct mail.
  if (!own(top.fromEmail)) return { email: top.fromEmail, name: top.fromName || '', via: 'from' };
  return { email: top.fromEmail || '', name: top.fromName || '', via: 'from' };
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
  const replyRaw = decodeHeaderValue(headers['reply-to'] || '');
  const replyMatch = replyRaw.match(/<([^>]+)>/);
  const replyToEmail = (replyMatch ? replyMatch[1] : replyRaw).trim().toLowerCase();
  const replyToName = replyMatch ? replyRaw.slice(0, replyRaw.indexOf('<')).replace(/"/g, '').trim() : '';
  const forwarded = extractForwardedSender(String(text || ''), { fromEmail, fromName, replyToEmail, replyToName });
  return {
    replyToEmail, replyToName, forwarded,
    senderEmail: forwarded.email, senderName: forwarded.name, senderVia: forwarded.via,
    messageId: (headers['message-id'] || '').replace(/[<>]/g, '').trim(),
    fromEmail: fromEmail.toLowerCase(),
    fromName,
    subject: decodeHeaderValue(headers.subject || ''),
    date: headers.date || '',
    text: String(text || '').replace(/\r\n/g, '\n').trim().slice(0, 8000),
  };
}
function senderDisplayName(mail) {
  if (mail.senderName) return mail.senderName;
  if (mail.fromName && !FORWARDING_ADDRESSES.has((mail.fromEmail || '').toLowerCase())) return mail.fromName;
  const who = mail.senderEmail || mail.fromEmail || '';
  const local = (who.split('@')[0] || 'Mail customer').replace(/[._-]+/g, ' ').trim();
  return local ? local.replace(/\b\w/g, (c) => c.toUpperCase()) : 'Mail customer';
}

// System/automated senders (Google/Microsoft security notices, no-reply@, mailer-daemon@,
// postmaster@, https://google.com, https://microsoft.com) are NEVER turned into customer enquiries.
const SYSTEM_SENDER_DOMAINS = [
  'noreply@', 'no-reply@', 'mailer-daemon@', 'postmaster@', '@google.com', '@microsoft.com',
];
function isSystemSender(sender, headerText) {
  if (!sender) return false;
  const a = String(sender).toLowerCase();
  for (const d of SYSTEM_SENDER_DOMAINS) {
    if (a.includes(d)) return true;
  }
  if (headerText) {
    for (const d of SYSTEM_SENDER_DOMAINS) {
      if (String(headerText).toLowerCase().includes(d)) return true;
    }
  }
  return false;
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
  const isForwarded = mail.senderVia === 'forwarded-header' || mail.senderVia === 'forwarded-body';
  const body = {
    externalId,
    source: PROVIDER === 'gmail' && !isForwarded ? 'Gmail' : 'Outlook',
    customer: senderDisplayName(mail),
    contact: mail.senderEmail || mail.fromEmail,
    site: '—',
    request: mail.text || mail.subject || '(Email with no readable text)',
    metadata: { channel: PROVIDER + '-imap', uid, subject: mail.subject, date: mail.date, messageId: mail.messageId, forwarded: isForwarded, senderVia: mail.senderVia || '', originalFrom: mail.senderEmail || mail.fromEmail, fromHeader: mail.fromEmail, replyTo: mail.replyToEmail || '', replyToEmail: REPLY_TO_EMAIL },
    request: mail.text || mail.subject || '(Email with no readable text)',
    metadata: { channel: PROVIDER + '-imap', uid, subject: mail.subject, date: mail.date, messageId: mail.messageId, forwarded: isForwarded, senderVia: mail.senderVia || '', originalFrom: mail.senderEmail || mail.fromEmail, fromHeader: mail.fromEmail, replyTo: mail.replyToEmail || '', replyToEmail: REPLY_TO_EMAIL },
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

// ---------- SMTP (Office365 STARTTLS default; Gmail smtp.gmail.com when configured) ----------
let transporter = null;
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST, // default smtp.office365.com (Outlook) or smtp.gmail.com (Gmail)
      port: SMTP_PORT, // 587 STARTTLS or 465 implicit TLS
      secure: SMTP_PORT === 465,
      requireTLS: SMTP_PORT !== 465,
      auth: { user: INTAKE_EMAIL, pass: INTAKE_PASSWORD },
    });
  }
  return transporter;
}
async function smtpSend(to, subject, text, attachments) {
  const info = await getTransporter().sendMail({
    from: '"SIAMS RB Engineering & Refrigeration" <' + INTAKE_EMAIL + '>',
    replyTo: REPLY_TO_EMAIL,
    to, subject, text,
    ...(Array.isArray(attachments) && attachments.length ? { attachments } : {}),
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
    host: IMAP_HOST, // default outlook.office365.com (Outlook) or imap.gmail.com (Gmail)
    port: IMAP_PORT,
    secure: IMAP_PORT === 993,
    auth: { user: INTAKE_EMAIL, pass: INTAKE_PASSWORD },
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
        const effective = (mail.senderEmail || mail.fromEmail || '').toLowerCase();
        const isSystem = isSystemSender(mail.senderEmail || mail.fromEmail || '', mail.replyToEmail || '');
        if (!effective || FORWARDING_ADDRESSES.has(effective) || isSystem) {
          await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
          continue; // our own outbound mail (no original customer recovered) — never loop it back in
        }
        const enquiry = await postOutlookEnquiry(mail, uid);
        log('Mail UID', uid, 'from', mail.fromEmail, 'sender', effective, '(' + (mail.senderVia || 'from') + ') -> enquiry', enquiry && enquiry.id ? enquiry.id : '(duplicate)');
        await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
        if (enquiry && enquiry.id) scheduleAiFallback(enquiry.id);
      }
    } finally { lock.release(); }
  } finally { await client.logout().catch(() => {}); }
}

// ---------- CEO briefing PDF (formal A4 executive report) ----------
function catParts(date) {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Lusaka', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
  const parts = {};
  for (const part of fmt.formatToParts(date)) parts[part.type] = part.value;
  return parts;
}
function formatBriefingTimestamp(date) {
  const p = catParts(date);
  return p.day + ' ' + p.month + ' ' + p.year + ', ' + String(p.hour).padStart(2, '0') + ':' + p.minute + ' ' + p.dayPeriod + ' CAT';
}
function briefingDateStamp(date) {
  const p = catParts(date);
  const months = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
  return p.year + '-' + (months[p.month] || '01') + '-' + String(p.day).padStart(2, '0');
}
function zmw(n) {
  return 'K' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
}
function pdfTrunc(v, n) {
  const t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).trim() + '..' : t;
}
function pdfDate(v) {
  if (!v) return '-';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  const p = catParts(d);
  return p.day + ' ' + p.month + ' ' + p.year;
}
function buildBriefingPdf(b, generatedAt) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 48, bottom: 48, left: 48, right: 48 }, info: { Title: 'SIAMS RB Daily Executive Briefing', Author: 'SIAMS RB Engineering & Refrigeration' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const stamp = formatBriefingTimestamp(generatedAt);
    const W = 499; // A4 content width at 48pt margins
    const NAVY = '#0b2a4a';
    // Header band
    doc.rect(0, 0, 595, 96).fill(NAVY);
    doc.rect(0, 96, 595, 4).fill('#c9a227');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(19).text('SIAMS RB', 48, 24, { lineBreak: false });
    doc.font('Helvetica').fontSize(11).text('Engineering & Refrigeration', 48, 50, { lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(15).text('Daily Executive Briefing', 48, 24, { width: W, align: 'right', lineBreak: false });
    doc.font('Helvetica').fontSize(11).text(stamp, 48, 50, { width: W, align: 'right', lineBreak: false });
    doc.y = 122;
    const ensure = (h) => { if (doc.y + h > 792) doc.addPage(); };
    const section = (title) => {
      ensure(60);
      doc.moveDown(0.6);
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(13).text(title, 48, doc.y, { width: W, lineBreak: false });
      doc.rect(48, doc.y + 2, W, 1.5).fill('#c9a227');
      doc.y += 10;
      doc.fillColor('#111827');
    };
    const para = (txt) => {
      ensure(30);
      doc.font('Helvetica').fontSize(10.5).fillColor('#111827').text(txt, 48, doc.y, { width: W });
      doc.moveDown(0.3);
    };
    const table = (cols, rows, highlightIdx) => {
      const hl = new Set(highlightIdx || []);
      const drawHeader = () => {
        ensure(28);
        let x = 48;
        doc.rect(48, doc.y, W, 20).fill(NAVY);
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9.5);
        for (const c of cols) {
          doc.text(c.label, x + 6, doc.y + 6, { width: c.w - 12, align: c.align || 'left', lineBreak: false, ellipsis: true });
          x += c.w;
        }
        doc.y += 20;
        doc.fillColor('#111827').font('Helvetica').fontSize(9.5);
      };
      drawHeader();
      if (!rows.length) {
        doc.rect(48, doc.y, W, 20).fill('#ffffff').stroke('#cbd5e1');
        doc.text('None', 54, doc.y + 6, { width: W - 12, lineBreak: false });
        doc.y += 20;
        return;
      }
      rows.forEach((row, ri) => {
        if (doc.y + 20 > 792) { doc.addPage(); drawHeader(); }
        const hot = hl.has(ri);
        doc.rect(48, doc.y, W, 20).fill(hot ? '#fee2e2' : (ri % 2 ? '#f8fafc' : '#ffffff')).stroke('#cbd5e1');
        let x = 48;
        row.forEach((cell, ci) => {
          doc.font(hot ? 'Helvetica-Bold' : 'Helvetica').fillColor(hot ? '#991b1b' : '#111827')
            .text(pdfTrunc(cell, Math.max(8, Math.floor(cols[ci].w / 5.2))), x + 6, doc.y + 6, { width: cols[ci].w - 12, align: cols[ci].align || 'left', lineBreak: false, ellipsis: true });
          x += cols[ci].w;
        });
        doc.y += 20;
      });
      doc.fillColor('#111827');
    };
    // Executive summary
    section('Executive Summary');
    para('Open prospect enquiries: ' + (b.prospect_open_count ?? '-'));
    para('Unresolved contract enquiries: ' + (b.unresolved_count ?? '-') + '  |  Overdue 5+ days: ' + (b.unresolved_overdue_5days ?? '-'));
    para('Recently resolved jobs: ' + (b.resolved_count ?? '-'));
    para('Pending invoices: ' + (b.invoices_pending_payment ?? '-') + '  |  Outstanding: ZMW ' + zmw(b.total_outstanding));
    para('Paid invoices: ' + (b.invoices_paid_count ?? '-') + '  |  Paid total: ZMW ' + zmw(b.total_paid));
    // 1) Open prospect enquiries
    section('Open Prospect Enquiries');
    para((b.prospect_open_count ?? 0) + ' prospect enquiries are currently open and awaiting follow-up.');
    // 2) Unresolved contract issues (5+ days overdue highlighted)
    section('Unresolved Contract Issues');
    para('Total unresolved: ' + (b.unresolved_count ?? '-') + '  |  Overdue 5+ days: ' + (b.unresolved_overdue_5days ?? '-') + ' (highlighted in red).');
    const unresolvedRows = (Array.isArray(b.unresolved_items) && b.unresolved_items.length ? b.unresolved_items : (b.overdue_items || []))
      .map((it) => [it.wo || '-', it.customer || '-', it.request || '-', String(it.days_open ?? '-') + (it.days_open > 5 ? ' days OVERDUE' : ' days')]);
    const hotIdx = (Array.isArray(b.unresolved_items) && b.unresolved_items.length ? b.unresolved_items : (b.overdue_items || [])).map((it, i) => (it.overdue_5days || it.days_open > 5 ? i : -1)).filter((i) => i >= 0);
    table([{ label: 'WO', w: 78 }, { label: 'Customer', w: 120 }, { label: 'Request', w: 201 }, { label: 'Days Open', w: 100, align: 'right' }], unresolvedRows, hotIdx);
    // 3) Recently resolved jobs
    section('Recently Resolved Jobs');
    para('Total resolved: ' + (b.resolved_count ?? '-'));
    const resolvedRows = (b.resolved_items || []).map((it) => [it.wo || '-', it.customer || '-', it.request || '-', pdfDate(it.resolved_at || it.created_at)]);
    table([{ label: 'WO', w: 78 }, { label: 'Customer', w: 120 }, { label: 'Request', w: 171 }, { label: 'Resolved', w: 130 }], resolvedRows, []);
    // 4) Pending invoices
    section('Pending Invoices (ZMW)');
    const pendingRows = (b.invoices_pending_items || []).map((it) => [it.invoice_number || '-', it.customer_name || '-', zmw(it.total), pdfDate(it.created_at)]);
    table([{ label: 'Invoice No', w: 110 }, { label: 'Customer', w: 169 }, { label: 'Amount (K)', w: 110, align: 'right' }, { label: 'Date', w: 110 }], pendingRows, []);
    para('Total outstanding (pending payment): ZMW ' + zmw(b.total_outstanding));
    // 5) Paid invoices
    section('Paid Invoices (ZMW)');
    const paidRows = (b.invoices_paid_items || []).map((it) => [it.invoice_number || '-', it.customer_name || '-', zmw(it.total), pdfDate(it.paid_at || it.created_at)]);
    table([{ label: 'Invoice No', w: 110 }, { label: 'Customer', w: 169 }, { label: 'Amount (K)', w: 110, align: 'right' }, { label: 'Paid Date', w: 110 }], paidRows, []);
    para('Total paid: ZMW ' + zmw(b.total_paid));
    doc.moveDown(1.2);
    doc.font('Helvetica-Oblique').fontSize(9).fillColor('#64748b').text('Generated ' + stamp + ' (Africa/Lusaka, CAT) - SIAMS RB Engineering & Refrigeration - Daily Executive Briefing', 48, doc.y, { width: W, align: 'center' });
    doc.end();
  });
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
  const now = new Date();
  const stamp = formatBriefingTimestamp(now);
  const filename = 'SIAMS-RB-Daily-Briefing-' + briefingDateStamp(now) + '.pdf';
  const pdf = await buildBriefingPdf(b, now);
  const lines = [
    'SIAMS RB Engineering & Refrigeration — Daily CEO Briefing',
    'Generated: ' + stamp,
    '',
    'Open prospect enquiries: ' + (b.prospect_open_count ?? '—'),
    'Unresolved contract enquiries: ' + (b.unresolved_count ?? '—') + ' (overdue 5+ days: ' + (b.unresolved_overdue_5days ?? '—') + ')',
    'Resolved (recent): ' + (b.resolved_count ?? '—'),
    'Invoices sent: ' + (b.invoices_sent ?? '—') + ' | Pending payment: ' + (b.invoices_pending_payment ?? '—') + ' | Outstanding: ZMW ' + zmw(b.total_outstanding),
    'Invoices paid: ' + (b.invoices_paid_count ?? '—') + ' | Paid total: ZMW ' + zmw(b.total_paid),
    '',
    'A formal PDF copy of this briefing is attached: ' + filename,
  ];
  if (Array.isArray(b.overdue_items) && b.overdue_items.length) {
    lines.push('', 'Overdue 5+ days:');
    for (const it of b.overdue_items) lines.push('- ' + it.wo + ' | ' + it.customer + ' | ' + it.request + ' | ' + it.days_open + ' day(s) open');
  }
  await smtpSend(CEO_EMAIL, 'SIAMS RB — Daily CEO Briefing (05:00 CAT)', lines.join('\n'), [{ filename, content: pdf, contentType: 'application/pdf' }]);
  log('CEO briefing PDF attached:', filename, '(' + pdf.length + ' bytes) ->', CEO_EMAIL);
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
    const fwdProbe = parseRawEmail(Buffer.from('From: SIAMS RB <siamsrb@outlook.com>\r\nTo: intake@gmail.com\r\nSubject: Fwd: Cold room\r\nMessage-ID: <fwd1@example.com>\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nBegin forwarded message:\r\nFrom: Jane Client <jane@example.com>\r\nSubject: Cold room fault\r\n\r\nCompressor tripping.\r\n'));
    const okFwd = fwdProbe.senderEmail === 'jane@example.com' && fwdProbe.senderName === 'Jane Client';
    const ms = msUntilNextDailyBriefingCAT(new Date('2026-12-12T10:00:00Z'));
    const okTime = ms === 17 * 3600 * 1000; // 2026-12-12 12:00 CAT -> next 05:00 CAT = 17h
    const sampleDate = new Date();
    const pdfBuf = await buildBriefingPdf({ prospect_open_count: 2, unresolved_count: 1, unresolved_overdue_5days: 1, overdue_items: [{ wo: 'WO-1', customer: 'Test', request: 'Compressor fault', days_open: 7 }], unresolved_items: [{ wo: 'WO-1', customer: 'Test', request: 'Compressor fault', days_open: 7, overdue_5days: true }], resolved_count: 1, resolved_items: [{ wo: 'WO-0', customer: 'Test', request: 'Service', resolved_at: sampleDate.toISOString() }], invoices_pending_payment: 1, total_outstanding: 1500, invoices_pending_items: [{ invoice_number: 'INV-1', customer_name: 'Test', total: 1500, created_at: sampleDate.toISOString() }], invoices_paid_count: 1, total_paid: 900, invoices_paid_items: [{ invoice_number: 'INV-0', customer_name: 'Test', total: 900, paid_at: sampleDate.toISOString() }] }, sampleDate);
    const okPdf = pdfBuf.length > 1000 && pdfBuf.subarray(0, 4).toString() === '%PDF';
    const okStamp = formatBriefingTimestamp(new Date('2026-12-14T03:00:00Z')) === '14 Dec 2026, 05:00 AM CAT';
    const okFilename = ('SIAMS-RB-Daily-Briefing-' + briefingDateStamp(new Date('2026-12-14T03:00:00Z')) + '.pdf') === 'SIAMS-RB-Daily-Briefing-2026-12-14.pdf';
    console.log(JSON.stringify({ selfTest: true, probeOk: okProbe, forwardedProbeOk: okFwd, briefingCalcOk: okTime, briefingPdfOk: okPdf, briefingStampOk: okStamp, briefingFilenameOk: okFilename, baseUrl: SERVICEFLOW_BASE_URL, provider: PROVIDER, intakeEmail: INTAKE_EMAIL, replyToEmail: REPLY_TO_EMAIL, imapHost: IMAP_HOST, imapPort: IMAP_PORT, smtpHost: SMTP_HOST, smtpPort: SMTP_PORT, outlookEmail: OUTLOOK_EMAIL, passwordSet: Boolean(INTAKE_PASSWORD), ceoSet: Boolean(CEO_EMAIL), secretSet: Boolean(WEBHOOK_SECRET) }, null, 2));
    const configOk = okProbe && okFwd && okTime && okPdf && okStamp && okFilename && (Boolean(CEO_EMAIL) || !INTAKE_PASSWORD);
    process.exit(configOk ? 0 : 1);
  }
  if (!INTAKE_PASSWORD) {
    console.error('[siams-outlook-bridge] ERROR: SIAMS_INTAKE_PASSWORD (or legacy SIAMS_OUTLOOK_PASSWORD) missing in .env.bridge. Create an App Password (bridge/README.md) and restart.');
    process.exit(1);
  }
  if (process.argv.includes('--briefing-now')) {
    await sendDailyBriefing();
    log('one-off CEO briefing sent (--briefing-now)');
    process.exit(0);
  }
  log('starting — IMAP poll every 15s on', INTAKE_EMAIL, '@', IMAP_HOST + ':' + IMAP_PORT, 'SMTP', SMTP_HOST + ':' + SMTP_PORT, 'Reply-To', REPLY_TO_EMAIL, '->', SERVICEFLOW_BASE_URL);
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
