# SIAMS Outlook Bridge — $0/month (no Make.com)

Runs on this server (2.29.223.152) next to ServiceFlow. Talks directly to
the intake mailbox — Outlook (`outlook.office365.com`) by default, or Gmail
(`imap.gmail.com` / `smtp.gmail.com`) when `SIAMS_INTAKE_EMAIL` ends in
`@gmail.com` or `IMAP_HOST`/`SMTP_HOST` are set explicitly and to the live Vercel API
(`https://siamsrb-serviceflow.vercel.app`). No third-party automation.

## What it does

1. **Inbound email → enquiry (every 15s):** polls unseen IMAP mail in
   `siamsrb@outlook.com` and POSTs each new mail to
   `/api/webhooks/enquiry` (`source: "Outlook"`). The API stamps a 5-minute
   `response_by` countdown and deduplicates on `external_id`
   (Outlook Message-ID / UID), then the mail is marked Seen.
2. **Replies out via SMTP:** 5 minutes after an Outlook enquiry the bridge
   calls `/api/webhooks/ai-fallback-check`. If a human already replied inside
   Service Flow (`POST /api/enquiries/:id/reply`), the AI is blocked and the
   human text is queued; otherwise the smart SIAMS RB AI reply is queued.
   Either way the bridge drains `sf_outbound_mail` over SMTP (STARTTLS) from
   `siamsrb@outlook.com` and acks each message.
3. **05:00 CAT CEO briefing:** fetches `/api/cron/daily-briefing` and emails
   it to `CEO_EMAIL` via the same SMTP connection.

Facebook Messenger + WhatsApp need no bridge — Meta calls the Vercel
endpoint `GET/POST /api/webhooks/meta` directly.

## Run it

```bash
cd /home/rakazo/repos/SIAMS-ServiceFlow
cp .env.bridge.example .env.bridge   # fill SIAMS_INTAKE_PASSWORD + CEO_EMAIL
                                      # Outlook auto-forwarding into Gmail? set SIAMS_INTAKE_EMAIL=you@gmail.com first
cd bridge && npm install
node outlook-bridge.mjs --self-test  # config sanity check, no network
```

PM2 (recommended, already used on this server):

```bash
pm2 start ecosystem.config.cjs && pm2 save
pm2 logs siams-outlook-bridge
```

systemd alternative (`/etc/systemd/system/siams-outlook-bridge.service`):

```ini
[Unit]
Description=SIAMS Outlook Bridge
After=network-online.target
Wants=network-online.target
[Service]
WorkingDirectory=/home/rakazo/repos/SIAMS-ServiceFlow/bridge
ExecStart=/usr/bin/node outlook-bridge.mjs
Restart=on-failure
RestartSec=10
[Install]
WantedBy=multi-user.target
```

## Outlook App Password (30-second version for the mailbox owner)

1. Sign in to **account.microsoft.com** as `siamsrb@outlook.com`.
2. Go to **Security → Advanced security options**.
3. Under **App passwords** choose **Create a new app password**, name it
   `SIAMS ServiceFlow Bridge`, and copy the 16-character password shown once.
4. Paste it into `.env.bridge` as `SIAMS_INTAKE_PASSWORD=...` (legacy `SIAMS_OUTLOOK_PASSWORD` still works), then restart:
   `pm2 restart siams-outlook-bridge`.

Note: if the Microsoft account enforces modern auth / has no App passwords
section, enable “Two-step verification” first — App passwords appear only
after 2-step verification is on.

## Provider-agnostic intake (Gmail ↔ Outlook) + auto-forwarding

Config (all in repo-root `.env.bridge`, see `.env.bridge.example`):
`SIAMS_INTAKE_EMAIL`, `SIAMS_INTAKE_PASSWORD`, `IMAP_HOST` (default
`imap.gmail.com` for Gmail addresses, else `outlook.office365.com`),
`IMAP_PORT` (993), `SMTP_HOST` (default `smtp.gmail.com` / `smtp.office365.com`),
`SMTP_PORT` (587 STARTTLS, or 465 implicit TLS), and
`REPLY_TO_EMAIL=siamsrb@outlook.com`.

**Outlook auto-forwarding tonight:** in siamsrb@outlook.com webmail add the
forwarding rule to the intake inbox (e.g. a Gmail address). Forwarded mail
arrives with `From:` = siamsrb@outlook.com, so the bridge recovers the real
customer from the forwarded-message block (`From:`/`Reply-To:` lines in the
body) or the top-level `Reply-To:` header — the enquiry shows the customer's
name/email, never siamsrb@outlook.com. All outbound replies are sent from the
intake box with `Reply-To: siamsrb@outlook.com`, so customers always answer
Mafo's Outlook address.
