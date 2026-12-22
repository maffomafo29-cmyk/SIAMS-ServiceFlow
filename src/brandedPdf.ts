export const escHtml = (v: any) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;');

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
  // Quotation / Invoice specific fields
  attention?: string;
  clientTpin?: string;
  docDate?: string;
  preparerName?: string;
};

const DDMMYYYY = (iso: string | undefined): string => {
  if (!iso) return new Date().toLocaleDateString('en-GB');
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `\${m[3]}/\${m[2]}/\${m[1]}`;
  try { return new Date(iso).toLocaleDateString('en-GB'); } catch { return String(iso); }
};

/* ------------------------------------------------------------------ */
/* Line-item normalization: structured JSON + legacy pipe-delimited   */
/* "Supply & install 18000 BTU split AC | each | 2 | K8500 | K17000" */
/* ------------------------------------------------------------------ */
const parseLineItem = (raw: any): BrandedPdfItem | null => {
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const it = raw as BrandedPdfItem;
    if (!realVal(it.description)) return null;
    return {
      description: escHtml(it.description),
      unit: realVal(it.unit) ? escHtml(it.unit) : '—',
      qty: realVal(it.quantity ?? it.qty ?? '1') || '1',
      unitPrice: realVal(it.unitPrice ?? it.unit_price ?? it.price) || '0.00',
      total: realVal(it.total ?? it.line_total ?? it.amount) || '0.00',
    };
  }
  if (typeof raw === 'string') {
    const parts = raw.split('|').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return null;
    const desc = parts[0];
    const rest = parts.slice(1);
    let unit = '—', qty = '1', unitPrice = '0.00', total = '0.00';
    if (rest.length >= 4) {
      unit = rest[0]; qty = rest[1]; unitPrice = rest[2].replace(/^K\s*/i, ''); total = rest[3].replace(/^K\s*/i, '');
    } else if (rest.length === 3) {
      qty = rest[0]; unitPrice = rest[1].replace(/^K\s*/i, ''); total = rest[2].replace(/^K\s*/i, '');
    } else if (rest.length === 2) {
      qty = rest[0]; unitPrice = rest[1].replace(/^K\s*/i, ''); total = (Number(qty) * Number(unitPrice)).toFixed(2);
    } else if (rest.length === 1) {
      unitPrice = rest[0].replace(/^K\s*/i, '');
    }
    return { description: escHtml(desc), unit, qty, unitPrice, total };
  }
  return null;
};

const normalizeItems = (items: any[] = []): BrandedPdfItem[] => {
  const out: BrandedPdfItem[] = [];
  for (const it of items) {
    const p = parseLineItem(it);
    if (p) out.push(p);
  }
  return out;
};

const computeTotals = (items: BrandedPdfItem[]) => {
  const num = (s: string | number | undefined) => {
    const n = parseFloat(String(s ?? '').replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };
  let sub = 0;
  for (const it of items) {
    const t = num(it.total);
    if (t > 0) { sub += t; }
    else { sub += num(it.qty) * num(it.unitPrice); }
  }
  const vat = Math.round(sub * 0.16 * 100) / 100;
  const grand = sub + vat;
  return { sub, vat, grand };
};

/* ------------------------------------------------------------------ */
/* Real SIAMS RB logo (inline base64, no fake SVGs)                    */
/* ------------------------------------------------------------------ */
// Real hosted SIAMS RB Engineering & Refrigeration logo from public/siams-logo.svg
const LOGO_DATA_URI = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyMDAgMjAwIiBzaGFwZS1yZW5kZXJpbmc9Imdlb21ldHJpY1ByZWNpc2lvbiI+CiAgPGRlZnM+CiAgICA8bGluZWFyR3JhZGllbnQgaWQ9ImxvZ29HcmFkIiB4MT0iMCUiIHkxPSIwJSIgeDI9IjEwMCUiIHkyPSIxMDAlIj4KICAgICAgPHN0b3Agb2Zmc2V0PSIwJSIgc3RvcC1jb2xvcj0iIzBiNWI5ZiIvPgogICAgICA8c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiMxMjMwNGIiLz4KICAgIDwvbGluZWFyR3JhZGllbnQ+CiAgICA8bGluZWFyR3JhZGllbnQgaWQ9ImFjY2VudEdyYWQiIHgxPSIwJSIgeTE9IjAlIiB4Mj0iMCUiIHkyPSIxMDAlIj4KICAgICAgPHN0b3Agb2Zmc2V0PSIwJSIgc3RvcC1jb2xvcj0iIzE2YTZhMCIvPgogICAgICA8c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiMwZTgxN2MiLz4KICAgIDwvbGluZWFyR3JhZGllbnQ+CiAgICA8ZmlsdGVyIGlkPSJnbGFzc1NoYWRvdyIgeD0iLTIwJSIgeT0iLTIwJSIgd2lkdGg9IjE0MCUiIGhlaWdodD0iMTQwJSI+CiAgICAgIDxmZUdhdXNzaWFuQmx1ciBpbj0iU291cmNlQWxwaGEiIHN0ZERldmlhdGlvbj0iOCIvPgogICAgICA8ZmVPZmZzZXQgZHg9IjAiIGR5PSI0IiByZXN1bHQ9Im9mZnNldGJsdXIiLz4KICAgICAgPGZlQ29tcG9uZW50VHJhbnNmZXI+CiAgICAgICAgPGZlRnVuY0EgdHlwZT0ibGluZWFyIiBzbG9wZT0iMC4yNSIvPgogICAgICA8L2ZlQ29tcG9uZW50VHJhbnNmZXI+CiAgICAgIDxmZU1lcmdlPgogICAgICAgIDxmZU1lcmdlTm9kZS8+CiAgICAgICAgPGZlTWVyZ2VOb2RlIGluPSJTb3VyY2VHcmFwaGljIi8+CiAgICAgIDwvZmVNZXJnZT4KICAgIDwvZmlsdGVyPgogIDwvZGVmcz4KICA8IS0tIEJhY2tncm91bmQgY2lyY2xlIC0tPgogIDxjaXJjbGUgY3g9IjEwMCIgY3k9IjEwMCIgcj0iOTAiIGZpbGw9InVybCgjbG9nb0dyYWQpIi8+CiAgPCEtLSBPdXRlciBhY2NlbnQgcmluZyAtLT4KICA8Y2lyY2xlIGN4PSIxMDAiIGN5PSIxMDAiIHI9IjgyIiBmaWxsPSJub25lIiBzdHJva2U9InVybCgjYWNjZW50R3JhZCkiIHN0cm9rZS13aWR0aD0iNiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+CiAgPCEtLSBJbm5lciBjb2xkIGJsdWUgYWNjZW50IC0tPgogIDxjaXJjbGUgY3g9IjEwMCIgY3k9IjEwMCIgcj0iNDUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZmZmZiIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2Utb3BhY2l0eT0iMC4zIi8+CiAgPCEtLSBSZWZyaWdlcmF0aW9uIHNub3dmbGFrZSAvIGNvb2xpbmcgc3ltYm9sIC0tPgogIDxwYXRoIGQ9Ik0gMTAwIDM1IEwgMTAwIDY1IE0gMTAwIDEzNSBMIDEwMCAxNjUgTSAzNSAxMDAgTCA2NSAxMDAgTSAxMzUgMTAwIEwgMTY1IDEwMCIgc3Ryb2tlPSIjZmZmZmZmIiBzdHJva2Utd2lkdGg9IjMiIHN0cm9rZS1vcGFjaXR5PSIwLjQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPgogIDxwYXRoIGQ9Ik0gNzAgNzAgTCA5MCA5MCBNIDExMCA5MCBMIDEzMCA3MCBNIDcwIDEzMCBMIDkwIDExMCBNIDExMCAxMTAgTCAxMzAgMTMwIiBzdHJva2U9IiNmZmZmZmYiIHN0cm9rZS13aWR0aD0iMyIgc3Ryb2tlLW9wYWNpdHk9IjAuMyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+CiAgPCEtLSBTSUFNUyB0ZXh0IC0tPgogIDx0ZXh0IHg9IjEwMCIgeT0iMTM1IiBmb250LWZhbWlseT0iJ0lCTSBQbGV4IFNhbnMnLCBBcmlhbCwgc2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNiIgZm9udC13ZWlnaHQ9IjcwMCIgZmlsbD0iI2ZmZmZmZiIgdGV4dC1hbmNob3I9Im1pZGRsZSIgbGV0dGVyLXNwYWNpbmc9IjAuMDhlbSI+U0lBTVM8L3RleHQ+CiAgPHRleHQgeD0iMTAwIiB5PSIxNTUiIGZvbnQtZmFtaWx5PSInSUJNIFBsZXggU2FucycsIEFyaWFsLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjEwIiBmb250LXdlaWdodD0iNTAwIiBmaWxsPSIjODdhMmI1IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBsZXR0ZXItc3BhY2luZz0iMC4xMmVtIj5SQiBFTkdJTkVFUklORzwvdGV4dD4KICA8dGV4dCB4PSIxMDAiIHk9IjE3MCIgZm9udC1mYW1pbHk9IidJQk0gUGxleCBTYW5zJywgQXJpYWwsIHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMTAiIGZvbnQtd2VpZ2h0PSI1MDAiIGZpbGw9IiM4N2EyYjUiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGxldHRlci1zcGFjaW5nPSIwLjEyZW0iPlJFRlJJR0VSQVRJT048L3RleHQ+CiAgPCEtLSBGcm9zdCBhY2NlbnQgaGlnaGxpZ2h0IC0tPgogIDxjaXJjbGUgY3g9IjcwIiBjeT0iNzAiIHI9IjE4IiBmaWxsPSIjZmZmZmZmIiBmaWxsLW9wYWNpdHk9IjAuMTUiLz4KPC9zdmc+Cg==';

/* ------------------------------------------------------------------ */
/* Build the formal A4 HTML document                                   */
/* ------------------------------------------------------------------ */
export function buildBrandedPdfHtml(d: BrandedPdfData): string {
  const isInvoice = String(d.docType || d.title || '').toLowerCase().includes('invoice');
  const isQuotation = String(d.docType || d.title || '').toLowerCase().includes('quotation');

  // For non-quotation/invoice docs, fall back to the original generic layout
  if (!isInvoice && !isQuotation) {
    return buildGenericPdfHtml(d);
  }

  const items = normalizeItems(d.items);
  const { sub, vat, grand } = computeTotals(items);

  const docDate = DDMMYYYY(d.docDate || d.created);
  const clientName = realVal(d.client) || 'Client';
  const clientTpin = realVal(d.clientTpin);
  const attention = realVal(d.attention);
  const preparerName = realVal(d.preparerName) || 'SIAMS RB Staff';
  const vatRow = vat > 0 ? `<tr><th>VAT (16%)</th><td class="num">${money(vat)}</td></tr>` : '';

  const num = (s: any) => { const n = parseFloat(String(s ?? '').replace(/[^0-9.-]/g, '')); return isNaN(n) ? 0 : n; };

  // Build line-item rows
  let itemRows = '';
  let itemNo = 1;
  for (const it of items) {
    itemRows += `<tr>
        <td class="num">${itemNo++}</td>
        <td>${it.description}</td>
        ${!isInvoice ? `<td>${it.unit}</td>` : ''}
        <td class="num">${it.qty}</td>
        <td class="num">${money(num(it.unitPrice))}</td>
        <td class="num">${money(num(it.total))}</td>
      </tr>`;
  }
  if (!itemRows) {
    itemRows = `<tr><td colspan="${isInvoice ? 5 : 6}" class="empty">No line items</td></tr>`;
  }

  const totalLabel = isInvoice ? 'TOTAL AMOUNT DUE' : 'GRAND TOTAL';
  const totalValue = money(grand);

  const metadataLeft = isInvoice
    ? `<div class="metaRow"><strong>To:</strong> ${escHtml(clientName)}</div>${clientTpin ? `<div class="metaRow"><strong>TPIN:</strong> ${escHtml(clientTpin)}</div>` : ''}`
    : `<div class="metaRow"><strong>To:</strong> ${escHtml(clientName)}</div>${attention ? `<div class="metaRow"><strong>Attention:</strong> ${escHtml(attention)}</div>` : ''}`;

  const metadataRight = isInvoice
    ? `<div class="metaRow"><strong>Date:</strong> ${escHtml(docDate)}</div><div class="metaRow"><strong>Invoice No:</strong> <strong>${escHtml(d.refNo)}</strong></div><div class="metaRow"><strong>TPIN:</strong> 2773992372</div>`
    : `<div class="metaRow"><strong>Date:</strong> ${escHtml(docDate)}</div><div class="metaRow"><strong>Quote No:</strong> <strong>${escHtml(d.refNo)}</strong></div>`;

  const bankBlock = isInvoice ? `
    <div class="bankBlock">
      <div class="bankTitle">BANK DETAILS:</div>
      <div class="bankRow"><strong>BANK NAME:</strong> ZANACO</div>
      <div class="bankRow"><strong>BRANCH:</strong> Cairo Rd Business Centre</div>
      <div class="bankRow"><strong>ACCOUNT NAME:</strong> SIAMS RB ENGINEERING AND REFRIGERATION LTD</div>
      <div class="bankRow"><strong>ACCOUNT NUMBER:</strong> 5832541300161</div>
      <div class="bankRow"><strong>SORT CODE:</strong> 010002</div>
      <div class="bankRow"><strong>SWIFT CODE:</strong> ZNCOZMLU</div>
    </div>` : '';

  const signoffLeft = `
    <div class="sigCol sigLeft">
      <div class="sigLabel">Prepared By:</div>
      <div class="sigName">${escHtml(preparerName)}</div>
      <div class="sigLine"></div>
    </div>`;
  const signoffRight = `
    <div class="sigCol sigRight">
      <div class="sigLabel">Approved By:</div>
      <div class="sigLineLong"></div>
    </div>`;

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escHtml(d.refNo)} — SIAMS RB ${escHtml(d.title)}</title><style>
    *{box-sizing:border-box;margin:0;padding:0}
    html,body{width:210mm;height:297mm;background:#ffffff;color:#111827;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.4}
    body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    @page{size:A4 portrait;margin:0}
    /* Center A4 sheet horizontally in preview */
    .doc{width:210mm;height:297mm;padding:12mm 14mm;background:#ffffff;color:#111827;display:flex;flex-direction:column;overflow:hidden;box-sizing:border-box;margin:0 auto}
    /* Header zone */
    .header{display:flex;align-items:flex-start;gap:12px;margin-bottom:4mm}
    .emblem{width:64px;height:64px;flex-shrink:0;object-fit:contain}
    .brand{display:flex;flex-direction:column;justify-content:center}
    .brand .firm{font-size:15px;font-weight:800;color:#111827;letter-spacing:.2px}
    .brand .tag{font-size:9px;color:#1e56a0;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;margin-top:1mm}
    /* Contact strip (contact appears only here — not duplicated under tag) */
    .contactStrip{width:100%;border-top:1px solid #1e56a0;border-bottom:1px solid #1e56a0;padding:1.5mm 0;margin:2mm 0 4mm 0;font-size:8.5px;color:#111827;display:flex;justify-content:center;gap:4mm;flex-wrap:wrap}
    .contactStrip span{white-space:nowrap}
    .contactStrip .sep{color:#1e56a0;font-weight:700}
    /* Title */
    .doctitle{text-align:center;font-size:20px;font-weight:800;color:#1e56a0;text-decoration:underline;margin:2mm 0 3mm 0;letter-spacing:.5px}
    /* Metadata row */
    .meta{display:flex;justify-content:space-between;width:100%;margin-bottom:3mm}
    .metaCol{display:flex;flex-direction:column;gap:1mm;font-size:10px}
    .metaCol strong{color:#111827}
    .metaRight{text-align:right}
    /* Table */
    table.itemTable{width:100%;border-collapse:collapse;font-size:10px;margin-bottom:3mm}
    table.itemTable th{background:#1e56a0;color:#ffffff;font-weight:800;text-align:left;padding:1.2mm 1mm;border:1px solid #1e56a0;font-size:9.5px}
    table.itemTable td{border:1px solid #cbd5e1;padding:1mm 1mm;vertical-align:top;background:#ffffff}
    table.itemTable td.num{text-align:right}
    table.itemTable tr:nth-child(even) td{background:#f8fafc}
    /* Totals — flush-right under TOTAL PRICE (K) column */
    table.totals{margin-left:auto;width:44%;border-collapse:collapse;margin-bottom:3mm;font-size:10.5px}
    table.totals td{padding:0.8mm 1mm;border:1px solid #cbd5e1}
    table.totals th{background:#f1f5f9;font-weight:700;text-align:right;padding:0.8mm 1mm;border:1px solid #cbd5e1}
    table.totals .grandRow{font-weight:800;background:#eef2f7}
    table.totals .grandRow td{font-size:11px}
    /* Sign-off */
    .signoff{display:flex;justify-content:space-between;width:100%;margin-top:2mm}
    .sigCol{display:flex;flex-direction:column;gap:0.5mm;font-size:9.5px}
    .sigLeft{flex:0 0 auto}
    .sigRight{flex:1;align-items:flex-end}
    .sigLabel{color:#475569;font-weight:700}
    .sigLine{border-top:1px solid #111827;height:1mm;margin-top:1mm;width:100%}
    .sigLineLong{border-top:1px solid #111827;height:1mm;margin-top:1mm;width:100%}
    .sigName{color:#111827;font-weight:700}
    /* Bank details */
    .bankBlock{width:100%;border:1px solid #1e56a0;background:#f0f7ff;padding:2mm 3mm;margin-bottom:3mm;font-size:9.5px}
    .bankTitle{font-weight:800;color:#1e56a0;margin-bottom:1mm;text-transform:uppercase;letter-spacing:.5px}
    .bankRow{margin:0.4mm 0;color:#111827}
    .bankRow strong{color:#1e56a0}
    /* Watermark — real logo, subtle, centered behind table */
    .watermark{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:240px;height:auto;opacity:0.06;pointer-events:none;z-index:0}
    .watermark img{width:100%;height:auto;object-fit:contain;display:block}
    .content{position:relative;z-index:1}
    /* Footer pinned to bottom */
    .footer{margin-top:auto;width:100%;border-top:2px solid #1e56a0;padding-top:2mm;font-size:9px;color:#111827;display:flex;flex-direction:column;gap:1mm;align-items:center}
    .footer .brandStrip{width:100%;display:flex;justify-content:center;gap:2mm;flex-wrap:wrap;margin-bottom:1mm}
    .footer .brandStrip span{font-size:8.5px;color:#475569;font-weight:700;letter-spacing:.5px}
    .footer .sep{color:#1e56a0}
    .footer .satis{font-weight:800;font-style:italic;color:#1e56a0}
    .footer .payee{font-size:8.5px;color:#475569;margin-top:0.5mm}
    @media print{body{background:#ffffff} .doc{margin:0;padding:12mm 14mm;box-sizing:border-box;border:none;box-shadow:none;border-radius:0;max-width:none;overflow:visible}}
    @media screen{.doc{border:1px solid #cbd5e1;border-radius:8px;box-shadow:0 4px 24px rgba(0,0,0,0.12)}}
  </style></head><body><div class="doc"><div class="watermark"><img src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyMDAgMjAwIiBzaGFwZS1yZW5kZXJpbmc9Imdlb21ldHJpY1ByZWNpc2lvbiI+CiAgPGRlZnM+CiAgICA8bGluZWFyR3JhZGllbnQgaWQ9ImxvZ29HcmFkIiB4MT0iMCUiIHkxPSIwJSIgeDI9IjEwMCUiIHkyPSIxMDAlIj4KICAgICAgPHN0b3Agb2Zmc2V0PSIwJSIgc3RvcC1jb2xvcj0iIzBiNWI5ZiIvPgogICAgICA8c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiMxMjMwNGIiLz4KICAgIDwvbGluZWFyR3JhZGllbnQ+CiAgICA8bGluZWFyR3JhZGllbnQgaWQ9ImFjY2VudEdyYWQiIHgxPSIwJSIgeTE9IjAlIiB4Mj0iMCUiIHkyPSIxMDAlIj4KICAgICAgPHN0b3Agb2Zmc2V0PSIwJSIgc3RvcC1jb2xvcj0iIzE2YTZhMCIvPgogICAgICA8c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiMwZTgxN2MiLz4KICAgIDwvbGluZWFyR3JhZGllbnQ+CiAgICA8ZmlsdGVyIGlkPSJnbGFzc1NoYWRvdyIgeD0iLTIwJSIgeT0iLTIwJSIgd2lkdGg9IjE0MCUiIGhlaWdodD0iMTQwJSI+CiAgICAgIDxmZUdhdXNzaWFuQmx1ciBpbj0iU291cmNlQWxwaGEiIHN0ZERldmlhdGlvbj0iOCIvPgogICAgICA8ZmVPZmZzZXQgZHg9IjAiIGR5PSI0IiByZXN1bHQ9Im9mZnNldGJsdXIiLz4KICAgICAgPGZlQ29tcG9uZW50VHJhbnNmZXI+CiAgICAgICAgPGZlRnVuY0EgdHlwZT0ibGluZWFyIiBzbG9wZT0iMC4yNSIvPgogICAgICA8L2ZlQ29tcG9uZW50VHJhbnNmZXI+CiAgICAgIDxmZU1lcmdlPgogICAgICAgIDxmZU1lcmdlTm9kZS8+CiAgICAgICAgPGZlTWVyZ2VOb2RlIGluPSJTb3VyY2VHcmFwaGljIi8+CiAgICAgIDwvZmVNZXJnZT4KICAgIDwvZmlsdGVyPgogIDwvZGVmcz4KICA8IS0tIEJhY2tncm91bmQgY2lyY2xlIC0tPgogIDxjaXJjbGUgY3g9IjEwMCIgY3k9IjEwMCIgcj0iOTAiIGZpbGw9InVybCgjbG9nb0dyYWQpIi8+CiAgPCEtLSBPdXRlciBhY2NlbnQgcmluZyAtLT4KICA8Y2lyY2xlIGN4PSIxMDAiIGN5PSIxMDAiIHI9IjgyIiBmaWxsPSJub25lIiBzdHJva2U9InVybCgjYWNjZW50R3JhZCkiIHN0cm9rZS13aWR0aD0iNiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+CiAgPCEtLSBJbm5lciBjb2xkIGJsdWUgYWNjZW50IC0tPgogIDxjaXJjbGUgY3g9IjEwMCIgY3k9IjEwMCIgcj0iNDUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZmZmZiIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2Utb3BhY2l0eT0iMC4zIi8+CiAgPCEtLSBSZWZyaWdlcmF0aW9uIHNub3dmbGFrZSAvIGNvb2xpbmcgc3ltYm9sIC0tPgogIDxwYXRoIGQ9Ik0gMTAwIDM1IEwgMTAwIDY1IE0gMTAwIDEzNSBMIDEwMCAxNjUgTSAzNSAxMDAgTCA2NSAxMDAgTSAxMzUgMTAwIEwgMTY1IDEwMCIgc3Ryb2tlPSIjZmZmZmZmIiBzdHJva2Utd2lkdGg9IjMiIHN0cm9rZS1vcGFjaXR5PSIwLjQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPgogIDxwYXRoIGQ9Ik0gNzAgNzAgTCA5MCA5MCBNIDExMCA5MCBMIDEzMCA3MCBNIDcwIDEzMCBMIDkwIDExMCBNIDExMCAxMTAgTCAxMzAgMTMwIiBzdHJva2U9IiNmZmZmZmYiIHN0cm9rZS13aWR0aD0iMyIgc3Ryb2tlLW9wYWNpdHk9IjAuMyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+CiAgPCEtLSBTSUFNUyB0ZXh0IC0tPgogIDx0ZXh0IHg9IjEwMCIgeT0iMTM1IiBmb250LWZhbWlseT0iJ0lCTSBQbGV4IFNhbnMnLCBBcmlhbCwgc2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNiIgZm9udC13ZWlnaHQ9IjcwMCIgZmlsbD0iI2ZmZmZmZiIgdGV4dC1hbmNob3I9Im1pZGRsZSIgbGV0dGVyLXNwYWNpbmc9IjAuMDhlbSI+U0lBTVM8L3RleHQ+CiAgPHRleHQgeD0iMTAwIiB5PSIxNTUiIGZvbnQtZmFtaWx5PSInSUJNIFBsZXggU2FucycsIEFyaWFsLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjEwIiBmb250LXdlaWdodD0iNTAwIiBmaWxsPSIjODdhMmI1IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBsZXR0ZXItc3BhY2luZz0iMC4xMmVtIj5SQiBFTkdJTkVFUklORzwvdGV4dD4KICA8dGV4dCB4PSIxMDAiIHk9IjE3MCIgZm9udC1mYW1pbHk9IidJQk0gUGxleCBTYW5zJywgQXJpYWwsIHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMTAiIGZvbnQtd2VpZ2h0PSI1MDAiIGZpbGw9IiM4N2EyYjUiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGxldHRlci1zcGFjaW5nPSIwLjEyZW0iPlJFRlJJR0VSQVRJT048L3RleHQ+CiAgPCEtLSBGcm9zdCBhY2NlbnQgaGlnaGxpZ2h0IC0tPgogIDxjaXJjbGUgY3g9IjcwIiBjeT0iNzAiIHI9IjE4IiBmaWxsPSIjZmZmZmZmIiBmaWxsLW9wYWNpdHk9IjAuMTUiLz4KPC9zdmc+Cg==" alt="watermark"></div><div class="content">
    <div class="header">
      <img class="emblem" src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyMDAgMjAwIiBzaGFwZS1yZW5kZXJpbmc9Imdlb21ldHJpY1ByZWNpc2lvbiI+CiAgPGRlZnM+CiAgICA8bGluZWFyR3JhZGllbnQgaWQ9ImxvZ29HcmFkIiB4MT0iMCUiIHkxPSIwJSIgeDI9IjEwMCUiIHkyPSIxMDAlIj4KICAgICAgPHN0b3Agb2Zmc2V0PSIwJSIgc3RvcC1jb2xvcj0iIzBiNWI5ZiIvPgogICAgICA8c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiMxMjMwNGIiLz4KICAgIDwvbGluZWFyR3JhZGllbnQ+CiAgICA8bGluZWFyR3JhZGllbnQgaWQ9ImFjY2VudEdyYWQiIHgxPSIwJSIgeTE9IjAlIiB4Mj0iMCUiIHkyPSIxMDAlIj4KICAgICAgPHN0b3Agb2Zmc2V0PSIwJSIgc3RvcC1jb2xvcj0iIzE2YTZhMCIvPgogICAgICA8c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiMwZTgxN2MiLz4KICAgIDwvbGluZWFyR3JhZGllbnQ+CiAgICA8ZmlsdGVyIGlkPSJnbGFzc1NoYWRvdyIgeD0iLTIwJSIgeT0iLTIwJSIgd2lkdGg9IjE0MCUiIGhlaWdodD0iMTQwJSI+CiAgICAgIDxmZUdhdXNzaWFuQmx1ciBpbj0iU291cmNlQWxwaGEiIHN0ZERldmlhdGlvbj0iOCIvPgogICAgICA8ZmVPZmZzZXQgZHg9IjAiIGR5PSI0IiByZXN1bHQ9Im9mZnNldGJsdXIiLz4KICAgICAgPGZlQ29tcG9uZW50VHJhbnNmZXI+CiAgICAgICAgPGZlRnVuY0EgdHlwZT0ibGluZWFyIiBzbG9wZT0iMC4yNSIvPgogICAgICA8L2ZlQ29tcG9uZW50VHJhbnNmZXI+CiAgICAgIDxmZU1lcmdlPgogICAgICAgIDxmZU1lcmdlTm9kZS8+CiAgICAgICAgPGZlTWVyZ2VOb2RlIGluPSJTb3VyY2VHcmFwaGljIi8+CiAgICAgIDwvZmVNZXJnZT4KICAgIDwvZmlsdGVyPgogIDwvZGVmcz4KICA8IS0tIEJhY2tncm91bmQgY2lyY2xlIC0tPgogIDxjaXJjbGUgY3g9IjEwMCIgY3k9IjEwMCIgcj0iOTAiIGZpbGw9InVybCgjbG9nb0dyYWQpIi8+CiAgPCEtLSBPdXRlciBhY2NlbnQgcmluZyAtLT4KICA8Y2lyY2xlIGN4PSIxMDAiIGN5PSIxMDAiIHI9IjgyIiBmaWxsPSJub25lIiBzdHJva2U9InVybCgjYWNjZW50R3JhZCkiIHN0cm9rZS13aWR0aD0iNiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+CiAgPCEtLSBJbm5lciBjb2xkIGJsdWUgYWNjZW50IC0tPgogIDxjaXJjbGUgY3g9IjEwMCIgY3k9IjEwMCIgcj0iNDUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZmZmZiIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2Utb3BhY2l0eT0iMC4zIi8+CiAgPCEtLSBSZWZyaWdlcmF0aW9uIHNub3dmbGFrZSAvIGNvb2xpbmcgc3ltYm9sIC0tPgogIDxwYXRoIGQ9Ik0gMTAwIDM1IEwgMTAwIDY1IE0gMTAwIDEzNSBMIDEwMCAxNjUgTSAzNSAxMDAgTCA2NSAxMDAgTSAxMzUgMTAwIEwgMTY1IDEwMCIgc3Ryb2tlPSIjZmZmZmZmIiBzdHJva2Utd2lkdGg9IjMiIHN0cm9rZS1vcGFjaXR5PSIwLjQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPgogIDxwYXRoIGQ9Ik0gNzAgNzAgTCA5MCA5MCBNIDExMCA5MCBMIDEzMCA3MCBNIDcwIDEzMCBMIDkwIDExMCBNIDExMCAxMTAgTCAxMzAgMTMwIiBzdHJva2U9IiNmZmZmZmYiIHN0cm9rZS13aWR0aD0iMyIgc3Ryb2tlLW9wYWNpdHk9IjAuMyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+CiAgPCEtLSBTSUFNUyB0ZXh0IC0tPgogIDx0ZXh0IHg9IjEwMCIgeT0iMTM1IiBmb250LWZhbWlseT0iJ0lCTSBQbGV4IFNhbnMnLCBBcmlhbCwgc2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNiIgZm9udC13ZWlnaHQ9IjcwMCIgZmlsbD0iI2ZmZmZmZiIgdGV4dC1hbmNob3I9Im1pZGRsZSIgbGV0dGVyLXNwYWNpbmc9IjAuMDhlbSI+U0lBTVM8L3RleHQ+CiAgPHRleHQgeD0iMTAwIiB5PSIxNTUiIGZvbnQtZmFtaWx5PSInSUJNIFBsZXggU2FucycsIEFyaWFsLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjEwIiBmb250LXdlaWdodD0iNTAwIiBmaWxsPSIjODdhMmI1IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBsZXR0ZXItc3BhY2luZz0iMC4xMmVtIj5SQiBFTkdJTkVFUklORzwvdGV4dD4KICA8dGV4dCB4PSIxMDAiIHk9IjE3MCIgZm9udC1mYW1pbHk9IidJQk0gUGxleCBTYW5zJywgQXJpYWwsIHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMTAiIGZvbnQtd2VpZ2h0PSI1MDAiIGZpbGw9IiM4N2EyYjUiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGxldHRlci1zcGFjaW5nPSIwLjEyZW0iPlJFRlJJR0VSQVRJT048L3RleHQ+CiAgPCEtLSBGcm9zdCBhY2NlbnQgaGlnaGxpZ2h0IC0tPgogIDxjaXJjbGUgY3g9IjcwIiBjeT0iNzAiIHI9IjE4IiBmaWxsPSIjZmZmZmZmIiBmaWxsLW9wYWNpdHk9IjAuMTUiLz4KPC9zdmc+Cg==" alt="SIAMS RB logo">
      <div class="brand">
        <div class="firm">SIAMS RB ENGINEERING &amp; REFRIGERATION LIMITED</div>
        <div class="tag">REFRIGERATION · AIR CONDITIONING · CONSTRUCTION · ELECTRICAL.</div>
      </div>
    </div>
    <div class="contactStrip">
      <span>Location: Along Great East Rd, Lusaka</span><span class="sep">|</span><span>Email: siamsrb@outlook.com</span><span class="sep">|</span><span>Tel: +260 977 778 465</span>
    </div>
    <div class="doctitle">${isInvoice ? 'INVOICE' : 'QUOTATION'}</div>
    <div class="meta">
      <div class="metaCol">${metadataLeft}</div>
      <div class="metaCol metaRight">${metadataRight}</div>
    </div>
    <table class="itemTable">
      <thead><tr>
        <th style="width:6%">ITEM NO</th>
        <th style="width:34%">DESCRIPTION</th>${!isInvoice ? '<th style="width:10%">UNIT</th>' : ''}<th style="width:12%">QTY</th><th style="width:19%">UNIT PRICE (K)</th><th style="width:19%">TOTAL PRICE (K)</th>
      </tr></thead>
      <tbody>${itemRows}</tbody>
    </table>
    <table class="totals">
      <tbody>
        <tr><th>SUB TOTAL</th><td class="num">${money(sub)}</td></tr>${vatRow}<tr class="grandRow"><th>${totalLabel}</th><td class="num"><strong>${totalValue}</strong></td></tr>
      </tbody>
    </table>
    <div class="signoff">${signoffLeft}${signoffRight}</div>
    ${bankBlock}
    <div class="footer">
      <div class="brandStrip"><span>GREE</span><span class="sep">·</span><span>LG</span><span class="sep">·</span><span>CARRIER</span><span class="sep">·</span><span>SAMSUNG</span><span class="sep">·</span><span>TRANE</span></div>
      <div class="satis">Customer Satisfaction is our first Priority</div>
      <div class="accent" style="width:100%;height:2px;background:#1e56a0;margin:0.5mm 0"></div>
      <div class="payee">All Payment Should be made in favor of SIAMS RB ENGINEERING &amp; REFRIGERATION LTD</div>
    </div>
  </div></div></body></html>`;
}

/* ------------------------------------------------------------------ */
/* Original generic layout for work orders / notifications / enquiries */
/* ------------------------------------------------------------------ */
function buildGenericPdfHtml(d: BrandedPdfData): string {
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
    const body = cleanItems.map(it => `<tr><td>${escHtml(it.description)}</td><td class=\"num\">${escHtml(it.quantity ?? '1')}</td><td class=\"num\">${realVal(it.unitPrice) ? escHtml(it.unitPrice) : ''}</td><td class=\"num\">${realVal(it.total) ? escHtml(it.total) : ''}</td></tr>`).join('');
    itemsHtml = `<h3 class=\"sec\">Itemised Detail (ZMW)</h3><table class=\"items\"><thead><tr><th>Description</th><th class=\"num\">Qty</th><th class=\"num\">Unit Price (K)</th><th class=\"num\">Amount (K)</th></tr></thead><tbody>${body}</tbody></table>`;
    const amt = cleanItems.map(it => { const t = numOf(it.total); if (t !== null) return t; const q = numOf(it.quantity) ?? 1; const u = numOf(it.unitPrice); return u !== null ? q * u : 0; });
    if (amt.some(n => n > 0)) {
      const sub = amt.reduce((a, b) => a + b, 0);
      const vat = Math.round(sub * 0.16 * 100) / 100;
      itemsHtml += `<table class=\"items\"><tbody><tr><th>Subtotal</th><td class=\"num\">${money(sub)}</td></tr><tr><th>VAT (16%)</th><td class=\"num\">${money(vat)}</td></tr><tr><th>Grand Total</th><td class=\"num\"><strong>${money(sub + vat)}</strong></td></tr></tbody></table>`;
    }
  } else if (d.lines && d.lines.length > 0) {
    const cleanLines = d.lines.filter(l => realVal(l));
    if (cleanLines.length) {
      const body = cleanLines.map(l => `<tr><td>${escHtml(l)}</td></tr>`).join('');
      itemsHtml = `<h3 class=\"sec\">Itemised Detail (ZMW)</h3><table class=\"items\"><tbody>${body}</tbody></table>`;
    }
  }

  return '<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>' + escHtml(d.refNo) + ' — SIAMS RB ' + escHtml(d.title) + '</title><style>'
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
    + (realVal(d.problem) && !/^no .* yet\\.?$/i.test(String(d.problem).trim()) ? '<div class="problem"><h3>Fault / Scope Description</h3><p>' + escHtml(d.problem) + '</p></div>' : '')
    + itemsHtml
    + '<div class="sigs"><div class="sig"><b>Technician</b>Signature / Date</div><div class="sig"><b>Client Authorization</b>Signature / Date</div></div>'
    + '<div class="foot"><strong>SIAMS RB Engineering &amp; Refrigeration — Lusaka, Zambia</strong><br>Thank you for your business. Please quote reference ' + escHtml(d.refNo) + ' in all correspondence.</div>'
    + '</div></body></html>';
}

/* ------------------------------------------------------------------ */
/* Preview modal (kept intact — Export PDF / Print / WhatsApp / Close) */
/* ------------------------------------------------------------------ */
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
    holder = document.createElement('div');
    holder.setAttribute('aria-hidden', 'true');
    holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;z-index:-1;pointer-events:none;background:#ffffff;';
    const st = document.createElement('style');
    st.textContent = cssText;
    holder.appendChild(st);
    const clone = srcEl.cloneNode(true) as HTMLElement;
    clone.style.margin = '0';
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
    ppvToast('\\u2713 PDF exported \\u2014 ' + filename, true);
  } catch (err) {
    console.error('SIAMS PDF export failed:', err);
    ppvToast('Export failed: ' + ((err as any) && (err as any).message ? (err as any).message : 'please use Print and choose \\u201cSave as PDF\\u201d.'), false);
  } finally {
    if (holder && holder.parentNode) holder.remove();
    btn.disabled = false;
    btn.textContent = oldLabel;
  }
}

export function openDocumentPreview(d: BrandedPdfData) {
  closeBrandedPdfPreview();
  const html = buildBrandedPdfHtml(d);
  const filename = pdfFilenameFor(d);

  const overlay = document.createElement('div');
  overlay.id = 'siamsPdfPreviewOverlay';
  overlay.className = 'siamsPpvOverlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Document Preview \\u2014 ' + d.refNo);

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

  // WhatsApp share button
  const waBtn = document.createElement('button');
  waBtn.type = 'button';
  waBtn.className = 'siamsPpvBtn siamsPpvBtnGhost';
  waBtn.innerHTML = '<span class="waIcon">&#9993;</span> Share WhatsApp';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'siamsPpvBtn siamsPpvBtnClose';
  closeBtn.setAttribute('aria-label', 'Close document preview');
  closeBtn.textContent = '×';

  actions.appendChild(exportBtn);
  actions.appendChild(printBtn);
  actions.appendChild(waBtn);
  actions.appendChild(closeBtn);
  bar.appendChild(actions);
  panel.appendChild(bar);

  const iframe = document.createElement('iframe');
  iframe.className = 'siamsPpvFrame';
  iframe.title = 'SIAMS RB \\u2014 ' + d.refNo;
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
  // Compute totals locally for WhatsApp message
  const waItems = normalizeItems(d.items || []);
  let waSub = 0;
  for (const it of waItems) {
    const t = parseFloat(String(it.total ?? '').replace(/[^0-9.-]/g, ''));
    if (t > 0) waSub += t;
    else waSub += parseFloat(String(it.qty ?? '1').replace(/[^0-9.-]/g, '')) * parseFloat(String(it.unitPrice ?? '0').replace(/[^0-9.-]/g, ''));
  }
  const waVat = Math.round(waSub * 0.16 * 100) / 100;
  const waGrand = waSub + waVat;
  const waIsInvoice = String(d.docType || d.title || '').toLowerCase().includes('invoice');
  const waDocDate = DDMMYYYY(d.docDate || d.created);

  waBtn.addEventListener('click', () => {
    const client = escHtml(d.client || 'Client');
    const ref = escHtml(d.refNo || '');
    const total = money(waGrand);
    const date = escHtml(waDocDate);
    const body = `SIAMS RB Engineering & Refrigeration%0A${waIsInvoice ? 'Invoice' : 'Quotation'} ${ref}%0AClient: ${client}%0ADate: ${date}%0ATotal: ${total}%0A%0AThank you for your business.`;
    const url = `https://wa.me/?text=${body}`;
    window.open(url, '_blank');
  });
  closeBtn.addEventListener('click', closeBrandedPdfPreview);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeBrandedPdfPreview(); });
  previewKeyHandler = (e: KeyboardEvent) => { if (e.key === 'Escape') closeBrandedPdfPreview(); };
  document.addEventListener('keydown', previewKeyHandler);
  closeBtn.focus();
}

export function openBrandedPdf(d: BrandedPdfData) {
  openDocumentPreview(d);
}
