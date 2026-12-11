import { useState, useEffect } from 'react';
const API = (import.meta as any).env?.VITE_API_URL || '';
import {
  getCatalogItems, createCatalogItem, updateCatalogItem, deleteCatalogItem,
  getInvoices, createInvoice, updateInvoice, deleteInvoice,
  getInvoiceItems, createInvoiceItem, updateInvoiceItem, deleteInvoiceItem,
  getGuestEnquiries, resolveGuestEnquiry, checkDuplicateGuestEnquiry,
  getDailyBriefing, apiPost,
} from './api';
import { openBrandedPdf } from './brandedPdf';
import {
  Plus, Edit2, Trash2, Save, Copy, Mail, Phone, FileText,
  Barcode, ShoppingCart, CreditCard, Send, Clock, RefreshCw, X,
} from 'lucide-react';

const SIAMS_LOGO = '/siams-logo.png';
const VAT_RATE = 0.16; // 16% VAT (Zambia)

export type CatalogItem = {
  id: string; category: 'Service' | 'Product'; name: string; code?: string;
  unit: string; unit_price: number; active: boolean; createdAt?: string;
};
export type Invoice = {
  id: string; invoice_number: string; guest_enquiry_id?: string;
  customer_name: string; customer_contact?: string; site?: string;
  wo_number?: string; status: 'Draft' | 'Sent' | 'Pending Payment' | 'Paid';
  subtotal: number; vat: number; total: number; currency: string;
  notes?: string; sent_at?: string; paid_at?: string;
  created_at?: string; updated_at?: string;
};
export type InvoiceItem = {
  id: string; invoice_id: string; catalog_item_id?: string;
  description: string; category?: string; unit: string;
  quantity: number; unit_price: number; line_total: number; created_at?: string;
};

// ============================================================
// CATALOG TAB — Services & Products price catalog
// ============================================================
export function CatalogTab({ onAddToQuote }: { onAddToQuote?: (item: CatalogItem) => void }): any {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [form, setForm] = useState({ category: 'Service', name: '', code: '', unit: 'each', unit_price: '', active: true });
  const [filter, setFilter] = useState<'all' | 'Service' | 'Product'>('all');

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const r = await getCatalogItems(true);
    if (r.ok && Array.isArray(r.data)) setItems(r.data);
    setLoading(false);
  }

  function startAdd() { setEditing(null); setForm({ category: 'Service', name: '', code: '', unit: 'each', unit_price: '', active: true }); }
  function startEdit(item: CatalogItem) { const { id, createdAt, ...rest } = item; setEditing(item); setForm({ ...rest, unit_price: String(item.unit_price), code: rest.code || '' }); }

  async function saveItem() {
    const price = parseFloat(form.unit_price) || 0;
    if (editing) {
      const r = await updateCatalogItem(editing.id, { ...form, unit_price: price });
      if (r.ok) { load(); setEditing(null); }
    } else {
      const r = await createCatalogItem({ ...form, unit_price: price });
      if (r.ok) { load(); startAdd(); }
    }
  }

  async function delItem(id: string) {
    if (!window.confirm('Delete this catalog item?')) return;
    const r = await deleteCatalogItem(id);
    if (r.ok) load();
  }

  const filtered = items.filter(i => filter === 'all' || i.category === filter);

  return (
    <section className="catalogTab">
      <div className="pageHead">
        <div><h2>Services & Products Catalog</h2><p>Price catalog for quotations and invoices. Prices in Zambian Kwacha (K).</p></div>
        <div className="catActions">
          <button className="outline" onClick={()=>setFilter('all')}>All</button>
          <button className={filter==='Service'?'active':''} onClick={()=>setFilter('Service')}>Services</button>
          <button className={filter==='Product'?'active':''} onClick={()=>setFilter('Product')}>Products</button>
          <button className="primary" onClick={startAdd}><Plus size={16}/> Add item</button>
        </div>
      </div>

      {loading ? <div className="empty">Loading catalog...</div> : (
        <div className="catalogGrid">
          {filtered.map((item) => (
            <div key={item.id} className="catCard">
              <div className="catHead">
                <span className={`catTag ${item.category.toLowerCase()}`}>{item.category}</span>
                {editing?.id === item.id ? (
                  <div className="catEdit">
                    <select value={form.category} onChange={e=>setForm({...form, category:e.target.value as any})}>
                      <option value="Service">Service</option><option value="Product">Product</option>
                    </select>
                    <input value={form.name} onChange={e=>setForm({...form, name:e.target.value})} placeholder="Item name"/>
                    <input value={form.code} onChange={e=>setForm({...form, code:e.target.value})} placeholder="Code"/>
                    <input value={form.unit} onChange={e=>setForm({...form, unit:e.target.value})} placeholder="Unit"/>
                    <input type="number" value={form.unit_price} onChange={e=>setForm({...form, unit_price:e.target.value})} placeholder="Price K"/>
                    <label style={{display:'flex',alignItems:'center',gap:'6px',fontSize:'12px'}}><input type="checkbox" checked={form.active} onChange={e=>setForm({...form, active:e.target.checked})}/> Active</label>
                    <div className="catEditBtns">
                      <button className="primary small" onClick={saveItem}><Save size={14}/></button>
                      <button className="outline small" onClick={()=>setEditing(null)}><X size={14}/></button>
                    </div>
                  </div>
                ) : (
                  <div className="catBody">
                    <div className="catName">{item.name}</div>
                    <div className="catMeta">{item.code || '—'} · {item.unit} · K{item.unit_price.toLocaleString()}</div>
                    <div className="catActions2">
                      {onAddToQuote && <button className="outline small" onClick={()=>onAddToQuote(item)}><ShoppingCart size={14}/> Quote</button>}
                      <button className="outline small" onClick={()=>startEdit(item)}><Edit2 size={14}/></button>
                      <button className="outline small danger" onClick={()=>delItem(item.id)}><Trash2 size={14}/></button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
          {filtered.length === 0 && <div className="empty">No catalog items found.</div>}
        </div>
      )}
    </section>
  );
}

// ============================================================
// QUOTATION FROM ENQUIRY — catalog-powered quote builder
// ============================================================
export function QuoteFromEnquiry({ enquiry, onClose, onQuoteCreated }: { enquiry: any, onClose: () => void, onQuoteCreated?: () => void }): any {
  const [items, setItems] = useState<{ catalogItemId?: string, description: string, category: string, unit: string, quantity: number, unitPrice: number, lineTotal: number }[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [subtotal, setSubtotal] = useState(0);
  const [vat, setVat] = useState(0);
  const [total, setTotal] = useState(0);
  const [saving, setSaving] = useState(false);
  const [newDesc, setNewDesc] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newPrice, setNewPrice] = useState('');

  useEffect(() => {
    getCatalogItems(true).then(r => { if (r.ok && Array.isArray(r.data)) setCatalog(r.data); setCatalogLoading(false); });
  }, []);

  function calc() {
    const s = items.reduce((sum, it) => sum + it.lineTotal, 0);
    const v = s * VAT_RATE;
    setSubtotal(s); setVat(v); setTotal(s + v);
  }

  function addCatalogItem(item: CatalogItem) {
    const line = { catalogItemId: item.id, description: item.name, category: item.category, unit: item.unit, quantity: 1, unitPrice: item.unit_price, lineTotal: item.unit_price };
    setItems(prev => [...prev, line]);
    calc();
  }

  function addManualLine() {
    const price = parseFloat(newPrice) || 0;
    const qty = parseFloat(newQty) || 1;
    if (!newDesc) return;
    const line = { catalogItemId: undefined, description: newDesc, category: 'Service', unit: 'each', quantity: qty, unitPrice: price, lineTotal: qty * price };
    setItems(prev => [...prev, line]);
    setNewDesc(''); setNewQty('1'); setNewPrice('');
    calc();
  }

  function removeLine(idx: number) {
    setItems(prev => prev.filter((_, i) => i !== idx));
    calc();
  }

  function updateLine(idx: number, field: string, value: any) {
    setItems(prev => prev.map((it, i) => i === idx ? { ...it, [field]: value, lineTotal: field === 'quantity' || field === 'unitPrice' ? (value * (field === 'quantity' ? it.unitPrice : (value || 0))) : it.lineTotal } : it));
    calc();
  }

  async function saveQuote() {
    setSaving(true);
    try {
      const quoteValue = total;
      // Create the quotation via the existing data entity endpoint
      const r = await apiPost('/data/quotes', {
          customer: enquiry.customer || enquiry.customerName || 'Walk-in Customer',
          job: `Quotation for: ${enquiry.request || enquiry.job || 'Service work'}`,
          value: quoteValue,
          sent: new Date().toLocaleDateString(),
          next: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toLocaleDateString(),
          status: 'Awaiting response',
          metadata: { sourceEnquiryId: enquiry.id, scope: enquiry.request || enquiry.job || '', items },
        });
      const d = r;
      if (d.ok) {
        onQuoteCreated?.();
        onClose();
      } else {
        window.alert('Failed to create quotation: HTTP ' + d.status + '.');
      }
    } catch {
      window.alert('Network error creating quotation.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modalOverlay quoteModal" onClick={onClose}>
      <div className="modalCard quoteBuilder" onClick={e => e.stopPropagation()}>
        <div className="modalHead">
          <h2>Create Quotation</h2>
          <button className="closeBtn" onClick={onClose}><X size={20}/></button>
        </div>
        <div className="modalBody">
          <div className="quoteScope">
            <h3>Job Scope (from enquiry)</h3>
            <p>{enquiry.request || enquiry.job || 'No description provided'}</p>
            <p className="scopeMeta"><strong>Customer:</strong> {enquiry.customer || enquiry.customerName || '—'}</p>
            <p className="scopeMeta"><strong>Site:</strong> {enquiry.site || '—'}</p>
            <p className="scopeMeta"><strong>Contact:</strong> {enquiry.contact || '—'}</p>
          </div>

          <div className="quoteItems">
            <h3>Line Items</h3>
            <div className="itemPicker">
              {!catalogLoading && (
                <div className="catQuick">
                  <span>Add from catalog:</span>
                  {catalog.map((item) => (
                    <button key={item.id} className="chip" onClick={() => addCatalogItem(item)}>{item.name} · K{item.unit_price.toLocaleString()}</button>
                  ))}
                </div>
              )}
              <div className="manualLine">
                <input value={newDesc} onChange={e => setNewDesc(e.target.value)} placeholder="Item description"/>
                <input value={newQty} onChange={e => setNewQty(e.target.value)} placeholder="Qty" style={{width:'70px'}}/>
                <input value={newPrice} onChange={e => setNewPrice(e.target.value)} placeholder="Unit price K" style={{width:'120px'}}/>
                <button className="primary small" onClick={addManualLine}><Plus size={14}/></button>
              </div>
            </div>
            <table className="linesTable">
              <thead><tr><th>Description</th><th>Category</th><th>Unit</th><th>Qty</th><th>Unit Price</th><th>Line Total</th><th></th></tr></thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={idx}>
                    <td><input value={it.description} onChange={e=>updateLine(idx,'description',e.target.value)} style={{width:'100%',background:'transparent',border:'none'}}/></td>
                    <td><select value={it.category} onChange={e=>updateLine(idx,'category',e.target.value)} style={{background:'transparent',border:'none',width:'100%'}}><option>Service</option><option>Product</option></select></td>
                    <td><input value={it.unit} onChange={e=>updateLine(idx,'unit',e.target.value)} style={{width:'100%',background:'transparent',border:'none'}}/></td>
                    <td><input type="number" value={it.quantity} onChange={e=>updateLine(idx,'quantity',parseFloat(e.target.value)||1)} style={{width:'100%',background:'transparent',border:'none'}}/></td>
                    <td><input type="number" value={it.unitPrice} onChange={e=>updateLine(idx,'unitPrice',parseFloat(e.target.value)||0)} style={{width:'100%',background:'transparent',border:'none'}}/></td>
                    <td>K{it.lineTotal.toLocaleString()}</td>
                    <td><button className="danger small" onClick={()=>removeLine(idx)}><Trash2 size={14}/></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="quoteTotals">
            <div><span>Subtotal</span><span>K{subtotal.toLocaleString()}</span></div>
            <div><span>VAT (16%)</span><span>K{vat.toLocaleString()}</span></div>
            <div className="grand"><span>Total</span><span>K{total.toLocaleString()}</span></div>
          </div>
        </div>
        <div className="modalFoot">
          <button className="outline" onClick={onClose}>Cancel</button>
          <button className="primary" onClick={saveQuote} disabled={saving || items.length === 0}>{saving ? 'Creating…' : 'Create Quotation'}</button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// INVOICE TAB — Generate, Edit, Send invoices
// ============================================================
export function InvoiceTab({ resolvedEnquiries }: { resolvedEnquiries: any[] }): any {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>([]);
  const [showGenerator, setShowGenerator] = useState(false);
  const [selectedForInvoice, setSelectedForInvoice] = useState<any>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const [invR, catR] = await Promise.allSettled([getInvoices(), getCatalogItems(true)]);
    if (invR.status === 'fulfilled' && invR.value.ok && Array.isArray(invR.value.data)) setInvoices(invR.value.data);
    if (catR.status === 'fulfilled' && catR.value.ok && Array.isArray(catR.value.data)) setCatalog(catR.value.data);
    setCatalogLoading(false);
    setLoading(false);
  }

  async function loadItems(invId: string) {
    const r = await getInvoiceItems(invId);
    if (r.ok && Array.isArray(r.data)) setInvoiceItems(r.data);
  }

  function generateInvoiceNumber() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const seq = Math.floor(Math.random() * 9000) + 1000;
    return `INV-${yyyy}${mm}${dd}-${seq}`;
  }

  async function createFromEnquiry(enquiry: any) {
    setSelectedForInvoice(enquiry);
    setShowGenerator(true);
    setEditingInvoice(null);
    setInvoiceItems([]);
  }

  async function saveInvoice(items: InvoiceItem[], status: 'Draft' | 'Sent' = 'Draft') {
    if (!editingInvoice && !selectedForInvoice) return;
    const inv = editingInvoice || {
      invoice_number: generateInvoiceNumber(),
      customer_name: selectedForInvoice.customer_name || selectedForInvoice.customer || 'Customer',
      customer_contact: selectedForInvoice.contact || '',
      site: selectedForInvoice.site || '',
      wo_number: selectedForInvoice.woNumber || selectedForInvoice.wo_number || '',
    };
    const subtotal = items.reduce((s, it) => s + it.line_total, 0);
    const vat = subtotal * VAT_RATE;
    const total = subtotal + vat;

    const body: any = {
      invoice_number: inv.invoice_number,
      guest_enquiry_id: selectedForInvoice?.id || (inv as any).guest_enquiry_id,
      customer_name: inv.customer_name,
      customer_contact: inv.customer_contact,
      site: inv.site,
      wo_number: inv.wo_number,
      status,
      subtotal, vat, total, currency: 'ZMW',
      notes: (inv as any).notes || '',
    };

    let saved: any = null;
    if (editingInvoice) {
      const r = await updateInvoice(editingInvoice.id, body);
      if (r.ok) saved = r.data;
    } else {
      const r = await createInvoice(body);
      if (r.ok) saved = r.data;
    }
    if (!saved) return;

    // Save items
    for (const it of items) {
      await createInvoiceItem({ ...it, invoice_id: saved.id });
    }

    setShowGenerator(false);
    setSelectedForInvoice(null);
    setEditingInvoice(null);
    setInvoiceItems([]);
    load();
    window.alert('Invoice saved successfully.');
  }

  async function sendInvoice(inv: Invoice, via: 'whatsapp' | 'email') {
    const items = await getInvoiceItems(inv.id);
    const itemList = (Array.isArray(items.data) ? items.data : []).map((it: any) => `• ${it.description} ×${it.quantity} @ K${it.unit_price} = K${it.line_total}`).join('\n');
    const msg = `*SIAMS RB Engineering & Refrigeration*\n*Invoice ${inv.invoice_number}*\nCustomer: ${inv.customer_name}\nWO: ${inv.wo_number || '—'}\n\nItems:\n${itemList}\n\nSubtotal: K${inv.subtotal.toLocaleString()}\nVAT: K${inv.vat.toLocaleString()}\n*Total: K${inv.total.toLocaleString()}*\n\nPlease arrange payment. Thank you!`;

    if (via === 'whatsapp') {
      const phone = inv.customer_contact || '';
      const url = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
      window.open(url, '_blank');
    } else {
      const subject = encodeURIComponent(`SIAMS RB Invoice ${inv.invoice_number}`);
      const body = encodeURIComponent(msg);
      window.location.href = `mailto:?subject=${subject}&body=${body}`;
    }

    await updateInvoice(inv.id, { status: 'Sent', sent_at: new Date().toISOString() });
    load();
  }

  function markPaid(id: string) {
    if (!window.confirm('Mark this invoice as Paid?')) return;
    updateInvoice(id, { status: 'Paid', paid_at: new Date().toISOString() }).then(() => load());
  }

  function deleteInv(id: string) {
    if (!window.confirm('Delete this invoice?')) return;
    deleteInvoice(id).then(() => load());
  }

  const statusBadge = (status: string) => {
    const colors: Record<string, string> = { Draft: '#6b7280', Sent: '#2563eb', 'Pending Payment': '#d97706', Paid: '#059669' };
    return <span className="invStatus" style={{ background: colors[status] || '#6b7280' }}>{status}</span>;
  };

  return (
    <section className="invoiceTab">
      <div className="pageHead">
        <div><h2>Invoices</h2><p>Generate invoices from resolved work orders. Track payment status.</p></div>
        <button className="primary" onClick={() => { setEditingInvoice(null); setSelectedForInvoice(null); setInvoiceItems([]); setShowGenerator(true); }}><Plus size={16}/> New Invoice</button>
      </div>

      {showGenerator && (
        <div className="invoiceGenerator">
          <div className="genHeader">
            <h3>{editingInvoice ? 'Edit Invoice' : 'Generate Invoice'}</h3>
            <button className="outline" onClick={() => setShowGenerator(false)}><X size={18}/></button>
          </div>
          <div className="genBody">
            <div className="genInfo">
              <label>Invoice Number <input defaultValue={editingInvoice?.invoice_number || generateInvoiceNumber()} readOnly/></label>
              <label>Customer <input defaultValue={editingInvoice?.customer_name || selectedForInvoice?.customer_name || selectedForInvoice?.customer || ''} onChange={e=>{}}/></label>
              <label>Contact <input defaultValue={editingInvoice?.customer_contact || selectedForInvoice?.contact || ''} onChange={e=>{}}/></label>
              <label>Site <input defaultValue={editingInvoice?.site || selectedForInvoice?.site || ''} onChange={e=>{}}/></label>
              <label>Work Order # <input defaultValue={editingInvoice?.wo_number || selectedForInvoice?.woNumber || selectedForInvoice?.wo_number || ''} onChange={e=>{}}/></label>
            </div>
            <div className="genItems">
              <h4>Line Items</h4>
              {!catalogLoading && (
                <div style={{display:'flex',gap:'8px',marginBottom:'10px',flexWrap:'wrap'}}>
                  {catalog.map((item) => (
                    <button key={item.id} className="chip" onClick={() => {
                      setInvoiceItems(prev => [...prev, {
                        id: '', invoice_id: '', catalog_item_id: item.id, description: item.name, category: item.category,
                        unit: item.unit, quantity: 1, unit_price: item.unit_price, line_total: item.unit_price
                      }]);
                    }}>{item.name} · K{item.unit_price.toLocaleString()}</button>
                  ))}
                </div>
              )}
              <table>
                <thead><tr><th>Description</th><th>Qty</th><th>Unit Price</th><th>Line Total</th><th></th></tr></thead>
                <tbody>
                  {invoiceItems.map((it, idx) => (
                    <tr key={it.id || idx}>
                      <td><input defaultValue={it.description} onChange={e=>{const n={...it, description:e.target.value};setInvoiceItems(prev=>prev.map((x,i)=>i===idx?n:x));}}/></td>
                      <td><input type="number" defaultValue={it.quantity} onChange={e=>{const v=parseFloat(e.target.value)||1;const n={...it, quantity:v, line_total:v*it.unit_price};setInvoiceItems(prev=>prev.map((x,i)=>i===idx?n:x));}}/></td>
                      <td><input type="number" defaultValue={it.unit_price} onChange={e=>{const v=parseFloat(e.target.value)||0;const n={...it, unit_price:v, line_total:it.quantity*v};setInvoiceItems(prev=>prev.map((x,i)=>i===idx?n:x));}}/></td>
                      <td>K{it.line_total.toLocaleString()}</td>
                      <td><button className="danger small" onClick={()=>setInvoiceItems(prev=>prev.filter((_,i)=>i!==idx))}><Trash2 size={14}/></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{textAlign:'right',fontWeight:'bold',marginTop:'10px'}}>
                Total: K{invoiceItems.reduce((s,it)=>s+it.line_total,0).toLocaleString()}
              </div>
            </div>
          </div>
          <div className="genFoot">
            <button className="outline" onClick={()=>setShowGenerator(false)}>Cancel</button>
            <button className="primary" onClick={()=>saveInvoice(invoiceItems, 'Draft')}>Save as Draft</button>
            <button className="primary" onClick={()=>saveInvoice(invoiceItems, 'Sent')}>Save & Send</button>
          </div>
        </div>
      )}

      {loading ? <div className="empty">Loading invoices...</div> : (
        <div className="invoiceList">
          <table>
            <thead><tr><th>Invoice #</th><th>Customer</th><th>WO #</th><th>Status</th><th>Total</th><th>Actions</th></tr></thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td><b>{inv.invoice_number}</b></td>
                  <td>{inv.customer_name}</td>
                  <td>{inv.wo_number || '—'}</td>
                  <td>{statusBadge(inv.status)}</td>
                  <td>K{inv.total.toLocaleString()}</td>
                  <td className="invActions">
                    <button className="outline small" onClick={() => sendInvoice(inv, 'whatsapp')}><Send size={14}/> WhatsApp</button>
                    <button className="outline small" onClick={() => sendInvoice(inv, 'email')}><Mail size={14}/> Email</button>
                    <button className="outline small" onClick={() => openBrandedPdf({ title: 'Invoice', docType: 'Invoice PDF', refNo: inv.invoice_number, client: inv.customer_name, clientLabel: 'Client', site: inv.site || '', contact: inv.customer_contact || '', status: inv.status, created: inv.created_at ? new Date(inv.created_at).toLocaleString() : '—', section: 'Invoices', problem: inv.notes || ('Invoice ' + inv.invoice_number), extraRows: [['Work Order', inv.wo_number || '—'], ['Total (K)', String(inv.total ?? '—')], ['Subtotal (K)', String(inv.subtotal ?? '—')], ['VAT (K)', String(inv.vat ?? '—')]] })}><FileText size={14}/> View PDF</button>
                    {inv.status === 'Pending Payment' && <button className="outline small" onClick={() => markPaid(inv.id)}><CreditCard size={14}/> Paid</button>}
                    {inv.status === 'Draft' && <button className="outline small" onClick={() => { setEditingInvoice(inv); loadItems(inv.id); setShowGenerator(true); }}><Edit2 size={14}/> Edit</button>}
                    <button className="danger small" onClick={() => deleteInv(inv.id)}><Trash2 size={14}/></button>
                  </td>
                </tr>
              ))}
              {invoices.length === 0 && <tr><td colSpan={6} className="empty">No invoices yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ============================================================
// DAILY BRIEFING — CEO briefing panel
// ============================================================
export function DailyBriefing(): any {
  const [briefing, setBriefing] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  async function fetchBriefing() {
    setLoading(true);
    const r = await getDailyBriefing();
    if (r.ok) setBriefing(r.briefing || r);
    setLoading(false);
  }

  useEffect(() => { fetchBriefing(); }, []);

  if (!briefing) return <div className="empty">Briefing data not available.</div>;

  return (
    <section className="briefingPanel">
      <div className="pageHead">
        <div><h2>CEO Daily Briefing</h2><p>Automated 05:00 CAT summary — generated {new Date(briefing.generated_at || Date.now()).toLocaleString()}</p></div>
        <button className="outline" onClick={fetchBriefing}><RefreshCw size={16}/> Refresh</button>
      </div>
      <div className="briefingGrid">
        <div className="briefCard"><div className="briefValue">{briefing.unresolved_count}</div><div className="briefLabel">Unresolved Issues</div></div>
        <div className="briefCard warn"><div className="briefValue">{briefing.unresolved_overdue_5days}</div><div className="briefLabel">Open 5+ Days (Overdue)</div></div>
        <div className="briefCard"><div className="briefValue">{briefing.resolved_count}</div><div className="briefLabel">Resolved Issues</div></div>
        <div className="briefCard"><div className="briefValue">{briefing.invoices_sent}</div><div className="briefLabel">Invoices Sent</div></div>
        <div className="briefCard"><div className="briefValue">{briefing.invoices_pending_payment}</div><div className="briefLabel">Pending Payment</div></div>
        <div className="briefCard"><div className="briefValue">K{briefing.total_outstanding?.toLocaleString() || '0'}</div><div className="briefLabel">Outstanding Payments</div></div>
      </div>
      {briefing.overdue_items && briefing.overdue_items.length > 0 && (
        <div className="overdueList">
          <h3>⚠ Issues Open 5+ Days</h3>
          <table>
            <thead><tr><th>WO #</th><th>Customer</th><th>Request</th><th>Days Open</th></tr></thead>
            <tbody>
              {briefing.overdue_items.map((item: any) => (
                <tr key={item.wo}>
                  <td><b>{item.wo}</b></td><td>{item.customer}</td><td>{item.request}</td><td>{item.days_open} days</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
