export const escHtml = (v: any) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// A value counts as real only when non-empty and not a placeholder dash/TBC.
export const realVal = (v: any) => {
  const t = String(v ?? '').trim();
  return t && t !== '—' && t !== '-' && !/^tbc$/i.test(t) ? t : '';
};
const money = (n: number) => 'K ' + (Math.round(n * 100) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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
  reporter?: string;
  equipment?: string;
  daysOpen?: string | number;
  linkedRef?: string;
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
    realVal(d.client) ? `<tr><th>${escHtml(d.clientLabel || 'Client / Prospect')}</th><td>${escHtml(d.client)}</td></tr>` : '',
    realVal(d.site) ? `<tr><th>Site / Branch</th><td>${escHtml(d.site)}</td></tr>` : '',
    realVal(d.contact) ? `<tr><th>Contact</th><td>${escHtml(d.contact)}</td></tr>` : '',
    realVal(d.reporter) ? `<tr><th>Reporter</th><td>${escHtml(d.reporter)}</td></tr>` : '',
    realVal(d.equipment) ? `<tr><th>Equipment / Compartment</th><td>${escHtml(d.equipment)}</td></tr>` : '',
  ].join('');

  const extra = (d.extraRows || []).filter(([, v]) => realVal(v)).map(([k, v]) => `<tr><th>${escHtml(k)}</th><td>${escHtml(v)}</td></tr>`).join('');
  const docRows = [
    `<tr><th>Document Type</th><td>${escHtml(d.docType || d.title)}</td></tr>`,
    `<tr><th>Work Order / Reference</th><td><strong>${escHtml(d.refNo)}</strong></td></tr>`,
    realVal(d.linkedRef) ? `<tr><th>Linked WO / Quote Ref</th><td>${escHtml(d.linkedRef)}</td></tr>` : '',
    realVal(d.status) ? `<tr><th>Status</th><td>${escHtml(d.status)}</td></tr>` : '',
    realVal(d.created) ? `<tr><th>Reported Date</th><td>${escHtml(d.created)}</td></tr>` : '',
    realVal(d.daysOpen) !== '' ? `<tr><th>Days Open</th><td>${escHtml(d.daysOpen)} day(s)</td></tr>` : '',
    realVal(d.section) ? `<tr><th>Section</th><td>${escHtml(d.section)}</td></tr>` : '',
    extra,
  ].join('');

  let itemsHtml = '';
  const numOf = (v: any) => { const n = parseFloat(String(v ?? '').replace(/[^0-9.-]/g, '')); return isNaN(n) ? null : n; };
  const cleanItems = (d.items || []).filter(it => realVal(it.description));
  if (cleanItems.length > 0) {
    const body = cleanItems.map(it => `<tr><td>${escHtml(it.description)}</td><td class="num">${escHtml(it.quantity ?? '1')}</td><td class="num">${realVal(it.unitPrice) ? escHtml(it.unitPrice) : ''}</td><td class="num">${realVal(it.total) ? escHtml(it.total) : ''}</td></tr>`).join('');
    itemsHtml = `<h3 class="sec">Itemised Detail (ZMW)</h3><table class="items"><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Unit Price (K)</th><th class="num">Amount (K)</th></tr></thead><tbody>${body}</tbody></table>`;
    const amt = cleanItems.map(it => { const t = numOf(it.total); if (t !== null) return t; const q = numOf(it.quantity) ?? 1; const u = numOf(it.unitPrice); return u !== null ? q * u : 0; });
    if (amt.some(n => n > 0)) {
      const sub = amt.reduce((a, b) => a + b, 0);
      const vat = Math.round(sub * 0.16 * 100) / 100;
      itemsHtml += `<table class="items"><tbody><tr><th>Subtotal</th><td class="num">${money(sub)}</td></tr><tr><th>VAT (16%)</th><td class="num">${money(vat)}</td></tr><tr><th>Grand Total</th><td class="num"><strong>${money(sub + vat)}</strong></td></tr></tbody></table>`;
    }
  } else if (d.lines && d.lines.length > 0) {
    const cleanLines = d.lines.filter(l => realVal(l));
    if (cleanLines.length) {
      const body = cleanLines.map(l => `<tr><td>${escHtml(l)}</td></tr>`).join('');
      itemsHtml = `<h3 class="sec">Itemised Detail (ZMW)</h3><table class="items"><tbody>${body}</tbody></table>`;
    }
  }

  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + escHtml(d.refNo) + ' — SIAMS RB ' + escHtml(d.title) + '</title><style>'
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
    + '@media (max-width:640px){.head{padding:14px 16px 10px;gap:12px}.head img{width:64px;height:64px}.brand h1{font-size:20px}.brand .sub{font-size:11px}h2.title{margin:16px 16px 0;font-size:17px}.refbar{margin:14px 16px 0}h3.sec{margin:14px 16px 6px}table{width:calc(100% - 32px);margin:8px 16px 0;font-size:13px}.problem{margin:14px 16px 0}.sigs{margin:20px 16px 0;grid-template-columns:1fr;gap:18px}.foot{margin:16px 16px 0}}'
    + '@media print{body{background:#ffffff}.doc{margin:0;padding:14mm 16mm;box-sizing:border-box;border:none;box-shadow:none;border-radius:0;max-width:780px}}' + '@page{size:A4 portrait;margin:0}'
    + '</style></head><body><div class="doc">'
    + '<div class="rule"></div>'
    + '<div class="head"><img src="' + logoUrl + '" alt="SIAMS RB"><div class="brand"><h1>SIAMS RB</h1><p class="sub">Engineering &amp; Refrigeration</p><p class="reg">Lusaka, Zambia · Engineering, Refrigeration &amp; Maintenance Services<br>Work Orders · Quotations · Invoices · Contract Client Support</p></div></div>'
    + '<div class="refbar"><span>Reference: <strong>' + escHtml(d.refNo) + '</strong></span><span>Generated: ' + generated + '</span></div>'
    + '<h2 class="title">' + escHtml(d.title) + '</h2>'
    + '<h3 class="sec">Client / Site Details</h3><table><tbody>' + clientRows + '</tbody></table>'
    + '<h3 class="sec">Work Order / Document Details</h3><table><tbody>' + docRows + '</tbody></table>'
    + (realVal(d.problem) && !/^no .* yet\.?$/i.test(String(d.problem).trim()) ? '<div class="problem"><h3>Fault / Scope Description</h3><p>' + escHtml(d.problem) + '</p></div>' : '')
    + itemsHtml
    + '<div class="sigs"><div class="sig"><b>Technician</b>Signature / Date</div><div class="sig"><b>Client Authorization</b>Signature / Date</div></div>'
    + '<div class="foot"><strong>SIAMS RB Engineering &amp; Refrigeration — Lusaka, Zambia</strong><br>Thank you for your business. Please quote reference ' + escHtml(d.refNo) + ' in all correspondence.</div>'
    + '</div></body></html>';
}

export function pdfFilenameFor(d: BrandedPdfData): string {
  const ref = String(d.refNo || 'document').replace(/[^A-Za-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '') || 'document';
  return ref.toUpperCase().startsWith('SIAMS-') ? ref + '.pdf' : 'SIAMS-' + ref + '.pdf';
}

let previewKeyHandler: ((e: KeyboardEvent) => void) | null = null;
let previewPrevOverflow = '';

export function closeBrandedPdfPreview() {
  const ov = document.getElementById('siamsPdfPreviewOverlay');
  if (ov) ov.remove();
  if (previewKeyHandler) { document.removeEventListener('keydown', previewKeyHandler); previewKeyHandler = null; }
  document.body.style.overflow = previewPrevOverflow || '';
}

function ppvToast(msg: string, ok: boolean) {
  const host = document.getElementById('siamsPdfPreviewOverlay');
  if (!host) return;
  const old = host.querySelector('.siamsPpvToast');
  if (old) old.remove();
  const t = document.createElement('div');
  t.className = 'siamsPpvToast ' + (ok ? 'siamsPpvToastOk' : 'siamsPpvToastErr');
  t.setAttribute('role', ok ? 'status' : 'alert');
  t.textContent = msg;
  host.appendChild(t);
  setTimeout(() => { if (t.parentNode) t.remove(); }, 6000);
}

async function exportPreviewPdf(iframe: HTMLIFrameElement, d: BrandedPdfData, btn: HTMLButtonElement) {
  const oldLabel = btn.textContent || 'Export PDF';
  btn.disabled = true;
  btn.textContent = 'Exporting PDF...';
  const filename = pdfFilenameFor(d);
  let holder: HTMLDivElement | null = null;
  try {
    const idoc = iframe.contentDocument;
    const srcEl = idoc ? idoc.querySelector('.doc') as HTMLElement | null : null;
    if (!srcEl) throw new Error('Preview document not ready yet — please wait a moment and try again.');
    const cssText = idoc && idoc.querySelector('style') ? (idoc.querySelector('style') as HTMLStyleElement).textContent || '' : '';
    // Render a 780px-wide clone in the main document so html2canvas lays the
    // formal A4 document out identically at every viewport width.
    holder = document.createElement('div');
    holder.setAttribute('aria-hidden', 'true');
    holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:780px;z-index:-1;pointer-events:none;background:#ffffff;';
    const st = document.createElement('style');
    st.textContent = cssText;
    holder.appendChild(st);
    const clone = srcEl.cloneNode(true) as HTMLElement;
    clone.style.margin = '0 auto';
    holder.appendChild(clone);
    document.body.appendChild(holder);
    const mod: any = await import('html2pdf.js');
    const html2pdfFn: any = mod && (mod.default || mod);
    await html2pdfFn()
      .set({
        margin: 0,
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] },
      })
      .from(clone)
      .save();
    ppvToast('\u2713 PDF exported \u2014 ' + filename, true);
  } catch (err) {
    console.error('SIAMS PDF export failed:', err);
    ppvToast('Export failed: ' + ((err as any) && (err as any).message ? (err as any).message : 'please use Print and choose \u201cSave as PDF\u201d.'), false);
  } finally {
    if (holder && holder.parentNode) holder.remove();
    btn.disabled = false;
    btn.textContent = oldLabel;
  }
}

/**
 * In-app Document Preview Modal: shows the formal SIAMS RB document inside
 * an iframe (srcDoc) with an Export PDF / Print / Close action bar.
 * View PDF anywhere in the app opens this preview instead of printing.
 */
export function openDocumentPreview(d: BrandedPdfData) {
  closeBrandedPdfPreview();
  const html = buildBrandedPdfHtml(d);
  const filename = pdfFilenameFor(d);

  const overlay = document.createElement('div');
  overlay.id = 'siamsPdfPreviewOverlay';
  overlay.className = 'siamsPpvOverlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Document Preview \u2014 ' + d.refNo);

  const panel = document.createElement('div');
  panel.className = 'siamsPpvPanel';

  const bar = document.createElement('div');
  bar.className = 'siamsPpvBar';
  bar.innerHTML =
    '<div class="siamsPpvTitle"><span class="siamsPpvEyebrow">Document Preview</span>'
    + '<span class="siamsPpvRef">' + escHtml(d.refNo) + '</span>'
    + '<span class="siamsPpvFile">' + escHtml(filename) + '</span></div>';

  const actions = document.createElement('div');
  actions.className = 'siamsPpvActions';

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'siamsPpvBtn siamsPpvBtnPrimary';
  exportBtn.textContent = 'Export PDF';

  const printBtn = document.createElement('button');
  printBtn.type = 'button';
  printBtn.className = 'siamsPpvBtn siamsPpvBtnGhost';
  printBtn.textContent = 'Print';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'siamsPpvBtn siamsPpvBtnClose';
  closeBtn.setAttribute('aria-label', 'Close document preview');
  closeBtn.textContent = '\u00d7';

  actions.appendChild(exportBtn);
  actions.appendChild(printBtn);
  actions.appendChild(closeBtn);
  bar.appendChild(actions);
  panel.appendChild(bar);

  const iframe = document.createElement('iframe');
  iframe.className = 'siamsPpvFrame';
  iframe.title = 'SIAMS RB \u2014 ' + d.refNo;
  iframe.setAttribute('srcdoc', html);
  panel.appendChild(iframe);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  previewPrevOverflow = document.body.style.overflow || '';
  document.body.style.overflow = 'hidden';

  exportBtn.addEventListener('click', () => { void exportPreviewPdf(iframe, d, exportBtn); });
  printBtn.addEventListener('click', () => {
    try {
      const cw = iframe.contentWindow;
      if (cw) { cw.focus(); cw.print(); }
    } catch { window.print(); }
  });
  closeBtn.addEventListener('click', closeBrandedPdfPreview);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeBrandedPdfPreview(); });
  previewKeyHandler = (e: KeyboardEvent) => { if (e.key === 'Escape') closeBrandedPdfPreview(); };
  document.addEventListener('keydown', previewKeyHandler);
  closeBtn.focus();
}

/** View PDF entry point used across the whole app: opens the in-app preview modal. */
export function openBrandedPdf(d: BrandedPdfData) {
  openDocumentPreview(d);
}
