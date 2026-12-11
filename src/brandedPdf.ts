export const escHtml = (v: any) => String(v ?? '—').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export type BrandedPdfData = {
  title: string;
  docType?: string;
  refNo: string;
  client: string;
  clientLabel?: string;
  site?: string;
  contact?: string;
  status: string;
  created: string;
  section?: string;
  problem: string;
  extraRows?: Array<[string, string]>;
  lines?: string[];
  generatedAt?: string;
};

export function buildBrandedPdfHtml(d: BrandedPdfData): string {
  const logoUrl = (typeof window !== 'undefined' ? window.location.origin : '') + '/siams-logo.png';
  const gen = escHtml(d.generatedAt || new Date().toLocaleString('en-GB'));
  const extra = (d.extraRows || []).map(([k, v]) => `<tr><th>${escHtml(k)}</th><td>${escHtml(v)}</td></tr>`).join('');
  const lines = (d.lines || []).map(l => `<div class="line">${escHtml(l)}</div>`).join('');
  const rows = `
    <tr><th>Document Type</th><td>${escHtml(d.docType || d.title)}</td></tr>
    <tr><th>Work Order / Reference</th><td><strong>${escHtml(d.refNo)}</strong></td></tr>
    <tr><th>${escHtml(d.clientLabel || 'Client / Prospect')}</th><td>${escHtml(d.client)}</td></tr>
    ${d.site ? `<tr><th>Site / Branch</th><td>${escHtml(d.site)}</td></tr>` : ''}
    ${d.contact ? `<tr><th>Contact</th><td>${escHtml(d.contact)}</td></tr>` : ''}
    <tr><th>Status</th><td>${escHtml(d.status)}</td></tr>
    <tr><th>Timestamp</th><td>${escHtml(d.created)}</td></tr>
    ${d.section ? `<tr><th>Section</th><td>${escHtml(d.section)}</td></tr>` : ''}
    ${extra}`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(d.refNo)} — SIAMS RB ${escHtml(d.title)}</title><style>
*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;margin:0;background:#e8eef4;color:#0b1220}
.doc{max-width:780px;margin:28px auto;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 18px 50px rgba(4,7,15,.22);border:1px solid #d7e3ef}
.stripe{height:10px;background:linear-gradient(90deg,#2d6daa 0%,#24a5a0 55%,#1ea155 100%)}
.head{display:flex;align-items:center;gap:18px;padding:26px 32px 18px;border-bottom:2px solid #eef3f8}
.head img{width:96px;height:96px;object-fit:cover;border-radius:50%;background:#fff;border:3px solid #24a5a0;flex-shrink:0}
.brand h1{margin:0;font-size:26px;color:#2d6daa;letter-spacing:.2px}.brand .sub{margin:4px 0 0;color:#24a5a0;font-weight:700;font-size:14px;text-transform:uppercase;letter-spacing:1.2px}
.brand .reg{margin:6px 0 0;color:#5b6b7c;font-size:12px;line-height:1.5}
.ref{margin:18px 32px 0;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.badge{display:inline-block;background:#2d6daa;color:#fff;font-weight:700;padding:8px 14px;border-radius:999px;font-size:13px}
.gen{color:#5b6b7c;font-size:12px}
h2.title{margin:16px 32px 0;font-size:20px;color:#0b1220}
.grid{margin:16px 32px;border:1px solid #dbeafe;border-radius:14px;overflow:hidden}
table{width:100%;border-collapse:collapse;font-size:14px}th{background:#eff6ff;color:#2d6daa;width:34%;text-align:left;padding:11px 14px;border-bottom:1px solid #dbeafe;vertical-align:top}td{padding:11px 14px;border-bottom:1px solid #eef3f8}
.tracker{margin:0 32px;background:#f0fbf7;border:1px solid #1ea155;border-radius:14px;padding:16px 18px}
.tracker b{color:#177245}.steps{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.step{background:#fff;border:1px solid #bfe6d2;color:#177245;font-size:12px;font-weight:700;padding:6px 10px;border-radius:999px}
.problem{margin:18px 32px;background:#fff8ec;border-left:6px solid #24a5a0;border-radius:10px;padding:16px 18px}
.problem h3{margin:0 0 8px;color:#2d6daa;font-size:14px;text-transform:uppercase;letter-spacing:.8px}.problem p{margin:0;line-height:1.6;white-space:pre-wrap}
.lines{margin:0 32px}.line{padding:8px 0;border-bottom:1px dashed #dbeafe;font-size:14px}
.sigs{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin:28px 32px 8px}.sig{border-top:2px solid #2d6daa;padding-top:10px;font-size:12px;color:#5b6b7c}.sig b{display:block;color:#0b1220;font-size:13px;margin-bottom:4px}
.foot{margin:22px 0 0;background:#04070f;color:#dbeafe;text-align:center;padding:18px 24px;font-size:12px;line-height:1.6}.foot strong{color:#fff}.foot .stripe2{height:6px;background:linear-gradient(90deg,#2d6daa,#24a5a0,#1ea155);margin:-18px -24px 14px}
@media print{body{background:#fff}.doc{margin:0 auto;box-shadow:none;border:none;border-radius:0;max-width:780px}}
</style></head><body><div class="doc">
<div class="stripe"></div>
<div class="head"><img src="${logoUrl}" alt="SIAMS RB"><div class="brand"><h1>SIAMS RB</h1><p class="sub">Engineering &amp; Refrigeration</p><p class="reg">Lusaka, Zambia · Engineering, Refrigeration &amp; Maintenance Services<br>Work Orders · Quotations · Invoices · Contract Client Support</p></div></div>
<div class="ref"><span class="badge">Ref: ${escHtml(d.refNo)}</span><span class="gen">Generated ${gen}</span></div>
<h2 class="title">${escHtml(d.title)}</h2>
<div class="grid"><table><tbody>${rows}</tbody></table></div>
<div class="tracker"><b>SLA &amp; Status Tracker</b><div>Status: <strong>${escHtml(d.status)}</strong> · Logged: ${escHtml(d.created)}</div><div class="steps"><span class="step">Received</span><span class="step">Assigned</span><span class="step">In Progress</span><span class="step">Resolved</span></div></div>
<div class="problem"><h3>Fault / Scope Description</h3><p>${escHtml(d.problem)}</p></div>
${lines ? `<div class="lines">${lines}</div>` : ''}
<div class="sigs"><div class="sig"><b>Technician</b>Signature / Date</div><div class="sig"><b>Client Authorization</b>Signature / Date</div></div>
<div class="foot"><div class="stripe2"></div><strong>SIAMS RB Engineering &amp; Refrigeration — Lusaka, Zambia</strong><br>Thank you for your business. Please quote reference ${escHtml(d.refNo)} in all correspondence.</div>
</div></body></html>`;
}

export function openBrandedPdf(d: BrandedPdfData) {
  const html = buildBrandedPdfHtml(d);
  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 600); }
  else { const url = URL.createObjectURL(new Blob([html], { type: 'text/html' })); window.open(url, '_blank'); }
}
