import {useState, useEffect} from 'react';
import { Eye, EyeClosed } from 'lucide-react';
import {
  getContractCompanies, getContractBranches, getGuestEnquiries,
  createGuestEnquiry, resolveGuestEnquiry, checkDuplicateGuestEnquiry,
} from './api';
import { openBrandedPdf } from './brandedPdf';
import {
  Activity, Building2, ChevronRight, CheckCircle2, Clock3, Smartphone, X,
} from 'lucide-react';

export type ContractCompany = {
  id: string; name: string; site?: string; address?: string;
  logo?: string; active: boolean; createdAt?: string;
};
export type ContractBranch = {
  id: string; companyId: string; name: string; address?: string;
  contactPerson?: string; phone?: string; email?: string;
  active: boolean; createdAt?: string;
};
export type GuestEnquiry = {
  id: string; woNumber: string; customerName: string; contact: string;
  site: string; request: string; source: string;
  status: 'New' | 'Responded' | 'Assessment' | 'Quoted' | 'Resolved';
  guestType: 'guest' | 'contract'; companyId?: string; branchId?: string;
  receivedAt?: string; responseBy?: string; technician?: string;
  resolutionNotes?: string; resolvedAt?: string; createdAt?: string;
};

const SIAMS_LOGO = '/siams-logo.png';

function generateWONumber(): string {
  const now = new Date(); const yyyy = now.getFullYear();
  return 'WO-' + yyyy + '-' + String(Math.floor(Math.random() * 9000) + 1000);
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  try { return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return iso; }
}

function daysOpen(iso?: string): number {
  if (!iso) return 0;
  return Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24));
}

// =====================================================================
// FRONT DOOR PORTAL — public entry page shown when not logged in
// =====================================================================

export function FrontDoorPortal({
  onLogin,
}: {
  onLogin: (email: string, pass: string) => void;
}): any {
  const [guestForm, setGuestForm] = useState({ name: '', contact: '', site: '', request: '', password: '' });
  const [contractForm, setContractForm] = useState({ reporter: '', position: '', contact: '', equipment: '', fault: '' });
  const [wantAccount, setWantAccount] = useState(false);
  const [accountPassword, setAccountPassword] = useState('');
  const [submitMsg, setSubmitMsg] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showAccountPassword, setShowAccountPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [companySearch, setCompanySearch] = useState('');
  const [selectedCompany, setSelectedCompany] = useState<ContractCompany | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<ContractBranch | null>(null);
  const [frontDoorStep, setFrontDoorStep] = useState<'welcome' | 'guest' | 'contract' | 'company' | 'reporter' | 'success'>('welcome');
  const [pendingWO, setPendingWO] = useState<string | null>(null);
  const [showLogin, setShowLogin] = useState(false);

  const [contractCompanies, setContractCompanies] = useState<ContractCompany[]>([]);
  const [contractBranches, setContractBranches] = useState<ContractBranch[]>([]);
  const [guestEnquiries, setGuestEnquiries] = useState<GuestEnquiry[]>([]);

  useEffect(() => {
    // Restore device memory for company/branch selection
    try {
      const mem = localStorage.getItem('siams_branch_memory');
      if (mem) {
        const parsed = JSON.parse(mem);
        if (parsed.companyId && parsed.branchId) {
          const co = contractCompanies.find((c) => c.id === parsed.companyId);
          const br = contractBranches.find((b) => b.id === parsed.branchId);
          if (co && br) {
            setSelectedCompany(co);
            setSelectedBranch(br);
            setFrontDoorStep('reporter');
          }
        }
      }
    } catch {}

    Promise.allSettled([
      getContractCompanies(),
      getContractBranches(),
      getGuestEnquiries(),
    ]).then(([cc, cb, ge]) => {
      if (cc.status === 'fulfilled' && Array.isArray(cc.value.data)) setContractCompanies(cc.value.data);
      if (cb.status === 'fulfilled' && Array.isArray(cb.value.data)) setContractBranches(cb.value.data);
      if (ge.status === 'fulfilled' && Array.isArray(ge.value.data)) setGuestEnquiries(ge.value.data);
    });
  }, []);

  const filteredCompanies = contractCompanies.filter((c) =>
    c.name.toLowerCase().includes(companySearch.toLowerCase())
  );

  const [dupCheck, setDupCheck] = useState<{duplicate: boolean; existing?: GuestEnquiry} | null>(null);

  const handleGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      // Duplicate fault guard: check for open unresolved ticket with similar request
      const dup = await checkDuplicateGuestEnquiry('', guestForm.request);
      if (dup.duplicate && dup.existing) {
        setDupCheck(dup);
        setIsSubmitting(false);
        return;
      }
      const wo = generateWONumber();
      const receivedAt = new Date().toISOString();
      const responseBy = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
      const body = {
        woNumber: wo, customerName: guestForm.name, contact: guestForm.contact,
        site: guestForm.site, request: guestForm.request, source: 'Front Door',
        status: 'New', guestType: wantAccount ? 'registered' : 'guest', receivedAt, responseBy,
        wantAccount: wantAccount || false,
        accountPassword: wantAccount ? accountPassword : null,
      };
      if (wantAccount && !accountPassword) {
        setSubmitMsg('Please set a password to create an account.');
        setIsSubmitting(false);
        return;
      }
      const r = await createGuestEnquiry(body);
      if (r.ok) {
        const entry: GuestEnquiry = {
          ...(r.data as any), id: (r.data as any).id || wo, woNumber: wo,
          customerName: guestForm.name, contact: guestForm.contact,
          site: guestForm.site, request: guestForm.request,
          source: 'Front Door', status: 'New', guestType: 'guest',
          receivedAt, responseBy,
        };
        setGuestEnquiries((prev) => [entry, ...prev]);
        setPendingWO(wo);
        setFrontDoorStep('success');
        setSubmitMsg('');
      } else {
        setSubmitMsg('Failed to submit. Please try again.');
      }
    } catch {
      setSubmitMsg('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleContractSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranch) { setSubmitMsg('Please select a branch.'); return; }
    setIsSubmitting(true);
    try {
      const wo = generateWONumber();
      const receivedAt = new Date().toISOString();
      const responseBy = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
      const body = {
        woNumber: wo, customerName: contractForm.reporter,
        contact: contractForm.contact,
        site: selectedBranch.address || '',
        request: contractForm.equipment + ' — ' + contractForm.fault,
        source: 'Contract Portal', status: 'New', guestType: 'contract',
        companyId: selectedCompany?.id, branchId: selectedBranch.id,
        receivedAt, responseBy,
      };
      const r = await createGuestEnquiry(body);
      if (r.ok) {
        const entry: GuestEnquiry = {
          ...(r.data as any), id: (r.data as any).id || wo, woNumber: wo,
          customerName: contractForm.reporter, contact: contractForm.contact,
          site: selectedBranch.address || '',
          request: contractForm.equipment + ' — ' + contractForm.fault,
          source: 'Contract Portal', status: 'New', guestType: 'contract',
          companyId: selectedCompany?.id, branchId: selectedBranch.id,
          receivedAt, responseBy,
        };
        setGuestEnquiries((prev) => [entry, ...prev]);
        setPendingWO(wo);
        setFrontDoorStep('success');
        setSubmitMsg('');
      } else {
        setSubmitMsg('Failed to submit. Please try again.');
      }
    } catch {
      setSubmitMsg('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Simple inline login form (no dependency on App.tsx Login component)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onLogin(loginEmail, loginPass);
  };

  return (
    <section className="frontDoor siamsPageShell" style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', padding: '36px 20px 64px', boxSizing: 'border-box' }}>
      <div className="liquidWallpaper" aria-hidden="true" />
      {showLogin && (
        <div className="frontDoorLoginWrap">
          <button className="backToPortal" onClick={() => setShowLogin(false)}>
            <X size={16} /> Back to portal
          </button>
          <div className="loginCard">
            <span className="logoBadge frontDoorLogoBadge"><img className="frontDoorLogo" src={SIAMS_LOGO} alt="SIAMS RB Engineering & Refrigeration" /></span>
            <h2>Staff Login</h2>
            <p>Sign in to your operations workspace.</p>
            <form onSubmit={handleLoginSubmit}>
              <label>Email or username
                <input value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} placeholder="Enter your username" autoFocus />
              </label>
              <label>Password
                <div style={{ position: 'relative', width: '100%' }}>
                  <input type={showLoginPassword ? 'text' : 'password'} value={loginPass} onChange={(e) => setLoginPass(e.target.value)} placeholder="Enter your password" style={{ paddingRight: 34 }} />
                  <button type="button" onClick={() => setShowLoginPassword(!showLoginPassword)} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#ffffff', padding: 4, zIndex: 5 }}>
                    {showLoginPassword ? <EyeClosed size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>
              <button type="submit" className="submitBtn" disabled={isSubmitting}>
                {isSubmitting ? 'Signing in…' : 'Sign in to ServiceFlow'}
              </button>
              <small>Demo access: enter any username and password.</small>
            </form>
          </div>
        </div>
      )}
      {!showLogin && (
        <>
          <div className="frontDoorBackdrop">
            <div className="frontDoorGlass">
              <div className="frontDoorHeader liquidHeroCard" style={{ width: '100%', maxWidth: '720px', margin: '0 auto 22px', padding: '28px 32px', borderRadius: '28px' }}>
                <span className="logoBadge frontDoorLogoBadge"><img className="frontDoorLogo" src={SIAMS_LOGO} alt="SIAMS RB Engineering & Refrigeration" /></span>
                <div className="frontDoorTitle">
                  <span>SIAMS RB ENGINEERING & REFRIGERATION</span>
                  <h1>Service Flow</h1>
                  <p>Report a fault, request a quote, or log a service enquiry.</p>
                </div>
                <button className="frontDoorLogin" onClick={() => setShowLogin(true)}>
                  Staff Login <ChevronRight size={16} />
                </button>
              </div>

              {frontDoorStep === 'welcome' && (
                <div className="frontDoorCards">
                  <div className="frontDoorCard guestCard" onClick={() => setFrontDoorStep('guest')}>
                    <div className="cardIcon"><Smartphone /></div>
                    <h3>Quick Enquiry / Request a Quote</h3>
                    <p>No sign-up required. Enter your details and we'll respond within 5 minutes.</p>
                    <span className="cardArrow">Continue <ChevronRight size={14} /></span>
                  </div>
                  <div className="frontDoorCard contractCard" onClick={() => setFrontDoorStep('contract')}>
                    <div className="cardIcon"><Building2 /></div>
                    <h3>Contract Client Portal</h3>
                    <p>Report a fault for your contracted company &amp; branch. Select your location to begin.</p>
                    <span className="cardArrow">Continue <ChevronRight size={14} /></span>
                  </div>
                </div>
              )}

              {frontDoorStep === 'guest' && (
                <div className="frontDoorFlow">
                  <button className="backBtn" onClick={() => setFrontDoorStep('welcome')}>
                    <X size={16} /> Back
                  </button>
                  <form onSubmit={handleGuestSubmit}>
                    <span className="flowStep">STEP 1 OF 2</span>
                    <h2>Quick Enquiry</h2>
                    <p>Tell us about your HVAC or refrigeration issue.</p>
                    <label>Full Name
                      <input value={guestForm.name} onChange={(e) => setGuestForm({ ...guestForm, name: e.target.value })} placeholder="John Doe" />
                    </label>
                    <label>Contact (Phone or Email)
                      <input value={guestForm.contact} onChange={(e) => setGuestForm({ ...guestForm, contact: e.target.value })} placeholder="+260 97X XXX XXX or email" />
                    </label>
                    <label>Site / Location
                      <input value={guestForm.site} onChange={(e) => setGuestForm({ ...guestForm, site: e.target.value })} placeholder="Physical address or site name" />
                    </label>
                    <label>Problem Description
                      <textarea value={guestForm.request} onChange={(e) => setGuestForm({ ...guestForm, request: e.target.value })} placeholder="Describe the fault or service needed"></textarea>
                    </label>
                    <p className="submitNote">Submitting creates a Work Order and triggers a 5-minute staff response timer.</p>
                    {submitMsg && <p className="errorMsg">{submitMsg}</p>}
                    <label className="accountCheckbox" onClick={() => setWantAccount(v => !v)} style={{ cursor: 'pointer', position: 'relative', zIndex: 5, pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 10, margin: '16px 0', color: '#ffffff' }}>
                      <input type="checkbox" checked={wantAccount} onChange={(e) => setWantAccount(e.target.checked)} style={{ width: 18, height: 18, cursor: 'pointer', accentColor: '#2d6daa' }} />
                      Create an account with this email
                    </label>
                    {wantAccount && (
                      <div style={{ margin: '12px 0' }}>
                        <label style={{ display: 'block', marginBottom: 6, color: '#ffffff', fontWeight: 600, fontSize: 14 }}>Create Password</label>
                        <div style={{ position: 'relative', width: '100%' }}>
                          <input type={showAccountPassword ? 'text' : 'password'} value={accountPassword} onChange={(e) => setAccountPassword(e.target.value)} placeholder="Choose a password" className="glassInput" style={{ paddingRight: 34 }} />
                          <button type="button" onClick={() => setShowAccountPassword(!showAccountPassword)} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#ffffff', padding: 4, zIndex: 5 }}>
                            {showAccountPassword ? <EyeClosed size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </div>
                    )}
                    <button type="submit" className="submitBtn" disabled={isSubmitting}>
                      {isSubmitting ? 'Submitting…' : 'Create Work Order'}
                    </button>
                  </form>
                </div>
              )}

              {frontDoorStep === 'contract' && (
                <div className="frontDoorFlow">
                  <button className="backBtn" onClick={() => setFrontDoorStep('welcome')}>
                    <X size={16} /> Back
                  </button>
                  <h2>Contract Client Portal</h2>
                  <p>Select your company and branch to report a fault.</p>
                  <label>Search companies
                    <input value={companySearch} onChange={(e) => setCompanySearch(e.target.value)} placeholder="Search company name…" />
                  </label>
                  <div className="companyList">
                    {filteredCompanies.length === 0 && <p>No matching companies.</p>}
                    {filteredCompanies.map((c) => {
                      const branches = contractBranches.filter((b) => b.companyId === c.id);
                      return (
                        <div
                          key={c.id}
                          className="companyCard"
                          onClick={() => {
                            setSelectedCompany(c);
                            if (branches.length === 1) {
                              setSelectedBranch(branches[0]);
                              setFrontDoorStep('reporter');
                            } else {
                              setFrontDoorStep('company');
                            }
                          }}
                        >
                          <img className="companyLogo" src={c.logo || SIAMS_LOGO} alt={c.name + ' logo'} />
                          <div>
                            <b>{c.name}</b>
                            <small>{c.address || c.site || '—'}</small>
                          </div>
                          <ChevronRight size={14} />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {frontDoorStep === 'company' && selectedCompany && (
                <div className="frontDoorFlow">
                  <button className="backBtn" onClick={() => setFrontDoorStep('contract')}>
                    <X size={16} /> Back
                  </button>
                  <h2>Select Branch — {selectedCompany.name}</h2>
                  <p>Choose the branch where the fault occurred.</p>
                  <div className="companyList">
                    {contractBranches.filter((b) => b.companyId === selectedCompany!.id).map((b) => (
                      <div
                        key={b.id}
                        className="branchCard"
                        onClick={() => { setSelectedBranch(b); try { localStorage.setItem('siams_branch_memory', JSON.stringify({companyId: selectedCompany!.id, branchId: b.id})); } catch {}; setFrontDoorStep('reporter'); }}
                      >
                        <b>{b.name}</b>
                        <small>{b.address || '—'}</small>
                        <ChevronRight size={14} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {frontDoorStep === 'reporter' && selectedBranch && (
                <div className="frontDoorFlow">
                  <button className="backBtn" onClick={() => setFrontDoorStep(selectedCompany ? 'company' : 'contract')}>
                    <X size={16} /> Back
                  </button>
                  <h2>Report a Fault — {selectedBranch.name}</h2>
                  <p>{selectedCompany?.name || 'Contract Client'} · {selectedBranch.address || '—'}</p>
                  <form onSubmit={handleContractSubmit}>
                    <label>Reporter Name
                      <input value={contractForm.reporter} onChange={(e) => setContractForm({ ...contractForm, reporter: e.target.value })} placeholder="Your name" />
                    </label>
                    <label>Position
                      <input value={contractForm.position} onChange={(e) => setContractForm({ ...contractForm, position: e.target.value })} placeholder="Facilities Manager, etc." />
                    </label>
                    <label>Contact (Phone/Email)
                      <input value={contractForm.contact} onChange={(e) => setContractForm({ ...contractForm, contact: e.target.value })} placeholder="+260 97X XXX XXX or email" />
                    </label>
                    <label>Equipment / Compartment
                      <input value={contractForm.equipment} onChange={(e) => setContractForm({ ...contractForm, equipment: e.target.value })} placeholder="e.g. Cold room compressor, Split AC unit 3" />
                    </label>
                    <label>Fault Description
                      <textarea value={contractForm.fault} onChange={(e) => setContractForm({ ...contractForm, fault: e.target.value })} placeholder="Describe the fault or issue"></textarea>
                    </label>
                    {submitMsg && <p className="errorMsg">{submitMsg}</p>}
                    <button type="submit" className="submitBtn" disabled={isSubmitting}>
                      {isSubmitting ? 'Submitting…' : 'Log Fault & Generate Work Order'}
                    </button>
                  </form>
                </div>
              )}

              {frontDoorStep === 'success' && pendingWO && (
                <div className="frontDoorFlow successScreen">
                  <div className="successIcon"><CheckCircle2 size={48} /></div>
                  <h2>Work Order Created</h2>
                  <p>Your request has been logged. A SIAMS technician will respond within 5 minutes.</p>
                  <div className="woNumber">Work Order #: <b>{pendingWO}</b></div>
                  <p className="submitNote">Save this Work Order number for reference.</p>
                  <button className="submitBtn" onClick={() => {
                    setFrontDoorStep('welcome');
                    setPendingWO(null);
                    setSelectedCompany(null);
                    setSelectedBranch(null);
                    setContractForm({ reporter: '', position: '', contact: '', equipment: '', fault: '' });
                    setGuestForm({ name: '', contact: '', site: '', request: '', password: '' });
                  }}>Log Another Request</button>
                  <button className="outlineBtn" onClick={() => setShowLogin(true)}>Staff Login</button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

// =====================================================================
// STAFF ENQUIRY BOARD — dashboard tab for guest & contract enquiries
// =====================================================================

export function StaffEnquiryBoard({
  contractCompanies: ccProp,
  contractBranches: cbProp,
  guestEnquiries: geProp,
  setGuestEnquiries: setGEProp,
}: {
  contractCompanies: ContractCompany[];
  contractBranches: ContractBranch[];
  guestEnquiries: GuestEnquiry[];
  setGuestEnquiries: (v: GuestEnquiry[] | ((prev: GuestEnquiry[]) => GuestEnquiry[])) => void;
}): any {
  const [localCompanies, setLocalCompanies] = useState<ContractCompany[]>(ccProp);
  const [localBranches, setLocalBranches] = useState<ContractBranch[]>(cbProp);
  const [localEnquiries, setLocalEnquiries] = useState<GuestEnquiry[]>(geProp);
  const [tab, setTab] = useState<'all' | 'guest' | 'contract'>('all');
  const [resolveTab, setResolveTab] = useState<string | null>(null);
  const [resolveForm, setResolveForm] = useState({ technician: '', notes: '' });

  useEffect(() => {
    setLocalCompanies(ccProp);
    setLocalBranches(cbProp);
    setLocalEnquiries(geProp);
  }, [ccProp, cbProp, geProp]);

  const guest = localEnquiries.filter((g) => g.guestType === 'guest');
  const contract = localEnquiries.filter((g) => g.guestType === 'contract');
  const unresolved = [...guest, ...contract].filter((g) => g.status !== 'Resolved');
  const resolved = [...guest, ...contract].filter((g) => g.status === 'Resolved');

  const handleResolve = async (id: string) => {
    if (!resolveForm.technician) { window.alert('Please enter technician name.'); return; }
    const r = await resolveGuestEnquiry(id, resolveForm.technician, resolveForm.notes);
    if (r.ok) {
      setLocalEnquiries((prev) => prev.map((g) =>
        g.id === id ? { ...g, status: 'Resolved', technician: resolveForm.technician, resolutionNotes: resolveForm.notes, resolvedAt: new Date().toISOString() } : g
      ));
      setGEProp((prev: GuestEnquiry[]) => prev.map((g: GuestEnquiry) =>
        g.id === id ? { ...g, status: 'Resolved', technician: resolveForm.technician, resolutionNotes: resolveForm.notes, resolvedAt: new Date().toISOString() } as GuestEnquiry : g
      ));
      setResolveTab(null);
      setResolveForm({ technician: '', notes: '' });
    } else {
      window.alert('Failed to resolve.');
    }
  };

  return (
    <section className="staffBoard">
      <div className="boardHeader">
        <h2>Guest &amp; Contract Enquiries</h2>
        <div className="boardTabs">
          <button className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>
            All ({localEnquiries.length})
          </button>
          <button className={tab === 'guest' ? 'active' : ''} onClick={() => setTab('guest')}>
            Guest ({guest.length})
          </button>
          <button className={tab === 'contract' ? 'active' : ''} onClick={() => setTab('contract')}>
            Contract ({contract.length})
          </button>
        </div>
      </div>

      <div className="boardGrid">
        <div className="boardColumn unresolved">
          <div className="boardColHead">
            <span><Clock3 /></span>
            <h3>Unresolved Issues</h3>
            <span className="badge">{unresolved.length}</span>
          </div>
          <div className="boardColBody">
            {unresolved.length === 0 && (
              <div className="boardEmpty"><Activity /><p>No unresolved issues</p></div>
            )}
            {unresolved.map((g) => {
              const days = daysOpen(g.receivedAt);
              const overdue = days >= 5;
              const companyName = g.companyId
                ? localCompanies.find((c) => c.id === g.companyId)?.name || 'Contract'
                : 'Guest';
              const branchName = g.branchId
                ? localBranches.find((b) => b.id === g.branchId)?.name || '—'
                : g.request.slice(0, 40);
              return (
                <div key={g.id} className={`boardCard ${overdue ? 'overdue' : ''}`}>
                  <div className="boardCardTop">
                    <b>{g.woNumber}</b>
                    <span className={overdue ? 'badge overdueBadge' : 'badge'}>{days} days open</span>
                  </div>
                  <div className="boardCardBody">
                    <div><b>{g.customerName}</b> <small>{g.contact}</small></div>
                    <div><b>Site:</b> {g.site}</div>
                    <div><b>{companyName}:</b> {branchName}</div>
                    <div><b>Issue:</b> {g.request}</div>
                    <div><b>Received:</b> {formatDate(g.receivedAt)}</div>
                    {overdue && (
                      <div className="overdueNote"><Clock3 /><span>Open 5+ days — prioritise response</span></div>
                    )}
                  </div>
                  <div className="boardCardActions">
                    <button
                      className="resolveBtn"
                      onClick={() => { setResolveTab(g.id); setResolveForm({ technician: '', notes: '' }); }}
                    >
                      Resolve
                    </button>
                    <button className="outline" onClick={() => openBrandedPdf({ title: 'Work Order', docType: 'Individual Work Order PDF', refNo: g.woNumber, client: g.customerName, clientLabel: 'Client / Contract Client', site: g.site, contact: g.contact, status: g.status, created: formatDate(g.receivedAt), section: 'Work Orders', problem: g.request, extraRows: [['Company', companyName], ['Branch / Site', branchName], ['Days Open', String(days) + 'd']] })}>Export PDF</button>
                  </div>
                  {resolveTab === g.id && (
                    <div className="resolveForm">
                      <label>Technician
                        <input value={resolveForm.technician} onChange={(e) => setResolveForm({ ...resolveForm, technician: e.target.value })} placeholder="Technician name" />
                      </label>
                      <label>Resolution Notes
                        <textarea value={resolveForm.notes} onChange={(e) => setResolveForm({ ...resolveForm, notes: e.target.value })} placeholder="What was done?"></textarea>
                      </label>
                      <button className="primary" onClick={() => handleResolve(g.id)}>Mark Resolved</button>
                      <button className="outline" onClick={() => setResolveTab(null)}>Cancel</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="boardColumn resolved">
          <div className="boardColHead">
            <span><CheckCircle2 /></span>
            <h3>Resolved Issues</h3>
            <span className="badge">{resolved.length}</span>
          </div>
          <div className="boardColBody">
            {resolved.length === 0 && (
              <div className="boardEmpty"><CheckCircle2 /><p>No resolved issues yet</p></div>
            )}
            {resolved.map((g) => (
              <div key={g.id} className="boardCard resolvedCard">
                <div className="boardCardTop">
                  <b>{g.woNumber}</b>
                  <span className="badge resolvedBadge">Resolved</span>
                </div>
                <div className="boardCardBody">
                  <div><b>{g.customerName}</b> <small>{g.contact}</small></div>
                  <div><b>Site:</b> {g.site}</div>
                  <div><b>Issue:</b> {g.request}</div>
                  <div><b>Technician:</b> {g.technician || '—'}</div>
                  <div><b>Resolved:</b> {formatDate(g.resolvedAt)}</div>
                  {g.resolutionNotes && <div><b>Notes:</b> {g.resolutionNotes}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
// Phase 1 deploy trigger
