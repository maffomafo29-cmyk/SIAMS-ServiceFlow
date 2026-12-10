import { useEffect, useState } from 'react';
import { LayoutDashboard, MessageSquareMore, ClipboardList, FileText, Activity, Users, AirVent, Wrench, Bell, Plus, Search, X, CheckCircle2, Clock3, Smartphone, ChevronRight } from 'lucide-react';
import { loginAuth, apiGet } from './api';

// ============================================================
// TYPES
// ============================================================
type Quote = { id: string; customer: string; job: string; value: number; sent: string; next: string; status: 'Awaiting response' | 'Follow-up due' | 'Accepted' };
type Service = { id: string; customer: string; equipment: string; site: string; due: string; status: 'Due soon' | 'Scheduled' | 'Active' };

const quotes: Quote[] = [
  { id: 'Q-1048', customer: 'Kafue Foods Ltd', job: 'Cold room compressor replacement', value: 18400, sent: '18 Sep', next: 'Today', status: 'Follow-up due' },
  { id: 'Q-1047', customer: 'Manda Hill Offices', job: '6 × split AC preventive service', value: 7200, sent: '20 Sep', next: '25 Sep', status: 'Awaiting response' },
  { id: 'Q-1046', customer: 'Blue Ridge Lodge', job: 'Refrigeration repair', value: 4950, sent: '17 Sep', next: '—', status: 'Accepted' },
  { id: 'Q-1045', customer: 'Prime Logistics', job: 'Warehouse ventilation assessment', value: 12600, sent: '16 Sep', next: 'Today', status: 'Follow-up due' }
];

const services: Service[] = [
  { id: 'SV-218', customer: 'ABC Mining Services', equipment: '4 × 24,000 BTU Split AC', site: 'Lusaka', due: '25 Sep 2026', status: 'Due soon' },
  { id: 'SV-219', customer: 'FreshMart Zambia', equipment: 'Cold room system', site: 'Lusaka', due: '27 Sep 2026', status: 'Scheduled' },
  { id: 'SV-220', customer: 'Greenfield School', equipment: '8 × Split AC units', site: 'Chongwe', due: '30 Sep 2026', status: 'Due soon' },
  { id: 'SV-221', customer: 'Delta Offices', equipment: 'VRF HVAC system', site: 'Lusaka', due: '05 Oct 2026', status: 'Active' }
];

const logs = [
  ['Today, 09:15', 'Quotation follow-up queued', 'Kafue Foods Ltd', 'Waiting for messaging connection'],
  ['Today, 08:00', 'Maintenance reminder prepared', 'ABC Mining Services', '7-day service reminder'],
  ['22 Sep, 16:42', 'Quotation marked accepted', 'Blue Ridge Lodge', 'Follow-up stopped automatically'],
  ['22 Sep, 14:05', 'Next service scheduled', 'Delta Offices', 'Maintenance cycle created']
];

// ============================================================
// ROUTE RESOLVER — three strictly isolated pages
// ============================================================
export default function App() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [route, setRoute] = useState<string>('');

  useEffect(() => {
    const t = localStorage.getItem('sfToken');
    if (t) setLoggedIn(true);
    // Resolve initial route from URL path
    const p = window.location.pathname;
    if (p === '/clients' || p === '/staff' || p === '/') setRoute(p);
    else window.history.replaceState({}, '', '/');
  }, []);

  // Handle browser back/forward navigation
  useEffect(() => {
    const onPop = () => {
      const p = window.location.pathname;
      if (p === '/clients' || p === '/staff' || p === '/') setRoute(p);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  function navigateTo(path: string) {
    window.history.pushState({}, '', path);
    setRoute(path);
  }

  // ┌─────────────────────────────────────────────────────────┐
  // │  ROUTE 1: /  — PUBLIC ENQUIRY PAGE                      │
  // │  For prospects from Facebook, TikTok, Google, website.  │
  // │  ONLY Quick Enquiry / Quote Request form.               │
  // │  ZERO links to Staff Login or Contract Clients.         │
  // └─────────────────────────────────────────────────────────┘
  if (route === '/' || route === '') {
    return (
      <PublicEnquiryPage navigateTo={navigateTo} />
    );
  }

  // ┌─────────────────────────────────────────────────────────┐
  // │  ROUTE 2: /clients — CONTRACT CLIENT PORTAL             │
  // │  Dedicated private URL for contracted clients.          │
  // │  ONLY Contract Client Fault Reporting Portal.           │
  // │  ZERO links to Staff Login or internal staff dashboards.│
  // └─────────────────────────────────────────────────────────┘
  if (route === '/clients') {
    return (
      <ClientPortalPage navigateTo={navigateTo} />
    );
  }

  // ┌─────────────────────────────────────────────────────────┐
  // │  ROUTE 3: /staff — SIAMS RB INTERNAL STAFF WORKSPACE    │
  // │  Dedicated private URL for SIAMS RB staff only.         │
  // │  Shows Staff Login when logged out.                     │
  // │  Unlocks Staff Operations Dashboard once signed in.     │
  // └─────────────────────────────────────────────────────────┘
  if (route === '/staff') {
    if (!loggedIn) {
      return (
        <StaffLoginPage onLogin={() => setLoggedIn(true)} navigateTo={navigateTo} />
      );
    }
    return (
      <StaffDashboard loggedIn={loggedIn} setLoggedIn={setLoggedIn} navigateTo={navigateTo} />
    );
  }

  // Fallback — redirect to public page
  return <PublicEnquiryPage navigateTo={navigateTo} />;
}

// ============================================================
// ROUTE 1: PUBLIC ENQUIRY PAGE (/)
// ============================================================
function PublicEnquiryPage({ navigateTo }: { navigateTo: (p: string) => void }) {
  const [form, setForm] = useState({ name: '', contact: '', site: '', request: '', email: '' });
  const [createAccount, setCreateAccount] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatus(null);
    try {
      const body: any = {
        customer_name: form.name,
        contact: form.contact,
        site: form.site,
        request: form.request,
        source: 'website',
        guest_type: 'guest'
      };
      if (createAccount && form.email) body.email = form.email;
      const r = await fetch('/api/guest_enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        setStatus({ ok: true, msg: 'Enquiry submitted successfully. We will respond shortly.' });
        setForm({ name: '', contact: '', site: '', request: '', email: '' });
      } else {
        setStatus({ ok: false, msg: data.error || 'Submission failed. Please try again.' });
      }
    } catch {
      setStatus({ ok: false, msg: 'Network error. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="routePage">
      <header className="routeHeader glass">
        <div className="brandLockup">
          <div className="brandMark">S</div>
          <div className="brandText">
            <b>SIAMS RB</b><span>Engineering &amp; Refrigeration</span>
          </div>
        </div>
        <p className="routeEyebrow">Public Enquiry &amp; Quote Request</p>
        <h1 className="routeTitle">Request Service</h1>
        <p className="routeSubtitle">Describe your cooling, refrigeration or HVAC need and we will get back to you.</p>
      </header>

      <div className="glassCard">
        <form onSubmit={handleSubmit} className="loginForm">
          <label className="glassLabel">Full Name</label>
          <input className="glassInput" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="John Banda" required />

          <label className="glassLabel">Contact (Phone or Email)</label>
          <input className="glassInput" value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} placeholder="+260 97 1234567" required />

          <label className="glassLabel">Site / Location</label>
          <input className="glassInput" value={form.site} onChange={e => setForm({ ...form, site: e.target.value })} placeholder="Plot 45, Manda Hill, Lusaka" required />

          <label className="glassLabel">What do you need?</label>
          <textarea className="glassInput glassTextarea" value={form.request} onChange={e => setForm({ ...form, request: e.target.value })} placeholder="e.g. Cold room not cooling, split AC leaking, freezer compressor failure…" required></textarea>

          <div className="formRow" style={{ marginTop: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '14px', color: '#0b1726' }}>
              <input type="checkbox" checked={createAccount} onChange={e => setCreateAccount(e.target.checked)} style={{ width: 18, height: 18, cursor: 'pointer' }} />
              Create an account with this email
            </label>
            {createAccount && (
              <input className="glassInput" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" style={{ marginTop: 6 }} />
            )}
          </div>

          {status && (
            <div className={`submitStatus ${status.ok ? 'ok' : 'err'}`}>
              {status.msg}
            </div>
          )}

          <button type="submit" className="glassBtn glassBtnPrimary" disabled={submitting} style={{ width: '100%', marginTop: 4 }}>
            {submitting ? 'Sending…' : 'Submit Enquiry'}
          </button>
        </form>
      </div>
    </div>
  );
}

// ============================================================
// ROUTE 2: CONTRACT CLIENT PORTAL (/clients)
// ============================================================
function ClientPortalPage({ navigateTo }: { navigateTo: (p: string) => void }) {
  const [companies, setCompanies] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [selectedCompany, setSelectedCompany] = useState<any>(null);
  const [selectedBranch, setSelectedBranch] = useState<any>(null);
  const [form, setForm] = useState({ reporter: '', position: '', contact: '', equipment: '', fault: '' });
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [step, setStep] = useState<'companies' | 'branch' | 'form' | 'success'>('companies');
  const [pendingWO, setPendingWO] = useState<string | null>(null);

  useEffect(() => {
    // Restore device memory for company/branch selection
    try {
      const mem = localStorage.getItem('siams_branch_memory');
      if (mem) {
        const parsed = JSON.parse(mem);
        if (parsed.companyId && parsed.branchId && companies.length > 0) {
          const co = companies.find(c => c.id === parsed.companyId);
          const br = branches.find(b => b.id === parsed.branchId);
          if (co && br) {
            setSelectedCompany(co);
            setSelectedBranch(br);
            setStep('form');
          }
        }
      }
    } catch {}
  }, [companies, branches]);

  async function loadCompanies() {
    const r = await apiGet('/data/contract_companies');
    if (r.ok && Array.isArray(r.data)) setCompanies(r.data);
  }
  async function loadBranches(companyId: string) {
    const r = await apiGet('/data/contract_branches?company_id=' + companyId);
    if (r.ok && Array.isArray(r.data)) setBranches(r.data);
    else setBranches([]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatus(null);
    try {
      const wo = 'WO-' + new Date().getFullYear() + '-' + String(Math.floor(Math.random() * 9000) + 1000);
      const body: any = {
        customer_name: form.reporter,
        contact: form.contact,
        site: selectedBranch?.address || selectedCompany?.site || '',
        request: form.equipment + ' — ' + form.fault,
        source: 'client_portal',
        guest_type: 'contract',
        company_id: selectedCompany?.id,
        branch_id: selectedBranch?.id,
        wo_number: wo
      };
      const r = await fetch('/api/guest_enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        // Save device memory
        try {
          localStorage.setItem('siams_branch_memory', JSON.stringify({ companyId: selectedCompany.id, branchId: selectedBranch.id }));
        } catch {}
        setPendingWO(wo);
        setStep('success');
      } else {
        setStatus({ ok: false, msg: data.error || 'Submission failed.' });
      }
    } catch {
      setStatus({ ok: false, msg: 'Network error.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="routePage">
      <header className="routeHeader glass">
        <div className="brandLockup">
          <div className="brandMark">S</div>
          <div className="brandText">
            <b>SIAMS RB</b><span>Contract Client Portal</span>
          </div>
        </div>
        <p className="routeEyebrow">Contract Clients Only</p>
        <h1 className="routeTitle">Report a Fault</h1>
        <p className="routeSubtitle">Select your company and branch, then describe the issue.</p>
      </header>

      {step === 'companies' && (
        <>
          <div className="companyGrid">
            {companies.length === 0 && (
              <div className="emptyState">
                <CheckCircle2 size={48} />
                <h3>No contract companies found</h3>
                <p>Please contact SIAMS RB to set up your contract account.</p>
              </div>
            )}
            {companies.map(c => (
              <div key={c.id} className="companyCard glass" onClick={() => {
                setSelectedCompany(c);
                loadBranches(c.id);
                setStep('branch');
              }}>
                <div className="companyLogoSlot">
                  {c.logo ? <img src={c.logo} alt={c.name} /> : <span style={{ fontSize: 24, color: '#0b5b9f' }}>S</span>}
                </div>
                <h3>{c.name}</h3>
                {c.site && <p>{c.site}</p>}
                {c.address && <p className="branchAddr">{c.address}</p>}
              </div>
            ))}
          </div>
        </>
      )}

      {step === 'branch' && (
        <>
          <div className="glassCard">
            <button
              onClick={() => { setSelectedCompany(null); setSelectedBranch(null); setStep('companies'); }}
              className="glassBtn glassBtnOutline"
              style={{ marginBottom: 20, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <ChevronRight size={14} /> Change company
            </button>
            <h2 style={{ margin: '0 0 12px', fontSize: '20px', color: '#0b1726' }}>Select Branch</h2>
            <div className="companyGrid">
              {branches.length === 0 && (
                <div className="emptyState" style={{ padding: '40px 0' }}>
                  <Clock3 size={48} />
                  <h3>No branches found</h3>
                  <p>Please contact SIAMS RB to add your branch.</p>
                </div>
              )}
              {branches.map(b => (
                <div key={b.id} className="companyCard glass" onClick={() => {
                  setSelectedBranch(b);
                  setStep('form');
                }}>
                  <div className="companyLogoSlot">
                    <Smartphone size={32} color="#16a6a0" />
                  </div>
                  <h3>{b.name}</h3>
                  {b.address && <p>{b.address}</p>}
                  {b.contactPerson && <p className="branchAddr">{b.contactPerson}</p>}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {step === 'form' && (
        <div className="glassCard">
          <button
            onClick={() => { setSelectedBranch(null); setStep('branch'); }}
            className="glassBtn glassBtnOutline"
            style={{ marginBottom: 20, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <ChevronRight size={14} /> Change branch
          </button>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <h2 style={{ margin: 0, fontSize: '20px', color: '#0b1726' }}>Fault Report</h2>
            <span className="badge">{`WO-${new Date().getFullYear()}-XXXX`}</span>
          </div>
          <form onSubmit={handleSubmit} className="loginForm">
            <label className="glassLabel">Reporter Name</label>
            <input className="glassInput" value={form.reporter} onChange={e => setForm({ ...form, reporter: e.target.value })} placeholder="Your full name" required />

            <label className="glassLabel">Position</label>
            <input className="glassInput" value={form.position} onChange={e => setForm({ ...form, position: e.target.value })} placeholder="e.g. Facility Manager" />

            <label className="glassLabel">Contact (Phone / Email)</label>
            <input className="glassInput" value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} placeholder="+260 97 1234567" required />

            <label className="glassLabel">Equipment / Compartment</label>
            <input className="glassInput" value={form.equipment} onChange={e => setForm({ ...form, equipment: e.target.value })} placeholder="e.g. Cold room compressor C1" required />

            <label className="glassLabel">Fault Description</label>
            <textarea className="glassInput glassTextarea" value={form.fault} onChange={e => setForm({ ...form, fault: e.target.value })} placeholder="Describe the fault or issue…" required></textarea>

            {status && (
              <div className={`submitStatus ${status.ok ? 'ok' : 'err'}`}>
                {status.msg}
              </div>
            )}

            <button type="submit" className="glassBtn glassBtnPrimary" disabled={submitting} style={{ width: '100%', marginTop: 4 }}>
              {submitting ? 'Submitting…' : 'Submit Fault Report'}
            </button>
          </form>
        </div>
      )}

      {step === 'success' && (
        <div className="glassCard" style={{ textAlign: 'center', padding: '40px 28px' }}>
          <CheckCircle2 size={64} color="#10b981" style={{ marginBottom: 20 }} />
          <h2 style={{ margin: '0 0 8px', fontSize: '24px', color: '#0b1726' }}>Fault Report Submitted</h2>
          <p style={{ margin: '0 0 16px', color: '#5a7490' }}>Your work order has been created.</p>
          <div style={{ font: '700 20px IBM Plex Mono, monospace', color: '#0b5b9f', marginBottom: 24 }}>{pendingWO}</div>
          <button onClick={() => { setStep('companies'); setSelectedCompany(null); setSelectedBranch(null); setPendingWO(null); }} className="glassBtn glassBtnPrimary">Report Another Issue</button>
        </div>
      )}
    </div>
  );
}

// ============================================================
// ROUTE 3a: STAFF LOGIN (/staff, logged out)
// ============================================================
function StaffLoginPage({ onLogin, navigateTo }: { onLogin: (e: string, p: string) => void; navigateTo: (p: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const r = await loginAuth(email, password);
      if (r.ok && r.token) {
        localStorage.setItem('sfToken', r.token);
        localStorage.setItem('sfUser', JSON.stringify(r.user || {}));
        onLogin(email, password);
      } else {
        setError(r.error || 'Invalid email or password');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="routePage">
      <header className="routeHeader glass" style={{ paddingTop: 60 }}>
        <div className="brandLockup" style={{ justifyContent: 'center' }}>
          <div className="brandMark">S</div>
          <div className="brandText">
            <b>SIAMS RB</b><span>Staff Workspace</span>
          </div>
        </div>
        <p className="routeEyebrow">Staff Login</p>
        <h1 className="routeTitle" style={{ textAlign: 'center' }}>Sign In</h1>
      </header>

      <div className="loginContainer">
        <div className="loginCard glass">
          <form onSubmit={handleSubmit} className="loginForm">
            <label className="glassLabel">Email</label>
            <input className="glassInput" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@siamsrb.zm" required />

            <label className="glassLabel">Password</label>
            <input className="glassInput" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" required />

            {error && (
              <div className="submitStatus err" style={{ marginBottom: 16 }}>{error}</div>
            )}

            <button type="submit" className="glassBtn glassBtnPrimary" disabled={submitting} style={{ width: '100%', marginTop: 8 }}>
              {submitting ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// ROUTE 3b: STAFF DASHBOARD (/staff, logged in)
// ============================================================
function StaffDashboard({ loggedIn, setLoggedIn, navigateTo }: { loggedIn: boolean; setLoggedIn: (v: boolean) => void; navigateTo: (p: string) => void }) {
  const [tab, setTab] = useState('Overview');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(false);

  const filtered = quotes.filter(q => (q.customer + q.job).toLowerCase().includes(search.toLowerCase()));

  const nav: [string, any][] = [
    ['Overview', LayoutDashboard],
    ['Enquiries', MessageSquareMore],
    ['Catalog', ClipboardList],
    ['Quotations', FileText],
    ['Invoices', Activity],
    ['Customers', Users],
    ['Equipment', AirVent],
    ['Maintenance', Wrench]
  ];

  function Stat({ icon: I, label, value, note }: any) {
    return (
      <div className="statCard glass">
        <div className="statIcon"><I /></div>
        <div className="statLabel">{label}</div>
        <span className="statValue">{value}</span>
        <div className="statNote">{note}</div>
      </div>
    );
  }

  let tabContent: any = null;
  if (tab === 'Overview') {
    tabContent = (
      <>
        <div className="statsGrid">
          <Stat icon={Users} label="Active customers" value="42" note="+4 this month" />
          <Stat icon={Clock3} label="Services due soon" value="7" note="Next 14 days" />
          <Stat icon={FileText} label="Open quotations" value="5" note="K 51,650 outstanding" />
          <Stat icon={MessageSquareMore} label="Follow-ups required" value="2" note="Action due today" />
        </div>
        <div className="glassCard">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <h2 style={{ margin: '0 0 4px', fontSize: '18px', color: '#0b1726' }}>Quotation follow-ups</h2>
              <p style={{ margin: 0, fontSize: '13px', color: '#5a7490' }}>Keep potential jobs from going quiet.</p>
            </div>
            <button onClick={() => setTab('Quotations')} className="glassBtn glassBtnOutline" style={{ fontSize: '13px', padding: '8px 14px' }}>
              View all <ChevronRight size={14} />
            </button>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
            <Search size={17} style={{ color: '#5a7490' }} />
            <input className="glassInput" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search quotations…" style={{ width: '100%', maxWidth: 300 }} />
          </div>
          <table className="dataTable">
            <thead>
              <tr>
                <th>Customer</th><th>Job</th><th>Value</th><th>Next action</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(q => (
                <tr key={q.id}>
                  <td><b>{q.customer}</b><br/><small style={{ color: '#5a7490' }}>{q.id}</small></td>
                  <td>{q.job}</td>
                  <td>K {q.value.toLocaleString()}</td>
                  <td>{q.next}</td>
                  <td><span className={`badge ${q.status === 'Accepted' ? 'resolved' : q.status === 'Follow-up due' ? 'overdue' : 'new'}`}>{q.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  } else {
    tabContent = (
      <div className="glassCard" style={{ padding: 40, textAlign: 'center' }}>
        <LayoutDashboard size={48} style={{ color: '#16a6a0', marginBottom: 16 }} />
        <h2 style={{ margin: '0 0 8px', color: '#0b1726' }}>{tab}</h2>
        <p style={{ color: '#5a7490', margin: 0 }}>Staff module for {tab} — production data coming soon.</p>
      </div>
    );
  }

  return (
    <div className="staffShell">
      <aside className="staffSidebar">
        <div className="staffBrand">
          <div className="staffMark">S</div>
          <b>SIAMS RB</b>
        </div>
        <div className="staffNav">
          {nav.map(([n, I]) => (
            <button key={n} className={tab === n ? 'active' : ''} onClick={() => setTab(n)}>
              <I size={17} /> {n}
            </button>
          ))}
        </div>
        <div style={{ marginTop: 'auto', paddingTop: 20, borderTop: '1px solid rgba(255,255,255,0.10)' }}>
          <button onClick={() => { setLoggedIn(false); localStorage.removeItem('sfToken'); localStorage.removeItem('sfUser'); navigateTo('/staff'); }} className="glassBtn glassBtnDanger" style={{ width: '100%', fontSize: '13px', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <X size={16} /> Sign Out
          </button>
        </div>
      </aside>
      <main className="staffMain">
        <header className="staffHeader">
          <div>
            <h1>{tab}</h1>
            <p>SIAMS RB Staff Operations Dashboard</p>
          </div>
          <div className="staffActions">
            <button className="iconBtn" onClick={() => setModal(true)}><Bell size={18} /></button>
            <button className="primaryBtn" onClick={() => setModal(true)}><Plus size={18} /> New record</button>
          </div>
        </header>
        {tabContent}
        {modal && (
          <div className="glass" style={{
            position: 'fixed', inset: 0, zIndex: 50,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(8, 29, 50, 0.30)'
          }} onMouseDown={() => setModal(false)}>
            <div className="glass" style={{ padding: 32, borderRadius: 22, maxWidth: 450, width: '90%', background: 'rgba(255,255,255,0.75)', backdropFilter: 'blur(24px) saturate(185%)' }} onMouseDown={e => e.stopPropagation()}>
              <button onClick={() => setModal(false)} className="glassBtn glassBtnOutline" style={{ float: 'right', fontSize: '13px', padding: '6px 12px' }}><X size={16} /></button>
              <h2 style={{ margin: '0 0 8px', color: '#0b1726' }}>Add a new customer job</h2>
              <p style={{ color: '#5a7490', margin: '0 0 20px' }} className="muted">Demo entry — production records will feed the automation workflows.</p>
              <div className="formGroup" style={{ marginBottom: 14 }}>
                <label className="glassLabel">Customer / company</label>
                <input className="glassInput" placeholder="e.g. Acme Zambia Ltd" />
              </div>
              <div className="formGroup" style={{ marginBottom: 14 }}>
                <label className="glassLabel">Record type</label>
                <select className="glassSelect"><option>Quotation</option><option>Service / maintenance</option><option>Installation</option></select>
              </div>
              <div className="formGroup">
                <label className="glassLabel">Job or equipment</label>
                <textarea className="glassInput glassTextarea" placeholder="Briefly describe the job or equipment" style={{ minHeight: 80 }} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                <button onClick={() => setModal(false)} className="glassBtn glassBtnOutline" style={{ padding: '8px 16px' }}>Cancel</button>
                <button onClick={() => setModal(false)} className="glassBtn glassBtnPrimary" style={{ padding: '8px 18px' }}>Save demo record</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
