import { useEffect, useState } from 'react';
import { LayoutDashboard, MessageSquareMore, ClipboardList, FileText, Activity, Users, AirVent, Wrench, Bell, Plus, Search, X, CheckCircle2, Smartphone, ChevronRight, Eye, EyeClosed } from 'lucide-react';
import { loginAuth, API } from './api';

// ============================================================
// TYPES
// ============================================================
type Quote = { id: string; customer: string; job: string; value: number; sent: string; next: string; status: 'Awaiting response' | 'Follow-up due' | 'Accepted' };
type Service = { id: string; customer: string; equipment: string; site: string; due: string; status: 'Due soon' | 'Scheduled' | 'Active' };
type NavItem = { name: string; icon: React.ReactNode };

const quotes: Quote[] = [
  { id: 'Q-1048', customer: 'Kafue Foods Ltd', job: 'Cold room compressor replacement', value: 18400, sent: '18 Sep', next: 'Today', status: 'Follow-up due' },
  { id: 'Q-1047', customer: 'Manda Hill Offices', job: '6 x split AC preventive service', value: 7200, sent: '20 Sep', next: '25 Sep', status: 'Awaiting response' },
  { id: 'Q-1046', customer: 'Blue Ridge Lodge', job: 'Refrigeration repair', value: 4950, sent: '17 Sep', next: '—', status: 'Accepted' },
  { id: 'Q-1045', customer: 'Prime Logistics', job: 'Warehouse ventilation assessment', value: 12600, sent: '16 Sep', next: 'Today', status: 'Follow-up due' }
];

const services: Service[] = [
  { id: 'SV-218', customer: 'ABC Mining Services', equipment: '4 x 24,000 BTU Split AC', site: 'Lusaka', due: '25 Sep 2026', status: 'Due soon' },
  { id: 'SV-219', customer: 'FreshMart Zambia', equipment: 'Cold room system', site: 'Lusaka', due: '27 Sep 2026', status: 'Scheduled' },
  { id: 'SV-220', customer: 'Greenfield School', equipment: '8 x Split AC units', site: 'Chongwe', due: '30 Sep 2026', status: 'Due soon' },
  { id: 'SV-221', customer: 'Delta Offices', equipment: 'VRF HVAC system', site: 'Lusaka', due: '05 Oct 2026', status: 'Active' }
];

const logs = [
  ['Today, 09:15', 'Quotation follow-up queued', 'Kafue Foods Ltd', 'Waiting for messaging connection'],
  ['Today, 08:00', 'Maintenance reminder prepared', 'ABC Mining Services', '7-day service reminder'],
  ['22 Sep, 16:42', 'Quotation marked accepted', 'Blue Ridge Lodge', 'Follow-up stopped automatically'],
  ['22 Sep, 14:05', 'Next service scheduled', 'Delta Offices', 'Maintenance cycle created']
];

const SIAMS_LOGO = '/siams-logo.png';

// Default sample contract companies used when /api/contract_companies
// returns empty (before DATABASE_URL finishes syncing) — /clients
// NEVER renders a blank glass card.
const DEFAULT_COMPANIES = [
  { name: 'Commercial Retail Cold-Chain', site: 'Lusaka Branch A', address: 'Manda Hill, Lusaka' },
  { name: 'Commercial Retail Cold-Chain', site: 'Lusaka Branch B', address: 'Arcades, Lusaka' },
  { name: 'Corporate Office Complex', site: 'Cairo Rd', address: 'Cairo Road, Lusaka' }
];

// ============================================================
// COMPONENTS
// ============================================================

function LogoLockup({ subtitle }: { subtitle?: boolean }) {
  return (
    <div className="brandLockup">
      <div className="brandMark logoBadge">
        <img src={SIAMS_LOGO} alt="SIAMS RB" style={{ width: '112%', height: '112%', objectFit: 'cover', display: 'block', borderRadius: '50%', flexShrink: 0 }} />
      </div>
      <div className="brandText">
        <b className="textOnDark">SIAMS RB</b>
        {subtitle && <span className="textOnDarkIce">Engineering &amp; Refrigeration — Zambia</span>}
      </div>
    </div>
  );
}

// ┌─────────────────────────────────────────────────────────┐
// │  ROUTE 1: /  — PUBLIC ENQUIRY PAGE                      │
// └─────────────────────────────────────────────────────────┘
function PublicPage() {
  const [category, setCategory] = useState<string>('');
  const [formData, setFormData] = useState({
    name: '', contact: '', site: '', request: '', email: '', password: '', createAccount: false
  });
  const [createAccount, setCreateAccount] = useState(false);
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [submitMsg, setSubmitMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const categories = [
    { key: 'coldroom', label: 'Cold Room / Freezer' },
    { key: 'ac', label: 'Split / Central AC' },
    { key: 'maintenance', label: 'Preventive Maintenance' },
    { key: 'emergency', label: 'Emergency Repair' }
  ];

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type, checked } = e.target as HTMLInputElement;
    if (type === 'checkbox') {
      setFormData(prev => ({ ...prev, [name]: checked }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSubmitMsg('');
    try {
      // Optional: create client account first if requested
      let accountCreated = false;
      if (formData.createAccount && formData.email && formData.password) {
        const signup = await fetch(API + '/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: formData.email, password: formData.password, full_name: formData.name })
        });
        const s = await signup.json();
        if (s.ok) {
          accountCreated = true;
        } else if (s.status === 409) {
          accountCreated = true;
        } else {
          setSubmitMsg('Account signup failed: ' + (s.error || 'unknown error'));
          setIsSubmitting(false);
          return;
        }
      }

      const body = { ...formData, category, source: 'website', guestType: accountCreated ? 'registered' : 'guest' };
      const r = await fetch('/api/guest_enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const d = await r.json();
      if (d.ok) {
        setSubmitMsg('Enquiry submitted — we will respond within 5 minutes.');
        setFormData({ name: '', contact: '', site: '', request: '', email: '', password: '', createAccount: false }); setCreateAccount(false);
        setCategory('');
      } else {
        setSubmitMsg('Submission failed — ' + (d.error || 'please try again.'));
      }
    } catch {
      setSubmitMsg('Network error — please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="routePage siamsPageShell" style={{ position: "relative", zIndex: 1, minHeight: "100vh", width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", padding: "36px 20px 64px", boxSizing: "border-box", margin: "0 auto", alignSelf: "center" }}>
      <div className="liquidWallpaper" aria-hidden="true" />
      <div className="routeContainer" style={{ width: "100%", maxWidth: "720px", margin: "0 auto", alignSelf: "center" }}>
        <div className="routeHeader siamsHero liquidHeroCard" style={{ width: "100%", maxWidth: "720px", margin: "0 auto 22px", padding: "28px 32px", borderRadius: "28px" }}>
          <LogoLockup subtitle />
          <div className="routeEyebrow">SIAMS RB Engineering &amp; Refrigeration</div>
          <div className="heroHeadlineTile"><h1 className="siamsHeroTitle textOnDark">Request a Quote or Engineering Call-Out</h1><h2 className="siamsHeroSub textOnDarkIce">Commercial Refrigeration, Cold Rooms &amp; HVAC Specialists — Zambia</h2></div>
          <div className="guaranteeBadge"><span>⚡</span> 5-Minute Response Guarantee</div>
        </div>

        <div className="glass glassLg glassCard">
          <div className="categoryChips">
            {categories.map(c => (
              <button
                key={c.key}
                className={`categoryChip ${category === c.key ? 'active' : ''}`}
                onClick={() => setCategory(category === c.key ? '' : c.key)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div>
                <label className="glassLabel textOnGlass">Full name</label>
                <input className="glassInput" name="name" placeholder="Your full name" required onChange={handleChange} />
              </div>
              <div>
                <label className="glassLabel textOnGlass">Email</label>
                <input className="glassInput" type="email" name="email" placeholder="you@company.zm" required onChange={handleChange} />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div>
                <label className="glassLabel textOnGlass">Phone / WhatsApp</label>
                <input className="glassInput" name="contact" placeholder="+260 9X XXX XXXX" required onChange={handleChange} />
              </div>
              <div>
                <label className="glassLabel textOnGlass">Site / address</label>
                <input className="glassInput" name="site" placeholder="Site or street address" required onChange={handleChange} />
              </div>
            </div>
            <div>
              <label className="glassLabel textOnGlass">What do you need?</label>
              <textarea className="glassInput" name="request" placeholder="Describe your refrigeration or AC requirement…" rows={3} required onChange={handleChange} />
            </div>
            <div style={{ display: 'flex', alignItems: 'start', gap: 10, marginTop: 10 }}>
              <input
                type="checkbox"
                id="createAccount"
                checked={createAccount}
                onChange={e => setCreateAccount(e.target.checked)}
                style={{ width: 18, height: 18, cursor: 'pointer', accentColor: '#2d6daa', marginTop: 2 }}
              />
              <label onClick={() => setCreateAccount(v => !v)} className="glassLabel textOnGlass" style={{ margin: 0, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                Create an account with this email <span style={{ fontWeight: 600, color: '#7dd3fc' }}>+ password below</span>
              </label>
            </div>
            {createAccount && (
              <div style={{ marginTop: 8 }}>
                <label className="glassLabel textOnGlass">Set your password</label>
                <div style={{ position: 'relative', width: '100%' }}>
                  <input className="glassInput" type={showSignupPassword ? 'text' : 'password'} name="password" placeholder="Choose a password" required onChange={handleChange} style={{ paddingRight: 34 }} />
                  <button type="button" onClick={() => setShowSignupPassword(!showSignupPassword)} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#ffffff', padding: 4, zIndex: 5 }}>
                    {showSignupPassword ? <EyeClosed size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="submit" className="glassBtn glassBtnPrimary" disabled={isSubmitting} style={{ padding: '12px 28px', width: '100%' }}>
                {isSubmitting ? 'Submitting…' : 'Submit Enquiry'}
              </button>
            </div>
            {submitMsg && <div style={{ marginTop: 12, fontSize: 13, color: '#4ade80', fontWeight: 600 }}>{submitMsg}</div>}
          </form>
        </div>
      </div>
    </div>
  );
}

// ┌─────────────────────────────────────────────────────────┐
// │  ROUTE 2: /clients — CONTRACT CLIENT PORTAL            │
// └─────────────────────────────────────────────────────────┘
function ClientsPage() {
  const [companies, setCompanies] = useState<{ name: string; site: string; address: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCompany, setSelectedCompany] = useState<{ name: string; site: string; address: string } | null>(null);
  const [branches, setBranches] = useState<string[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [formData, setFormData] = useState({ reporter: '', position: '', contact: '', equipment: '', fault: '' });
  const [woNumber, setWoNumber] = useState<string>('');
  const [submitMsg, setSubmitMsg] = useState('');

  useEffect(() => {
    fetch('/api/contract_companies')
      .then(r => r.json())
      .then(d => {
        setLoading(false);
        if (d.ok && Array.isArray(d.data) && d.data.length > 0) {
          setCompanies(d.data);
        } else {
          // DATABASE_URL not yet synced or empty — show default sample cards
          setCompanies(DEFAULT_COMPANIES);
        }
      })
      .catch(() => {
        setLoading(false);
        setCompanies(DEFAULT_COMPANIES);
      });
  }, []);

  const handleCompanyChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const name = e.target.value;
    const c = companies.find(x => x.name === name);
    setSelectedCompany(c || null);
    setBranches(c ? [c.site] : []);
    setSelectedBranch('');
  };

  const handleBranchChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedBranch(e.target.value);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type, checked } = e.target as HTMLInputElement;
    if (type === 'checkbox') {
      setFormData(prev => ({ ...prev, [name]: checked }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitMsg('');
    try {
      const wo = 'WO-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
      const body = {
        company: selectedCompany?.name,
        branch: selectedBranch,
        reporter: formData.reporter,
        position: formData.position,
        contact: formData.contact,
        equipment: formData.equipment,
        fault: formData.fault,
        woNumber: wo
      };
      const r = await fetch('/api/client-fault-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const d = await r.json();
      if (d.ok) {
        setWoNumber(d.wo_number || wo);
        setSubmitMsg('Work order ' + (d.wo_number || wo).split('-')[2] + ' filed — SIAMS RB has been notified.');
        setFormData({ reporter: '', position: '', contact: '', equipment: '', fault: '' });
      } else {
        setSubmitMsg('Report failed: ' + (d.error || 'please try again.'));
      }
    } catch {
      setSubmitMsg('Network error — please try again.');
    }
  };

  // Always render cards (defaults if API empty) + fault form right inside
  const displayCompanies = loading ? DEFAULT_COMPANIES : companies;

  return (
    <div className="routePage siamsPageShell" style={{ position: "relative", zIndex: 1, minHeight: "100vh", width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", padding: "36px 20px 64px", boxSizing: "border-box", margin: "0 auto", alignSelf: "center" }}>
      <div className="liquidWallpaper" aria-hidden="true" />
      <div className="routeContainer routeContainerClients" style={{ width: "100%", maxWidth: "960px", margin: "0 auto", alignSelf: "center" }}>
        <div className="routeHeader siamsHero liquidHeroCard" style={{ width: "100%", maxWidth: "960px", margin: "0 auto 22px", padding: "28px 32px", borderRadius: "28px" }}>
          <LogoLockup subtitle />
          <div className="routeEyebrow">Contract Client Portal</div>
          <div className="heroHeadlineTile"><h1 className="siamsHeroTitle textOnDark">Report a Fault</h1><h2 className="siamsHeroSub textOnDarkIce">Commercial &amp; Banking Account Holders — Fault Reporting</h2></div>
        </div>

        <div className="glass glassLg glassCard">
          <div className="companyGrid">
            {displayCompanies.map(c => (
              <div
                key={c.name + '|' + c.site}
                className="companyCard companyLogoSlot"
                onClick={() => handleCompanyChange({ target: { value: c.name } } as React.ChangeEvent<HTMLSelectElement>)}
              >
                <div className="logoBadge clientLogoBadge" style={{ width: 64, height: 64, borderRadius: '50%', background: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px', padding: 0, overflow: 'hidden' }}>
                  <img src={SIAMS_LOGO} alt="SIAMS RB" style={{ width: '112%', height: '112%', objectFit: 'cover', borderRadius: '50%', flexShrink: 0 }} />
                </div>
                <h3>{c.name}</h3>
                <p>{c.address}</p>
                <div className="companyBadge">Contract client</div>
              </div>
            ))}
          </div>

          {selectedCompany && (
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 16 }}>
              <div>
                <label className="glassLabel textOnGlass">Company</label>
                <select className="glassSelect" value={selectedCompany.name} onChange={handleCompanyChange}>
                  {companies.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              {branches.length > 0 && (
                <div>
                  <label className="glassLabel textOnGlass">Branch / site</label>
                  <select className="glassSelect" value={selectedBranch} onChange={handleBranchChange}>
                    {branches.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div>
                  <label className="glassLabel textOnGlass">Reporter name</label>
                  <input className="glassInput" name="reporter" placeholder="Your full name" defaultValue={formData.reporter} onChange={handleChange} />
                </div>
                <div>
                  <label className="glassLabel textOnGlass">Position</label>
                  <input className="glassInput" name="position" placeholder="Your job title" defaultValue={formData.position} onChange={handleChange} />
                </div>
              </div>
              <div>
                <label className="glassLabel textOnGlass">Contact (phone / email)</label>
                <input className="glassInput" name="contact" placeholder="Phone or email" defaultValue={formData.contact} onChange={handleChange} />
              </div>
              <div>
                <label className="glassLabel textOnGlass">Equipment / compartment</label>
                <input className="glassInput" name="equipment" placeholder="e.g. Cold Room 2, Compressor A" defaultValue={formData.equipment} onChange={handleChange} />
              </div>
              <div>
                <label className="glassLabel textOnGlass">Fault description</label>
                <textarea className="glassInput" name="fault" placeholder="Describe the fault…" rows={3} defaultValue={formData.fault} onChange={handleChange} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="submit" className="glassBtn glassBtnPrimary" style={{ padding: '12px 28px', width: '100%' }}>
                  Submit Fault Report
                </button>
              </div>
              {woNumber && (
                <div style={{ marginTop: 12, padding: 12, background: 'rgba(30, 161, 85, 0.12)', border: '1px solid rgba(30, 161, 85, 0.35)', borderRadius: 12, fontSize: 13, color: '#4ade80', fontWeight: 600 }}>
                  Work order <b>{woNumber}</b> filed — SIAMS RB has been notified.
                </div>
              )}
              {submitMsg && !woNumber && <div style={{ marginTop: 12, fontSize: 13, color: '#fca5a5', fontWeight: 600 }}>{submitMsg}</div>}
            </form>
          )}
          {!selectedCompany && !loading && (
            <div style={{ marginTop: 16, padding: 16, background: 'rgba(45, 109, 170, 0.08)', border: '1px dashed rgba(45, 109, 170, 0.35)', borderRadius: 12, fontSize: 13, color: '#e2e8f0' }}>
              Tap a company card above to select it, then complete the fault report.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ┌─────────────────────────────────────────────────────────┐
// │  ROUTE 3: /staff — SIAMS RB INTERNAL STAFF WORKSPACE   │
// └─────────────────────────────────────────────────────────┘
function StaffPage() {
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [tab, setTab] = useState('Dashboard');
  const [user, setUser] = useState<{ email: string; role: string } | null>(null);
  const [modal, setModal] = useState(false);

  useEffect(() => {
    const t = localStorage.getItem('sfToken');
    const u = localStorage.getItem('sfUser');
    if (t && u) {
      setLoggedIn(true);
      try { setUser(JSON.parse(u)); } catch {}
    }
  }, []);

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSigningIn) return;
    const email = (loginEmail || '').trim();
    const pass = loginPassword || '';
    if (!email || !pass) {
      setLoginError('Enter your email and password to sign in.');
      return;
    }
    setLoginError('');
    setIsSigningIn(true);
    try {
      const r: any = await loginAuth(email, pass);
      // Accept both the flat API shape { token, user } and nested { data: { token, user } }.
      const token: string = r?.token || r?.data?.token || '';
      const authedUser: any = r?.user || r?.data?.user || { email, role: 'staff' };
      if (r?.ok && token) {
        localStorage.setItem('sfToken', token);
        localStorage.setItem('sfUser', JSON.stringify(authedUser));
        setUser(authedUser);
        setLoggedIn(true);
      } else {
        setLoginError(r?.error || 'Sign in failed — check your email and password and try again.');
      }
    } catch {
      setLoginError('Network error — please try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = () => {
    setLoggedIn(false);
    setUser(null);
    localStorage.removeItem('sfToken');
    localStorage.removeItem('sfUser');
  };

  const nav: NavItem[] = [
    { name: 'Dashboard', icon: <LayoutDashboard size={17} /> },
    { name: 'Enquiries', icon: <MessageSquareMore size={17} /> },
    { name: 'Quotations', icon: <ClipboardList size={17} /> },
    { name: 'Jobs', icon: <FileText size={17} /> },
    { name: 'Equipment', icon: <Activity size={17} /> },
    { name: 'Clients', icon: <Users size={17} /> },
    { name: 'Maintenance', icon: <Wrench size={17} /> },
    { name: 'Settings', icon: <Bell size={17} /> }
  ];

  let tabContent: React.ReactNode;
  switch (tab) {
    case 'Dashboard':
      tabContent = (
        <div className="glass glassCardCompact">
          <div className="statsGrid">
            <div className="statCard">
              <div className="statIcon"><Smartphone size={18} /></div>
              <span className="statLabel">New enquiries</span>
              <span className="statValue">12</span>
              <span className="statNote">3 urgent</span>
            </div>
            <div className="statCard">
              <div className="statIcon"><ClipboardList size={18} /></div>
              <span className="statLabel">Quotes pending</span>
              <span className="statValue">4</span>
              <span className="statNote">2 overdue</span>
            </div>
            <div className="statCard">
              <div className="statIcon"><Wrench size={18} /></div>
              <span className="statLabel">Active jobs</span>
              <span className="statValue">8</span>
              <span className="statNote">1 due today</span>
            </div>
            <div className="statCard">
              <div className="statIcon"><CheckCircle2 size={18} /></div>
              <span className="statLabel">Completed this week</span>
              <span className="statValue">14</span>
              <span className="statNote">+3 vs last week</span>
            </div>
          </div>
          <div className="glass glassCardCompact" style={{ marginTop: 16 }}>
            <table className="dataTable">
              <thead><tr>
                <th>Time</th><th>Activity</th><th>Client</th><th>Status</th>
              </tr></thead>
              <tbody>
                {logs.map(([time, activity, client, status], i) => (
                  <tr key={i}>
                    <td>{time}</td>
                    <td>{activity}</td>
                    <td>{client}</td>
                    <td><span style={{ fontSize: 11, fontWeight: 600, color: status === 'Due soon' ? '#c0392b' : '#1ea155' }}>{status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
      break;
    default:
      tabContent = (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 12px', fontSize: 18, color: '#0f172a' }}>{tab}</h2>
          <p style={{ color: '#1e293b', margin: 0 }}>{tab} module — SIAMS RB Staff Operations</p>
        </div>
      );
  }

  if (!loggedIn) {
    return (
      <div className="routePage siamsPageShell" style={{ position: "relative", zIndex: 1, minHeight: "100vh", width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", padding: "36px 20px 64px", boxSizing: "border-box", margin: "0 auto", alignSelf: "center" }}>
      <div className="liquidWallpaper" aria-hidden="true" />
        <div className="routeContainer routeContainerStaff" style={{ width: "100%", maxWidth: "460px", margin: "0 auto", alignSelf: "center" }}>
          <div className="routeHeader staffLoginHeader siamsHero liquidHeroCard" style={{ width: "100%", maxWidth: "460px", margin: "0 auto 22px", padding: "28px 32px", borderRadius: "28px" }}>
            <LogoLockup subtitle />
            <div className="routeEyebrow">SIAMS RB Internal Staff</div>
            <div className="heroHeadlineTile"><h1 className="siamsHeroTitle textOnDark">Staff Login</h1><h2 className="siamsHeroSub textOnDarkIce">Authorised staff access only</h2></div>
          </div>

          <div className="glass glassLg glassCardCompact">
            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="glassLabel textOnGlass">Email</label>
                <input className="glassInput" type="email" name="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} placeholder="you@siamsrb.zm" required autoComplete="email" />
              </div>
              <div>
                <label className="glassLabel textOnGlass">Password</label>
                <div style={{ position: 'relative', width: '100%' }}>
                  <input className="glassInput" type={showStaffPassword ? 'text' : 'password'} name="password" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} placeholder="••••••••" required autoComplete="current-password" style={{ paddingRight: 34 }} />
                  <button type="button" onClick={() => setShowStaffPassword(!showStaffPassword)} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#ffffff', padding: 4, zIndex: 5 }}>
                    {showStaffPassword ? <EyeClosed size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
              {loginError && (
                <div role="alert" style={{ background: 'rgba(220,38,38,0.12)', border: '1px solid rgba(220,38,38,0.35)', color: '#fecaca', borderRadius: 12, padding: '10px 14px', fontSize: 13, fontWeight: 600 }}>
                  {loginError}
                </div>
              )}
              <button type="submit" disabled={isSigningIn} className="glassBtn glassBtnPrimary" style={{ padding: '12px 28px', width: '100%', marginTop: 4, position: 'relative', zIndex: 5, pointerEvents: 'auto', cursor: isSigningIn ? 'wait' : 'pointer', opacity: isSigningIn ? 0.7 : 1 }}>
                {isSigningIn ? 'Signing in…' : 'Sign in to Staff Workspace'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="staffShell" style={{ display: 'grid', gridTemplateColumns: '240px 1fr', minHeight: '100vh', width: '100%', maxWidth: '1280px', margin: '0 auto' }}>
      <aside className="staffSidebar" style={{
        background: 'rgba(255,255,255,0.55)',
        borderRight: '1px solid rgba(255,255,255,0.75)',
        padding: 24,
        display: 'flex',
        flexDirection: 'column'
      }}>
        <div className="staffBrand" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 26 }}>
          <div className="staffMark" style={{
            width: 32, height: 32, borderRadius: 10,
            background: 'linear-gradient(135deg, #2d6daa 0%, #1a4d7a 100%)',
            display: 'grid', placeItems: 'center', color: '#fff', fontWeight: 700
          }}>S</div>
          <div>
            <b style={{ fontSize: 15, color: '#0b1726' }}>SIAMS RB</b>
            <div style={{ fontSize: 11, color: '#5a7490' }}>Engineering &amp; Refrigeration</div>
          </div>
        </div>
        <div className="staffNav" style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
          {nav.map(item => (
            <button key={item.name} onClick={() => setTab(item.name)} style={{
              width: '100%', display: 'flex', alignItems: 'center', gap: 10,
              padding: 10, borderRadius: 12, border: 'none',
              background: tab === item.name ? 'rgba(45, 109, 170, 0.15)' : 'transparent',
              color: tab === item.name ? '#2d6daa' : '#0b1726',
              font: '500 14px IBM Plex Sans, Arial, sans-serif',
              cursor: 'pointer', textAlign: 'left'
            }}>
              {item.icon} {item.name}
            </button>
          ))}
        </div>
        <div style={{ marginTop: 'auto', paddingTop: 20, borderTop: '1px solid rgba(255,255,255,0.50)' }}>
          <button onClick={handleLogout} className="glassBtn glassBtnDanger" style={{
            width: '100%', fontSize: '13px', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
          }}>
            <X size={16} /> Sign Out
          </button>
        </div>
      </aside>
      <main className="staffMain" style={{ padding: 32, overflowY: 'auto' }}>
        <header className="staffHeader" style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
          <div>
            <h1 style={{ margin: '0 0 4px', fontSize: 20, color: '#ffffff' }}>{tab}</h1>
            <p style={{ color: '#dbeafe', margin: 0, fontSize: 13 }}>SIAMS RB Staff Operations Dashboard</p>
          </div>
          <div className="staffActions" style={{ display: 'flex', gap: 10 }}>
            <button className="iconBtn" onClick={() => setModal(true)} style={{ borderRadius: 10, padding: 10, background: 'rgba(255,255,255,0.55)', color: '#0b1726', border: '1px solid rgba(255,255,255,0.75)', cursor: 'pointer' }}>
              <Bell size={18} />
            </button>
            <button className="primaryBtn" onClick={() => setModal(true)} style={{ background: 'linear-gradient(135deg, #2d6daa 0%, #1a4d7a 100%)', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', font: '600 13px IBM Plex Sans, Arial, sans-serif', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Plus size={18} /> New record
            </button>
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
              <p style={{ color: '#5a7490', margin: '0 0 20px' }}>Demo entry — production records will feed the automation workflows.</p>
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
                <textarea className="glassInput" placeholder="Briefly describe the job or equipment" style={{ minHeight: 80 }} />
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

// ============================================================
// ROUTE RESOLVER — three strictly isolated pages
// ============================================================
export default function App() {
  const [route, setRoute] = useState<string>('');

  useEffect(() => {
    const p = window.location.pathname;
    if (p === '/clients' || p === '/staff' || p === '/') setRoute(p);
    else window.history.replaceState({}, '', '/');
  }, []);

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

  // Strictly isolated — no cross-route links, no shared navigation
  if (route === '/clients') return <ClientsPage />;
  if (route === '/staff') return <StaffPage />;
  return <PublicPage />;
}
