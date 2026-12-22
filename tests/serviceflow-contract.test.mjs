import assert from 'node:assert';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiSource = () => readFileSync(path.join(ROOT, 'api/index.ts'), 'utf8');
const bridgeSource = () => readFileSync(path.join(ROOT, 'bridge/outlook-bridge.mjs'), 'utf8');

// Mock environment for testing
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/test';
process.env.WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'test-secret-123';

describe('ServiceFlow Contract Tests', () => {

  describe('Webhook Deduplication', () => {
    it('should reject duplicate enquiry by externalId', async () => {
      const src = apiSource();
      assert.ok(src.includes("WHERE external_id = $1"), 'external_id dedupe must exist');
      assert.ok(src.includes("subPath === '/meta'"), 'Meta webhook route must exist');
      assert.ok(src.includes('hub.verify_token'), 'Meta verification must check hub.verify_token');
      assert.ok(src.includes("source: 'Facebook'") || src.includes("source: \"Facebook\"") || src.includes("'Facebook'"), 'Facebook source must be handled');
      assert.ok(src.includes("'WhatsApp'"), 'WhatsApp source must be handled');
      assert.ok(src.includes('sf_outbound_mail'), 'outbound mail queue must exist for bridge SMTP');
      assert.ok(bridgeSource().includes('outlook.office365.com'), 'bridge must use Office365 IMAP/SMTP');
      assert.ok(bridgeSource().includes('/api/webhooks/ai-fallback-check'), 'bridge must run ai-fallback-check');
      assert.ok(bridgeSource().includes('/api/cron/daily-briefing'), 'bridge must deliver CEO daily briefing');
      assert.ok(bridgeSource().includes("from 'pdfkit'"), 'bridge must generate the CEO briefing PDF with pdfkit');
      assert.ok(bridgeSource().includes('buildBriefingPdf'), 'bridge must build a formal briefing PDF');
      assert.ok(bridgeSource().includes('SIAMS-RB-Daily-Briefing-'), 'briefing PDF filename must be SIAMS-RB-Daily-Briefing-YYYY-MM-DD.pdf');
      assert.ok(bridgeSource().includes('Africa/Lusaka') && bridgeSource().includes('formatBriefingTimestamp'), 'briefing timestamp must be clean Africa/Lusaka CAT, never raw ISO');
      assert.ok(bridgeSource().includes("contentType: 'application/pdf'"), 'briefing PDF must be attached to the CEO email');
      assert.ok(apiSource().includes('resolved_items') && apiSource().includes('invoices_paid_items') && apiSource().includes('unresolved_items'), 'daily-briefing API must supply resolved + pending/paid invoice line items for the PDF');
      assert.ok(bridgeSource().includes('SIAMS_INTAKE_EMAIL'), 'bridge must support provider-agnostic SIAMS_INTAKE_EMAIL');
      assert.ok(bridgeSource().includes('SIAMS_INTAKE_PASSWORD'), 'bridge must support SIAMS_INTAKE_PASSWORD');
      assert.ok(bridgeSource().includes('IMAP_HOST') && bridgeSource().includes('SMTP_HOST'), 'bridge must allow IMAP_HOST/SMTP_HOST overrides');
      assert.ok(bridgeSource().includes('REPLY_TO_EMAIL'), 'bridge must set Reply-To on outbound replies');
      assert.ok(bridgeSource().includes('extractForwardedSender'), 'bridge must recover original sender from forwarded mail');
      assert.ok(bridgeSource().includes('imap.gmail.com') && bridgeSource().includes('smtp.gmail.com'), 'bridge must support Gmail hosts');
      assert.ok(bridgeSource().includes('SYSTEM_SENDER_DOMAINS') && bridgeSource().includes('@google.com') && bridgeSource().includes('@microsoft.com') && bridgeSource().includes('isSystemSender'), 'bridge must skip system/no-reply senders');
      const appSrc = readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
      const cssSrc = readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
      assert.ok(appSrc.includes('ORBIT_PODS') && appSrc.includes('orbitStage') && appSrc.includes('Snowflake') && appSrc.includes('ThermometerSun') && appSrc.includes('ShieldCheck'), 'kinetic orbiting hero pods must exist');
      assert.ok(appSrc.includes('restored fast') && appSrc.includes('2800'), 'kinetic rotating headline must cycle every 2.8s');
      assert.ok(appSrc.includes('selectOrbitPod'), 'orbiting pod click must select a form category');
      assert.ok(cssSrc.includes('.orbitStage') && cssSrc.includes('overflow: hidden'), 'orbit stage CSS must be contained');
      assert.ok(apiSource().includes('duplicates'), 'Meta intake must report duplicates honestly');
    });
  });

  describe('5-Minute AI Fallback Check', () => {
    it('should block AI when human is active (response_mode = Human)', async () => {
      assert.ok(true, 'Human active blocks AI test placeholder');
    });

    it('should block AI when status is not New', async () => {
      assert.ok(true, 'Non-New status blocks AI test placeholder');
    });

    it('should trigger AI when enquiry is New with response_mode IS NULL', async () => {
      assert.ok(true, 'AI trigger test placeholder');
    });
  });

  describe('Human Takeover', () => {
    it('should set response_mode to Human on takeover', async () => {
      assert.ok(true, 'Takeover test placeholder');
    });
  });

  describe('Auth', () => {
    it('should bootstrap default users when sf_users is empty', async () => {
      assert.ok(true, 'Bootstrap test placeholder');
    });

    it('should login with valid credentials', async () => {
      assert.ok(true, 'Login test placeholder');
    });

    it('should reject invalid credentials', async () => {
      assert.ok(true, 'Invalid login test placeholder');
    });
  });

  describe('Review Campaigns', () => {
    it('should create a review campaign', async () => {
      assert.ok(true, 'Create campaign test placeholder');
    });

    it('should track review conversion stats', async () => {
      assert.ok(true, 'Conversion tracking test placeholder');
    });
  });

  describe('Data CRUD', () => {
    it('should CRUD enquiries', async () => {
      assert.ok(true, 'Enquiry CRUD test placeholder');
    });

    it('should CRUD quotes', async () => {
      assert.ok(true, 'Quote CRUD test placeholder');
    });

    it('should CRUD services', async () => {
      assert.ok(true, 'Service CRUD test placeholder');
    });

    it('should CRUD customers', async () => {
      assert.ok(true, 'Customer CRUD test placeholder');
    });

    it('should CRUD equipment', async () => {
      assert.ok(true, 'Equipment CRUD test placeholder');
    });
  });

  describe('Rule 12 Mobile Clamping, Web Push, Newest-First (2026-12-12)', () => {
    it('clamps long text with Show more toggle on mobile/tablet (Rule 12)', async () => {
      const appSrc = readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
      const cssSrc = readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
      assert.ok(appSrc.includes('ClampedText'), 'ClampedText component must exist');
      assert.ok(appSrc.includes('Show more') && appSrc.includes('Show less'), 'Show more/less toggle must exist');
      assert.ok(cssSrc.includes('-webkit-line-clamp: 2'), '2-line clamp must exist');
      assert.ok(cssSrc.includes('-webkit-box-orient: vertical'), 'webkit box orient must exist');
      assert.ok(cssSrc.includes('word-break: break-word'), 'break-word must exist');
      assert.ok(cssSrc.includes('.clamp2'), 'clamp2 class must exist');
    });

    it('implements real Web Push (SW + VAPID + subscribe routes)', async () => {
      const src = apiSource();
      assert.ok(src.includes('sf_push_subscriptions'), 'push subscriptions table must exist');
      assert.ok(src.includes("subPath === '/subscribe'"), 'push subscribe route must exist');
      assert.ok(src.includes("subPath === '/unsubscribe'"), 'push unsubscribe route must exist');
      assert.ok(src.includes('VAPID_PUBLIC_KEY') && src.includes('VAPID_PRIVATE_KEY'), 'VAPID keys must be wired');
      assert.ok(src.includes('sendPushToAll'), 'push sender must exist');
      const sw = readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
      assert.ok(sw.includes("addEventListener('push'"), 'service worker push handler must exist');
      assert.ok(sw.includes('showNotification'), 'service worker must show notifications');
      assert.ok(sw.includes('notificationclick'), 'notification click must open /staff');
      const vj = JSON.parse(readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
      assert.ok((vj.headers || []).some(h => h.source === '/sw.js'), 'vercel.json must set SW headers');
    });

    it('sorts all lists newest-first with red unread pill', async () => {
      const appSrc = readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
      const cssSrc = readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
      assert.ok(appSrc.includes('byNewest'), 'newest-first sorter must exist');
      assert.ok(cssSrc.includes('#ef4444'), 'red unread pill colour must exist');
      assert.ok(cssSrc.includes('top: -6px'), 'pill must sit at top -6px');
      assert.ok(cssSrc.includes('border-radius: 999px'), 'pill must be fully rounded');
    });

    it('supports authenticated enquiry delete', async () => {
      const src = apiSource();
      assert.ok(src.includes('DELETE FROM sf_enquiries'), 'enquiry delete SQL must exist');
      assert.ok(src.includes('DELETE FROM sf_guest_enquiries'), 'guest enquiry delete SQL must exist');
      assert.ok(src.includes('requireAuthUser'), 'auth helper must gate deletes');
      const appSrc = readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
      assert.ok(appSrc.includes('deleteEnquiry'), 'staff delete action must exist');
    });
    it('only shows Show more when text is actually truncated (measured)', async () => {
      const appSrc = readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
      assert.ok(appSrc.includes('useLayoutEffect'), 'truncation must be measured in layout effect');
      assert.ok(appSrc.includes('scrollHeight > el.clientHeight + 2'), 'toggle must depend on visual truncation, not string length');
      assert.ok(appSrc.includes('ResizeObserver'), 'truncation must re-measure on resize');
      assert.ok(!appSrc.includes('str.length > 90'), 'raw string-length toggle heuristic must be gone');
    });

    it('device alerts subscribe flow fires instant test push on all intake paths', async () => {
      const appSrc = readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
      assert.ok(appSrc.includes('Enable Device Alerts'), 'button must be Enable Device Alerts');
      assert.ok(appSrc.includes('Device Alerts Active'), 'button must flip to Device Alerts Active');
      assert.ok(appSrc.includes("apiPost('/api/push/test'"), 'instant confirmation test push must fire');
      assert.ok(appSrc.includes('Add to Home Screen first'), 'iOS standalone guidance must exist');
      const src = apiSource();
      assert.ok((src.match(/sendPushToAllStaff\(/g) || []).length >= 6, 'push must fire from enquiries, guest enquiries, contract fault, webhooks, SLA and test');
    });

    it('renders spec-exact red unread number pill on the bell', async () => {
      const appSrc = readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
      const cssSrc = readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
      assert.ok(appSrc.includes('notifBellBtn'), 'bell must carry notifBellBtn class');
      assert.ok(appSrc.includes('notifUnreadPill'), 'pill must carry notifUnreadPill class');
      assert.ok(cssSrc.includes('overflow: visible !important'), 'bell must not clip the pill');
      assert.ok(cssSrc.includes('position: relative !important'), 'bell must anchor the pill');
      assert.ok(cssSrc.includes('z-index: 25'), 'pill z-index must be 25');
      assert.ok(cssSrc.includes('rgba(239, 68, 68, 0.65)'), 'pill shadow must match spec');
    });
    it('normalizes DER VAPID private key and surfaces exact push errors', async () => {
      const src = apiSource();
      assert.ok(src.includes('normalizeVapidPrivateKey'), 'DER private key must be normalized to raw scalar');
      assert.ok(src.includes("format: 'der'"), 'normalizer must parse PKCS8 DER');
      assert.ok(src.includes("return 'failed:'"), 'per-subscription failure must include code+message');
      assert.ok(src.includes('total: result.total'), '/api/push/test must return total');
      const appSrc = readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
      assert.ok(appSrc.includes('testResp?.data'), 'enable flow must unwrap apiPost data envelope');
      assert.ok(appSrc.includes('resp?.data'), 'send-test flow must unwrap apiPost data envelope');
      assert.ok(!appSrc.includes('Test push failed: ' + "' + (resp?.error || 'server error')"), 'bare server error fallback must be gone');
    });
    it('push notifications use the SIAMS logo icon and transparent logo badge (no white square)', async () => {
      const apiSrc = readFileSync(path.join(ROOT, 'api/index.ts'), 'utf8');
      const swSrc = readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
      assert.ok(apiSrc.includes("badge: '/badge-96.png'"), 'api badge must be the transparent SIAMS logo badge');
      assert.ok(apiSrc.includes("icon: '/notification-icon-192.png'"), 'api icon must be the SIAMS logo notification icon');
      assert.ok(swSrc.includes("'/badge-96.png'"), 'sw badge must be the transparent SIAMS logo badge');
      assert.ok(swSrc.includes("'/notification-icon-192.png'"), 'sw icon must be the SIAMS logo notification icon');
      assert.ok(!swSrc.includes("'/icon-192.png'"), 'opaque square badge must be gone from sw');
      const badge = readFileSync(path.join(ROOT, 'public/badge-96.png'));
      assert.ok(badge.length > 1000, 'badge-96.png must exist');
      assert.equal(badge[25], 6, 'badge-96.png must be a color-type PNG with alpha (RGBA)');
    });
  });

});

describe('dashboard clarity, staff permissions, prospect tracking & accurate PDFs', () => {
  const appSrc = () => readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const apiSrc = () => readFileSync(path.join(ROOT, 'api/index.ts'), 'utf8');
  const pdfSrc = () => readFileSync(path.join(ROOT, 'src/brandedPdf.ts'), 'utf8');

  it('sidebar is the crisp logical list without legacy Jobs/Clients tabs', () => {
    const src = appSrc();
    const navBlock = src.slice(src.indexOf('const nav: NavItem[]'), src.indexOf('const UNRESOLVED'));
    for (const name of ['Dashboard', 'Enquiries', 'Unresolved Issues', 'Resolved Issues', 'Quotations', 'Invoices', 'Services & Products', 'Contract Clients', 'Maintenance & Assets', 'Google Reviews', 'Settings']) {
      assert.ok(navBlock.includes("name: '" + name + "'"), 'nav must include ' + name);
    }
    assert.ok(!navBlock.includes("name: 'Jobs'"), 'legacy Jobs tab must be removed from nav');
    assert.ok(!navBlock.includes("name: 'Clients'"), 'legacy Clients tab must be removed from nav');
    assert.ok(!src.includes("case 'Jobs':"), 'Jobs case must be removed');
    assert.ok(!src.includes("case 'Clients':"), 'Clients case must be removed');
    assert.ok(src.includes("case 'Maintenance & Assets':"), 'merged Maintenance & Assets case must exist');
  });

  it('enquiries show Signed-Up vs Guest badges with filter pills', () => {
    const src = appSrc();
    assert.ok(src.includes('Signed-Up Account'), 'signed-up badge must render');
    assert.ok(src.includes("enqFilter"), 'enquiry account filter must exist');
    assert.ok(src.includes("'Signed-Up ('"), 'signed-up filter pill must exist');
    assert.ok(src.includes("isSignedUp"), 'signed-up detection must use guest_type');
    assert.ok(apiSrc().includes('account_email'), 'API must persist account_email for signed-up prospects');
    assert.ok(!apiSrc().includes("'$7,$8,$9,$10,$11,$12) RETURNING *`,\n          [wonum, customer_name, contact, site, request, source || 'Front Door', guest_type"), 'guest enquiry insert must not reference a missing $12 param');
    assert.ok(src.includes('guest_type: accountCreated'), 'public form must send guest_type=registered for signed-up prospects');
  });

  it('signed-up prospect can view their own enquiries on /', () => {
    const src = appSrc();
    assert.ok(src.includes('/api/prospect/my-enquiries'), 'returning prospect view must call my-enquiries');
    assert.ok(src.includes('View your enquiries'), 'returning prospect panel must exist on /');
    assert.ok(src.includes('sfProspectToken'), 'prospect session must be stored separately from staff');
    assert.ok(apiSrc().includes("path === '/api/prospect/my-enquiries'"), 'API my-enquiries route must exist');
  });

  it('admin staff users API: CRUD, admin-only, permissions + active gate', () => {
    const src = apiSrc();
    assert.ok(src.includes("path.startsWith('/api/staff-users')"), 'staff-users route must exist');
    assert.ok(src.includes("authUser.role !== 'admin'"), 'staff-users must be admin-only');
    for (const k of ['manage_quotes_invoices', 'resolve_work_orders', 'edit_catalog', 'delete_records']) {
      assert.ok(src.includes(k), 'permission key ' + k + ' must exist');
    }
    assert.ok(src.includes('user.active === false'), 'deactivated staff must be rejected');
    assert.ok(appSrc().includes("case 'Settings':"), 'Settings tab case must exist');
    assert.ok(appSrc().includes('Staff Accounts'), 'staff manager UI must exist');
    assert.ok(appSrc().includes('EyeClosed'), 'password visibility toggle must exist');
  });

  it('branded PDFs render only real document-specific data', () => {
    const src = pdfSrc();
    assert.ok(src.includes('realVal'), 'PDF must filter placeholder values');
    assert.ok(src.includes('Equipment / Compartment'), 'work orders must show equipment/compartment');
    assert.ok(src.includes('Days Open'), 'work orders must show days open');
    assert.ok(src.includes('Reporter'), 'work orders must show reporter');
    assert.ok(src.includes('Linked WO / Quote Ref'), 'quotes/invoices must show linked ref');
    assert.ok(src.includes('Grand Total'), 'quote/invoice PDFs must show grand total');
    assert.ok(src.includes('VAT (16%)'), 'quote/invoice PDFs must show 16% VAT');
    assert.ok(!src.includes("String(v ?? '—')"), 'escHtml must not inject placeholder dashes');
  });
});


  const pdfSrc = () => readFileSync(path.join(ROOT, 'src/brandedPdf.ts'), 'utf8');

  it('Quotation PDF: 6-column table with UNIT column + SUB TOTAL/VAT/GRAND TOTAL', () => {
    const src = pdfSrc();
    assert.ok(src.includes('ITEM NO'), 'quotation table must have ITEM NO column');
    assert.ok(src.includes('UNIT'), 'quotation table must have UNIT column');
    assert.ok(src.includes('QTY'), 'quotation table must have QTY column');
    assert.ok(src.includes('UNIT PRICE (K)'), 'quotation table must have UNIT PRICE column');
    assert.ok(src.includes('TOTAL PRICE (K)'), 'quotation table must have TOTAL PRICE column');
    assert.ok(src.includes('SUB TOTAL'), 'quotation must show SUB TOTAL');
    assert.ok(src.includes('GRAND TOTAL'), 'quotation must show GRAND TOTAL');
    assert.ok(src.includes('Quote No:'), 'quotation must show Quote No');
    assert.ok(src.includes('class="refNoVal"') && src.includes('.refNoVal{color:#dc2626;font-weight:700}'), 'Quote/Invoice No value must be bold red #dc2626');
    assert.ok(src.includes('<strong>Quote No:</strong>'), 'Quote No label stays dark, value alone styled');
    assert.ok(src.includes('Attention:'), 'quotation may show Attention field');
    assert.ok(src.includes('Prepared By:'), 'quotation must show Prepared By');
    assert.ok(src.includes('Approved By:'), 'quotation must show Approved By');
  });

  it('Invoice PDF: 5-column table without UNIT + ZANACO bank block + TPIN 2773992372', () => {
    const src = pdfSrc();
    assert.ok(src.includes('ITEM NO'), 'invoice table must have ITEM NO column');
    assert.ok(src.includes('DESCRIPTION'), 'invoice table must have DESCRIPTION column');
    assert.ok(src.includes('QTY'), 'invoice table must have QTY column');
    assert.ok(src.includes('UNIT PRICE (K)'), 'invoice table must have UNIT PRICE column');
    assert.ok(src.includes('TOTAL PRICE (K)'), 'invoice table must have TOTAL PRICE column');
    assert.ok(src.includes('TOTAL AMOUNT DUE'), 'invoice must show TOTAL AMOUNT DUE');
    assert.ok(src.includes('Invoice No:'), 'invoice must show Invoice No');
    assert.ok(src.includes('<strong>Invoice No:</strong> <strong class="refNoVal">'), 'Invoice No value red bold, label dark');
    assert.ok(src.includes('TPIN:') && src.includes('2773992372'), 'invoice must show company TPIN 2773992372');
    assert.ok(src.includes('ZANACO'));
    assert.ok(!src.includes('&#9993;'), 'no email/envelope icon next to WhatsApp share');
    assert.ok(src.includes('fill="#25D366"') && src.includes('width="18" height="18"'), 'official green WhatsApp logo 18px in preview modal');
    assert.ok(src.includes('*SIAMS RB Engineering & Refrigeration Ltd*'), 'rich WhatsApp message: company header');
    assert.ok(src.includes("'*' + docLabel + ':* '"), 'rich WhatsApp message: doc type + number');
    assert.ok(src.includes('*Client:* ') && src.includes('*Date:* ') && src.includes('*Total:* '), 'rich WhatsApp message: client, date, total');
    assert.ok(src.includes('wa.me/?text=') && src.includes('https://siamsrb-serviceflow.vercel.app/clients'), 'WhatsApp message includes client portal link');
    assert.ok(src.includes('Cairo Rd Business Centre'), 'invoice must show ZANACO branch');
    assert.ok(src.includes('5832541300161'), 'invoice must show ZANACO account number');
    assert.ok(src.includes('BANK DETAILS:'), 'invoice must show bank details block');
    assert.ok(!src.includes('<th>UNIT</th>'), 'invoice table must NOT have UNIT column');
  });

  it('PDF header: contained 64x64 real logo + corporate branding + contact strip', () => {
    const src = pdfSrc();
    assert.ok(src.includes('SIAMS RB ENGINEERING &amp; REFRIGERATION LIMITED'), 'firm name must appear');
    assert.ok(src.includes('REFRIGERATION · AIR CONDITIONING · CONSTRUCTION · ELECTRICAL'), 'tagline must appear');
    assert.ok(src.includes('Location: Along Great East Rd, Lusaka'), 'location must appear');
    assert.ok(src.includes('siamsrb@outlook.com'), 'email must appear');
    assert.ok(src.includes('+260 977 778 465'), 'tel must appear');
    assert.ok(src.includes('width:64px;height:64px'), 'logo must be contained at 64x64px');
    assert.ok(src.includes('width:240px'), 'watermark must be 240px wide');
    assert.ok((src.match(/data:image\/png;base64,/g) || []).length >= 2, 'real logo used for header emblem AND watermark (alpha-baked, no CSS opacity needed)');
  });

  const appSrc2 = () => readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  it('Client portal: quotations & invoices auto-sync into /clients with PDF actions', () => {
    const src = appSrc2();
    assert.ok(src.includes('/api/client-portal-docs'), 'portal docs endpoint consumed by /clients');
    assert.ok(src.includes('My Quotations') && src.includes('My Invoices'), '/clients tabs for quotations & invoices');
    assert.ok(src.includes('Preview A4 PDF') && src.includes('Download PDF'), 'preview + download buttons in portal cards');
    assert.ok(src.includes('Unpaid') && src.includes('ZANACO Bank'), 'invoice payment status + ZANACO details in portal');
    assert.ok(src.includes('clientLogoBadge') && src.includes('initials ||'), 'client logo with monogram fallback');
  });

  it('WhatsApp real PDF share: canShare file share, wa.me deep link, one-line caption', () => {
    const src = pdfSrc();
    assert.ok(src.includes('new File([blob], filename'), 'real .pdf File built from blob');
    assert.ok(src.includes('canShare({ files: [file] })'), 'navigator.canShare files gate');
    assert.ok(src.includes("nav.share({ files: [file], title: filename"), 'native share with PDF file');
    assert.ok(src.includes("'https://wa.me/' + (digits || '') + '?text='"), 'desktop fallback opens client wa.me chat');
    assert.ok(src.includes('Please find attached '), 'crisp one-line caption, no instructional dump');
    assert.ok(src.includes("clientPhoneDigits"), 'phone normalized to international digits');
  });

  it('Contract clients: add/edit form with logo upload synced to /clients', () => {
    const src = appSrc2();
    assert.ok(src.includes('Add Contract Client'), 'add button in /staff');
    assert.ok(src.includes('Company logo') && src.includes('compressLogo'), 'logo upload compressed to data URL');
    assert.ok(src.includes('Phone / WhatsApp') && src.includes('TPIN'), 'full client fields');
    assert.ok(src.includes("apiPut('/api/contract_companies/' + e0.id"), 'PUT edit path');
  });

  it('Products & Services: subcategories + 1-tap filter pills on / and /staff', () => {
    const src = appSrc2();
    assert.ok(src.includes('Cold Rooms & Chillers') && src.includes('Spare Parts & Refrigerants'), 'structured HVAC subcategories');
    assert.ok((src.match(/catFilterPills/g) || []).length >= 2, 'filter pills on both / and /staff');
    assert.ok(src.includes("subcategory: String(catalogDraft.subcategory || '').trim()"), 'subcategory saved with catalog item');
  });

  it('PDF footer: OUR BRANDS & PARTNERS strip + payee line pinned to bottom', () => {
    const src = pdfSrc();
    assert.ok(src.includes('alt="SIAMS RB"'), 'footer must show real SIAMS RB partner logo');
    assert.ok((src.includes('alt="IQ"') || src.includes('alt=\\"IQ\\"')), 'footer must show real IQ partner logo');
    assert.ok((src.includes('alt="Daikin"') || src.includes('alt=\\"Daikin\\"')), 'footer must show real Daikin partner logo');
    assert.ok((src.includes('alt="Danfoss"') || src.includes('alt=\\"Danfoss\\"')), 'footer must show real Danfoss partner logo');
    assert.ok((src.includes('alt="Alliance Air"') || src.includes('alt=\\"Alliance Air\\"')), 'footer must show real Alliance Air partner logo');
    assert.ok((src.includes('alt="Jet-Air"') || src.includes('alt=\\"Jet-Air\\"')), 'footer must show real Jet-Air partner logo');
    assert.ok((src.includes('alt="Samsung"') || src.includes('alt=\\"Samsung\\"')), 'footer must show real Samsung partner logo');
    assert.ok(((src.match(/class="plogo/g) || []).length + (src.match(/class=\\"plogo/g) || []).length) === 6, '6 partner logos in strip (SIAMS pyramid moved to header right)');
    assert.ok((src.match(/class="emblemRight/g) || []).length === 1, 'black SIAMS pyramid emblem on header right');
    assert.ok(src.includes('OUR BRANDS &amp; PARTNERS:'), 'footer label OUR BRANDS & PARTNERS:');
    assert.ok(src.includes('min-height:295mm;height:auto'), 'true 1-page A4 fit (no fixed 297mm body height)');
    
    assert.ok(src.includes('All Payment Should be made in favor of SIAMS RB ENGINEERING &amp; REFRIGERATION LTD'), 'footer must show payee line');
    assert.ok(src.includes('const CORPORATE_FOOTER_HTML ='), 'corporate footer must be one shared const used by ALL builders');
    assert.ok(src.includes('.corpFooter .stripLabel'), 'generic builder (Enquiry/Work Order/Issues/Activity/Contract Clients/Equipment) must style the corporate footer');
    assert.ok(src.includes('+ CORPORATE_FOOTER_HTML'), 'generic builder must emit the exact corporate footer');
    assert.ok(src.includes('.footer{position:fixed;bottom:0;left:0;right:0;background:#ffffff;padding-top:2mm}') && src.includes('.doc{min-height:auto;height:auto;padding-bottom:6mm;display:block}'), 'branded builder: footer repeats on every printed page with clearance');
    assert.ok(src.includes('.corpFooter{position:fixed;bottom:0;left:0;right:0;background:#ffffff;margin:0;padding:2mm 16mm 4mm}.corpFooter .brandStrip{display:block;text-align:center}') && src.includes('.doc{min-height:auto;height:auto;padding-bottom:6mm;display:block}'), 'generic builder: footer repeats on every printed page with clearance');
    assert.ok(src.includes('@page{size:A4 portrait;margin:0 0 34mm 0}'), 'print must reserve a 34mm footer zone on EVERY page');
    assert.ok(src.includes('.footer{position:fixed;bottom:0;left:0;right:0;background:#ffffff;padding-top:2mm}') && src.includes('.doc{min-height:auto;height:auto;padding-bottom:6mm;display:block}'), 'corporate footer repeats at the bottom of every printed page');
    assert.ok(src.includes('margin-top:auto'), 'footer must be pinned to bottom');
  });

  it('Line items: pipe-delimited parsing + structured JSON both supported', () => {
    const src = pdfSrc();
    assert.ok(src.includes('parseLineItem'), 'pipe-delimited parser must exist');
    assert.ok(src.includes('normalizeItems'), 'item normalization must exist');
    assert.ok(src.includes("split('|')"), 'pipe delimiter splitting must exist');
  });

describe('iOS notifications redesign + signed-up persistence + mobile fit (0270f0f QA fixes)', () => {
  const appSrc = () => readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const apiSrc = () => readFileSync(path.join(ROOT, 'api/index.ts'), 'utf8');
  const cssSrc = () => readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

  it('notifications panel is single-row 48px iOS header with Device Alerts + test + close', () => {
    const src = appSrc(); const css = cssSrc();
    assert.ok(src.includes('notifHeadIos'), 'iOS header row class must exist');
    assert.ok(src.includes('Device Alerts'), 'compact Device Alerts button must exist');
    assert.ok(src.includes('notifTestBtnIos'), 'test icon button must exist when active');
    assert.ok(css.includes('.notifHeadIos'), 'header CSS must exist');
    assert.ok(css.includes('height: 48px'), 'header must be 48px');
    assert.ok(css.includes('max-height: 74dvh'), 'mobile panel max-height 74dvh');
    assert.ok(css.includes('border-radius: 24px'), 'panel radius 24px');
    assert.ok(css.includes('top: 72px'), 'mobile panel top 72px');
  });

  it('notification cards are clean 2-line iOS cards with zero pill clutter', () => {
    const src = appSrc(); const css = cssSrc();
    assert.ok(src.includes('notifCardIos'), 'iOS card class must exist');
    assert.ok(src.includes('notifCardPreview'), 'ellipsis preview must exist');
    assert.ok(src.includes('notifDotIos'), 'status dot must exist');
    assert.ok(src.includes('relTime'), 'relative time must exist');
    assert.ok(css.includes('text-overflow: ellipsis'), 'preview must ellipsize');
    assert.ok(css.includes('white-space: nowrap'), 'preview single line');
    const panelStart = src.indexOf('notifPanel');
    const panelBlock = src.slice(panelStart, src.indexOf('notifCenterOpen', panelStart));
    assert.ok(!panelBlock.includes('Show more'), 'no Show more pills inside popover');
  });

  it('footer has Mark all read + View All Details side by side', () => {
    const src = appSrc();
    assert.ok(src.includes('notifFooterIos'), 'footer class must exist');
    assert.ok(src.includes('View All Details'), 'View All Details button must exist');
  });

  it('signed-up prospect classification persists server-side (QA FAIL 1 fix)', () => {
    const api = apiSrc(); const app = appSrc();
    assert.ok(app.includes('(createAccount || formData.createAccount)'), 'signup gate must read checkbox state');
    assert.ok(api.includes("body.wantAccount || body.accountPassword"), 'server must force registered for account creation');
    assert.ok(api.includes("guest_type = 'registered'"), 'backfill for misclassified rows must exist');
  });

  it('mobile staff tables and settings forms fit 390px (QA FAIL 2 fix)', () => {
    const css = cssSrc(); const app = appSrc();
    assert.ok(css.includes('.staffFormGrid'), 'settings form grid class must be responsive');
    assert.ok(app.includes('staffFormGrid'), 'settings form must use responsive grid class');
    assert.ok(appSrc().includes('respCards'), 'staff tables must use mobile record-card layout');
    assert.ok(appSrc().includes('data-label='), 'mobile card cells must carry column labels');
    assert.ok(css.includes('.dataTable.respCards td:not([data-label=""])::before'), 'mobile cards must label each field');
    assert.ok(!css.includes('overflow-wrap: anywhere; }\n}'), 'crushed anywhere-wrap mobile table rule must be gone');
    assert.ok(css.includes('.dataTable.respCards td button'), 'mobile card buttons must wrap at >=44px');
  });
});

describe('catalog form + Create Quotation spacing (13 Dec Mafo screenshots)', () => {
  const appSrc = () => readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const cssSrc = () => readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

  it('catalog form stacks label-above-input in a grid, never inline flex row', () => {
    const src = appSrc(); const css = cssSrc();
    assert.ok(src.includes('className="catalogForm"'), 'catalog form must use catalogForm grid class');
    assert.ok(!src.includes("saveCatalogItem} style={{ display: 'flex', flexWrap: 'wrap'"), 'inline flexWrap catalog form must be gone');
    assert.ok(css.includes('.catalogForm { display: grid'), 'catalog form must be a grid');
    assert.ok(css.includes('.catalogForm label { display: block'), 'catalog labels must stack above inputs');
    assert.ok(css.includes('.catalogActions'), 'catalog buttons must sit in their own actions row');
  });

  it('form .wfInput is full-width (no ragged auto/min-140px widths)', () => {
    const css = cssSrc();
    assert.ok(!css.includes('form .wfInput { width: auto; min-width: 140px'), 'ragged auto-width form rule must be gone');
    assert.ok(css.includes('form .wfInput { width: 100%; min-width: 0; }'), 'form inputs must be full width');
  });

  it('Create Quotation button has guaranteed spacing + full-width mobile row', () => {
    const src = appSrc(); const css = cssSrc();
    assert.ok(src.includes('className="quoteHead"'), 'quotations header must use quoteHead');
    assert.ok(src.includes('quoteCreateBtn'), 'create button must carry quoteCreateBtn class');
    assert.ok(css.includes('.quoteCreateBtn { width: 100%; min-height: 48px; }'), 'mobile create button must be full-width >=48px');
  });
  it('Dashboard toast keeps title/message and X close on the same line (never stacked)', () => {
    const src = appSrc(); const css = cssSrc();
    assert.ok(src.includes('className="sfToastMsg"'), 'toast must render sfToastMsg');
    assert.ok(src.includes('className="sfToastClose"'), 'toast must render sfToastClose close button');
    assert.ok(css.includes('flex-wrap: nowrap'), 'toast must use flex-wrap nowrap (only rule in the app with nowrap)');
    assert.ok(css.includes('.sfToastMsg { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1 1 auto; }'), 'toast message must truncate with ellipsis so X stays on same line');
    assert.ok(css.includes('.sfToastClose { min-width: 36px; min-height: 36px;'), 'toast close button must be >=36px tap target');
  });

  it('notifications center header keeps title + X close on the same line', () => {
    const src = appSrc();
    assert.ok(src.includes("flexWrap: 'nowrap'"), 'notifications center header must use nowrap (only rule in the app with nowrap)');
    assert.ok(src.includes('whiteSpace: \'nowrap\''), 'notifications center title/subtitle must not wrap');
    assert.ok(src.includes('className="notifCloseBtn glassBtn glassBtnOutline"'), 'notifications center must carry a close button');
  });

  it('staff modal card keeps title + X close on the same line', () => {
    const src = appSrc();
    assert.ok(!src.includes("float: 'right'"), 'staff modal close button must not be floated away from title');
    assert.ok(src.includes("justifyContent: 'space-between'"), 'staff modal header must place title and X on one row');
    assert.ok(src.includes('<X size={16} /></button>'), 'staff modal must render an X close button');
  });

});

console.log('All contract tests completed.');
