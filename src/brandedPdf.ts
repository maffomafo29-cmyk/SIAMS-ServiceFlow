export const escHtml = (v: any) => String(v ?? '—').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export type BrandedPdfItem = {
  description: string;
  quantity?: string | number;
  unit?: string;
  unitPrice?: string | number;
  total?: string | number;
};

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
  items?: BrandedPdfItem[];
  generatedAt?: string;
};

export function buildBrandedPdfHtml(d: BrandedPdfData): string {
  const logoUrl = (typeof window !== 'undefined' ? window.location.origin : '') + '/siams-logo.png';
  const generated = escHtml(d.generatedAt || new Date().toLocaleString('en-GB'));

  const clientRows = [
    `<tr><th>${escHtml(d.clientLabel || 'Client / Prospect')}</th><td>${escHtml(d.client)}</td></tr>`,
    d.site ? `<tr><th>Site / Branch</th><td>${escHtml(d.site)}</td></tr>` : '',
    d.contact ? `<tr><th>Contact</th><td>${escHtml(d.contact)}</td></tr>` : '',
  ].join('');

  const extra = (d.extraRows || []).map(([k, v]) => `<tr><th>${escHtml(k)}</th><td>${escHtml(v)}</td></tr>`).join('');
  const docRows = [
    `<tr><th>Document Type</th><td>${escHtml(d.docType || d.title)}</td></tr>`,
    `<tr><th>Work Order / Reference</th><td><strong>${escHtml(d.refNo)}</strong></td></tr>`,
    `<tr><th>Status</th><td>${escHtml(d.status)}</td></tr>`,
    `<tr><th>Date / Timestamp</th><td>${escHtml(d.created)}</td></tr>`,
    d.section ? `<tr><th>Section</th><td>${escHtml(d.section)}</td></tr>` : '',
    extra,
  ].join('');

  let itemsHtml = '';
  if (d.items && d.items.length > 0) {
    const body = d.items.map(it => `<tr><td>${escHtml(it.description)}</td><td class="num">${escHtml(it.quantity ?? '1')}</td><td class="num">${escHtml(it.unitPrice ?? '—')}</td><td class="num">${escHtml(it.total ?? '—')}</td></tr>`).join('');
    itemsHtml = `<h3 class="sec">Itemised Detail (ZMW)</h3><table class="items"><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Unit Price (K)</th><th class="num">Amount (K)</th></tr></thead><tbody>${body}</tbody></table>`;
  } else if (d.lines && d.lines.length > 0) {
    const body = d.lines.map(l => `<tr><td>${escHtml(l)}</td></tr>`).join('');
    itemsHtml = `<h3 class="sec">Itemised Detail (ZMW)</h3><table class="items"><tbody>${body}</tbody></table>`;
  }

  return '<!doctype html><html><head><meta charset="utf-8"><title>' + escHtml(d.refNo) + ' — SIAMS RB ' + escHtml(d.title) + '</title><style>'
    + '*{box-sizing:border-box}'
    + 'body{font-family:Arial,Helvetica,sans-serif;margin:0;background:#ffffff;color:#111827}'
    + '.doc{max-width:780px;margin:24px auto;background:#ffffff;color:#111827;border:1px solid #cbd5e1;border-radius:0;box-shadow:none;padding:0 0 28px}'
    + '.rule{height:3px;background:linear-gradient(90deg,#2d6daa 0%,#24a5a0 55%,#1ea155 100%)}'
    + '.head{display:flex;align-items:center;gap:18px;padding:18px 32px 12px;border-bottom:1px solid #cbd5e1}'
    + '.head img{width:92px;height:92px;object-fit:cover;border-radius:0;background:#ffffff;flex-shrink:0}'
    + '.brand h1{margin:0;font-size:26px;color:#111827;letter-spacing:.2px}'
    + '.brand .sub{margin:4px 0 0;color:#111827;font-weight:700;font-size:13px;text-transform:uppercase;letter-spacing:1.2px}'
    + '.brand .reg{margin:6px 0 0;color:#475569;font-size:12px;line-height:1.5}'
    + '.refbar{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;margin:16px 32px 0;padding-bottom:12px;border-bottom:2px solid #cbd5e1;font-size:13px;color:#111827}'
    + '.refbar strong{font-size:14px}'
    + '.refbar .gen{color:#475569;font-size:12px}'
    + 'h2.title{margin:20px 32px 0;font-size:20px;color:#111827;border-bottom:1px solid #cbd5e1;padding-bottom:8px}'
    + 'h3.sec{margin:16px 32px 6px;font-size:13px;text-transform:uppercase;letter-spacing:.8px;color:#111827}'
    + 'table{width:calc(100% - 64px);margin:8px 32px 0;border-collapse:collapse;font-size:14px;background:#ffffff}'
    + 'th,td{border:1px solid #cbd5e1;padding:7px 12px;text-align:left;vertical-align:top;background:#ffffff}'
    + 'th{width:34%;font-weight:700;color:#111827;background:#ffffff}'
    + 'td{color:#111827}'
    + 'table.items{width:calc(100% - 64px)}'
    + 'table.items th{width:auto;background:#ffffff}'
    + '.num{text-align:right}'
    + '.problem{margin:16px 32px 0;border:1px solid #cbd5e1;background:#ffffff;padding:14px 16px}'
    + '.problem h3{margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.8px;color:#111827}'
    + '.problem p{margin:0;line-height:1.6;white-space:pre-wrap}'
    + '.sigs{display:grid;grid-template-columns:1fr 1fr;gap:36px;margin:24px 32px 0}'
    + '.sig{border-top:1px solid #111827;padding-top:8px;font-size:12px;color:#475569}'
    + '.sig b{display:block;color:#111827;font-size:13px;margin-bottom:6px}'
    + '.foot{margin:20px 32px 0;border-top:1px solid #cbd5e1;padding-top:12px;text-align:center;font-size:12px;line-height:1.6;color:#475569}'
    + '.foot strong{color:#111827}'
    + '@media print{body{background:#ffffff}.doc{margin:0 auto;border:none;box-shadow:none;border-radius:0;max-width:780px}}'
    + '</style></head><body><div class="doc">'
    + '<div class="rule"></div>'
    + '<div class="head"><img src="' + logoUrl + '" alt="SIAMS RB"><div class="brand"><h1>SIAMS RB</h1><p class="sub">Engineering &amp; Refrigeration</p><p class="reg">Lusaka, Zambia · Engineering, Refrigeration &amp; Maintenance Services<br>Work Orders · Quotations · Invoices · Contract Client Support</p></div></div>'
    + '<div class="refbar"><span>Reference: <strong>' + escHtml(d.refNo) + '</strong></span><span>Generated: ' + generated + '</span></div>'
    + '<h2 class="title">' + escHtml(d.title) + '</h2>'
    + '<h3 class="sec">Client / Site Details</h3><table><tbody>' + clientRows + '</tbody></table>'
    + '<h3 class="sec">Work Order / Document Details</h3><table><tbody>' + docRows + '</tbody></table>'
    + '<div class="problem"><h3>Fault / Scope Description</h3><p>' + escHtml(d.problem) + '</p></div>'
    + itemsHtml
    + '<div class="sigs"><div class="sig"><b>Technician</b>Signature / Date</div><div class="sig"><b>Client Authorization</b>Signature / Date</div></div>'
    + '<div class="foot"><strong>SIAMS RB Engineering &amp; Refrigeration — Lusaka, Zambia</strong><br>Thank you for your business. Please quote reference ' + escHtml(d.refNo) + ' in all correspondence.</div>'
    + '</div></body></html>';
}

export function openBrandedPdf(d: BrandedPdfData) {
  const html = buildBrandedPdfHtml(d);
  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 600); }
  else { const url = URL.createObjectURL(new Blob([html], { type: 'text/html' })); window.open(url, '_blank'); }
}
