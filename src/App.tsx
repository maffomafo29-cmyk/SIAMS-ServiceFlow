import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { WhatsAppIcon } from './components/WhatsAppIcon';

import { LayoutDashboard, MessageSquareMore, ClipboardList, FileText, Activity, Users, AirVent, Wrench, Bell, Plus, Search, X, Menu, CheckCircle2, Smartphone, ChevronRight, Eye, EyeClosed, Receipt, BookOpen, Star, Settings as SettingsIcon, AlertTriangle, Snowflake, ThermometerSun, ShieldCheck } from 'lucide-react';
import { loginAuth, API, apiGet, apiPost, apiPut, apiDel } from './api';
import { openBrandedPdf, openDocumentPreview, downloadBrandedPdf } from './brandedPdf';

// ============================================================

// HVAC & Refrigeration subcategories for the Services & Products catalog
const CATALOG_SUBCATS = ['Air Conditioning', 'Commercial Refrigeration', 'Cold Rooms & Chillers', 'Electrical & Controls', 'Construction & Ducting', 'Spare Parts & Refrigerants'];
// TYPES
// ============================================================
type NavItem = { name: string; icon: React.ReactNode };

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

// Kinetic orbiting repair pods: fault on incoming/left, fixed on outgoing/right.
const ORBIT_PODS = [
  { key: 'ac', title: 'Air Conditioner', category: 'ac', icon: 'snow', fault: '\uD83D\uDD25 AC Warm', fixed: '\u2744\uFE0F AC 18\u00B0C Fixed \u2713' },
  { key: 'coldroom', title: 'Cold Room / Freezer', category: 'coldroom', icon: 'thermo', fault: '\u26A0\uFE0F Cold Room +8\u00B0C', fixed: '\uD83E\uDDCA Cold Room -18\u00B0C \u2713' },
  { key: 'fridge', title: 'Commercial Refrigerator', category: 'maintenance', icon: 'shield', fault: '\uD83D\uDCA7 Fridge Leak', fixed: '\u2705 Compressor Fixed' },
];
const ORBIT_HEADLINE_WORDS = ['cold rooms', 'air conditioning', 'refrigeration', 'maintenance'];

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

// Rule 12 — Mobile Long-Text Clamping: clamp long text to 2 lines on
// mobile/tablet (CSS .clamp2) with a crisp Show more / Show less toggle.
function ClampedText({ text, toggle = true }: { text: any; toggle?: boolean }) {
  const [open, setOpen] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const str = String(text ?? '—');
  // Show more ONLY when the 2-line clamp actually cuts lines off.
  // Measure scrollHeight vs clientHeight (never raw string length), so on
  // desktop — where the clamp CSS does not apply — no toggle ever renders
  // for text that is already fully visible.
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || open) { if (!open) setTruncated(false); return; }
    const measure = () => { setTruncated(el.scrollHeight > el.clientHeight + 2); };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, [str, open]);
  const needsToggle = toggle && (open || truncated);
  return (
    <span className="clampWrap">
      <span ref={textRef} className={'clamp2' + (open ? ' clampOpen' : '')}>{str}</span>
      {needsToggle && (
        <button
          type="button"
          className="clampToggle"
          aria-expanded={open}
          onClick={(e: any) => { e.stopPropagation(); setOpen(v => !v); }}
        >
          {open ? 'Show less' : 'Show more'}
        </button>
      )}
    </span>
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}


// ┌─────────────────────────────────────────────────────────┐
// │  ROUTE 1: /  — PUBLIC ENQUIRY PAGE                      │
// └─────────────────────────────────────────────────────────┘
function PublicPage() {
  const [category, setCategory] = useState<string>('');
  const [pubCatalog, setPubCatalog] = useState<any[]>([]);
  const [pubFilter, setPubFilter] = useState('');
  useEffect(() => {
    fetch('/api/catalog_items').then(r => r.json()).then((d: any) => {
      if (d && d.ok && Array.isArray(d.data)) setPubCatalog(d.data.filter((x: any) => x.active !== false));
    }).catch(() => {});
  }, []);
  const [formData, setFormData] = useState({
    name: '', contact: '', site: '', request: '', email: '', password: '', createAccount: false
  });
  const [createAccount, setCreateAccount] = useState(false);
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [submitMsg, setSubmitMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [headlineIdx, setHeadlineIdx] = useState(0);
  const [orbitPos, setOrbitPos] = useState<{ x: number; y: number; z: number; s: number; fixed: boolean }[]>(ORBIT_PODS.map(() => ({ x: 50, y: 50, z: 1, s: 1, fixed: false })));
  const orbitStageRef = useRef<HTMLDivElement | null>(null);
  const orbitSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  const orbitFormRef = useRef<HTMLDivElement | null>(null);
  const [prospectEmail, setProspectEmail] = useState('');
  const [prospectPassword, setProspectPassword] = useState('');
  const [prospectShowPw, setProspectShowPw] = useState(false);
  const [prospectBusy, setProspectBusy] = useState(false);
  const [prospectMsg, setProspectMsg] = useState('');
  const [prospectRows, setProspectRows] = useState<any[]>([]);
  const [prospectUser, setProspectUser] = useState<any>(null);
  const loadProspectEnquiries = async (token: string) => {
    const r = await fetch('/api/prospect/my-enquiries', { headers: { Authorization: 'Bearer ' + token } });
    const d = await r.json().catch(() => null);
    if (d && d.ok) { setProspectRows(Array.isArray(d.data) ? d.data : []); setProspectUser(d.user || null); return true; }
    setProspectMsg(d?.error || 'Could not load your enquiries — please sign in again.');
    return false;
  };
  const handleProspectLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prospectBusy) return;
    setProspectBusy(true); setProspectMsg('');
    try {
      const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: prospectEmail.trim(), password: prospectPassword }) });
      const d = await r.json().catch(() => null);
      const token = d?.token || d?.data?.token || '';
      if (!d?.ok || !token) { setProspectMsg(d?.error || 'Sign-in failed — check your email and password.'); return; }
      try { localStorage.setItem('sfProspectToken', token); } catch {}
      const ok = await loadProspectEnquiries(token);
      if (ok) setProspectMsg('');
    } catch { setProspectMsg('Network error — please try again.'); }
    finally { setProspectBusy(false); }
  };
  useEffect(() => {
    try {
      const t = localStorage.getItem('sfProspectToken');
      if (t) loadProspectEnquiries(t);
    } catch {}
  }, []);
  useEffect(() => {
    const t = setInterval(() => setHeadlineIdx(i => (i + 1) % ORBIT_HEADLINE_WORDS.length), 2800);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const stageEl = orbitStageRef.current;
    if (!stageEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const r = entry.contentRect;
        orbitSizeRef.current = { width: r.width, height: r.height };
      }
    });
    ro.observe(stageEl);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    let raf = 0;
    const reduced = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = (now: number) => {
      const el = orbitStageRef.current;
      if (el) {
        const measured = orbitSizeRef.current;
        const liveRect = el.getBoundingClientRect();
        const rect = measured.width > 0 && measured.height > 0
          ? { width: measured.width, height: measured.height, left: liveRect.left, top: liveRect.top }
          : liveRect;
        const compactOrbit = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 1024px)').matches;
        let rx = Math.max(rect.width * (compactOrbit ? 0.33 : 0.34), 60);
        if (compactOrbit) {
          let maxHalf = 0;
          el.querySelectorAll('.orbitPod').forEach((node) => { const w = (node as HTMLElement).offsetWidth || 0; if (w) maxHalf = Math.max(maxHalf, w / 2); });
          if (maxHalf > 0) rx = Math.max(40, Math.min(rx, rect.width / 2 - maxHalf * 1.14 - 8));
        }
        const ry = Math.max(rect.height * (compactOrbit ? 0.28 : 0.36), 40);
        const period = 14000;
        const base = (now % period) / period * Math.PI * 2;
        setOrbitPos(ORBIT_PODS.map((_, i) => {
          const a = base + i * (Math.PI * 2 / ORBIT_PODS.length);
          const cx = Math.cos(a); const cy = Math.sin(a);
          return { x: 50 + (cx * rx / Math.max(rect.width, 1)) * 100, y: 50 + (cy * ry / Math.max(rect.height, 1)) * 100, z: cy < 0 ? 1 : 4, s: 0.82 + ((cy + 1) / 2) * 0.32, fixed: cx >= 0 };
        }));
      }
      if (!reduced) raf = requestAnimationFrame(tick);
    };
    if (reduced) tick(0); else raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const selectOrbitPod = (cat: string) => {
    setCategory(prev => (prev === cat ? '' : cat));
    if (orbitFormRef.current) orbitFormRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const orbitTilt = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget; const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / Math.max(r.width, 1) - 0.5;
    const py = (e.clientY - r.top) / Math.max(r.height, 1) - 0.5;
    el.style.setProperty('--tiltY', `${(px * 10).toFixed(2)}deg`);
    el.style.setProperty('--tiltX', `${(-py * 8).toFixed(2)}deg`);
  };
  const orbitTiltReset = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty('--tiltX', '0deg');
    e.currentTarget.style.setProperty('--tiltY', '0deg');
  };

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
      if ((createAccount || formData.createAccount) && formData.email && formData.password) {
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

      const body = { ...formData, category, source: 'website', wantAccount: accountCreated || createAccount, accountPassword: formData.password, guestType: accountCreated ? 'registered' : 'guest', guest_type: accountCreated ? 'registered' : 'guest' };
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
        <div className="routeHeader siamsHero liquidHeroCard sfHomeHero" style={{ width: "100%", maxWidth: "720px", margin: "0 auto 22px", padding: "28px 32px", borderRadius: "28px" }}>
          <div className="sfHeroBackdrop" aria-hidden="true" />
          <div className="orbitStage" ref={orbitStageRef} onPointerMove={orbitTilt} onPointerLeave={orbitTiltReset} aria-label="SIAMS RB orbiting repair services">
            <div className="orbitCenter" aria-hidden="true">
              <div className="orbitHalo" />
              <img src={SIAMS_LOGO} alt="SIAMS RB logo" className="orbitLogo" />
              <div className="orbitWordmark">SIAMS RB</div>
              <div className="orbitWordmarkSub">ENGINEERING &amp; REFRIGERATION</div>
            </div>
            {ORBIT_PODS.map((pod, i) => {
              const pos = orbitPos[i] || { x: 50, y: 50, z: 1, s: 1, fixed: false };
              return (
                <button key={pod.key} type="button" className={`orbitPod ${pod.icon} ${pos.fixed ? 'isFixed' : 'isFault'} ${category === pod.category ? 'active' : ''}`} style={{ left: `${pos.x}%`, top: `${pos.y}%`, zIndex: pos.z as any, transform: `translate(-50%,-50%) scale(${pos.s})` }} onClick={() => selectOrbitPod(pod.category)} aria-pressed={category === pod.category} aria-label={`${pod.title} - tap to select in the enquiry form`}>
                  <span className="orbitPodIcon">{pod.icon === 'snow' ? <Snowflake size={20} /> : pod.icon === 'thermo' ? <ThermometerSun size={20} /> : <ShieldCheck size={20} />}</span>
                  <span className="orbitPodBody"><span className="orbitPodTitle">{pod.title}</span><span className="orbitPodBadge faultBadge">{pod.fault}</span><span className="orbitPodBadge fixedBadge">{pod.fixed}</span></span>
                </button>
              );
            })}
          </div>
          <div className="orbitWordmarkBelow" aria-hidden="true">
            <div className="orbitWordmarkB">SIAMS RB</div>
            <div className="orbitWordmarkSubB">ENGINEERING &amp; REFRIGERATION</div>
          </div>
          <div className="heroHeadlineTile"><h1 className="siamsHeroTitle textOnDark kineticHeadline">Your <span key={headlineIdx} className="kineticWord">{ORBIT_HEADLINE_WORDS[headlineIdx]}</span> restored fast</h1><h2 className="siamsHeroSub textOnDarkIce">Commercial Refrigeration, Cold Rooms &amp; HVAC Specialists — Zambia</h2></div>
          <div className="guaranteeBadge"><span>⚡</span> 5-Minute Response Guarantee</div>
        </div>

        <div className="glass glassLg glassCard" ref={orbitFormRef}>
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
        <section className="sfShowcase" aria-label="Engineering showcase">
          <div className="sfShowCard sfTintCold">
            <div className="sfShowBody"><h3>Walk-In Cold Rooms &amp; Freezers</h3><p>Design, supply &amp; installation for butcheries, supermarkets, farms and lodges.</p></div>
          </div>
          <div className="sfShowCard sfTintHvac">
            <div className="sfShowBody"><h3>Commercial &amp; Industrial HVAC</h3><p>Split, cassette &amp; VRF systems sized, installed and commissioned properly.</p></div>
          </div>
          <div className="sfShowCard sfTintRepair">
            <div className="sfShowBody"><h3>24/7 Emergency Repairs — Lusaka</h3><p>Preventative maintenance &amp; rapid breakdown response, day or night.</p></div>
          </div>
        </section>
        <div className="glass glassLg glassCard" style={{ marginTop: 18 }}>
          <h3 style={{ margin: '0 0 6px', color: '#ffffff', fontSize: 16 }}>Already have an account? View your enquiries</h3>
          <p style={{ color: '#dbeafe', fontSize: 13, margin: '0 0 12px' }}>Signed-up prospects: sign in with the email &amp; password you registered with to see your submitted enquiries and their status.</p>
          <form onSubmit={handleProspectLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }} className="prospectLoginGrid">
              <div>
                <label className="glassLabel textOnGlass">Email</label>
                <input className="glassInput" type="email" value={prospectEmail} onChange={e => setProspectEmail(e.target.value)} placeholder="you@company.zm" required autoComplete="email" />
              </div>
              <div>
                <label className="glassLabel textOnGlass">Password</label>
                <div style={{ position: 'relative', width: '100%' }}>
                  <input className="glassInput" type={prospectShowPw ? 'text' : 'password'} value={prospectPassword} onChange={e => setProspectPassword(e.target.value)} placeholder="Your password" required autoComplete="current-password" style={{ paddingRight: 34 }} />
                  <button type="button" onClick={() => setProspectShowPw(v => !v)} aria-label={prospectShowPw ? 'Hide password' : 'Show password'} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#ffffff', padding: 4, zIndex: 5 }}>{prospectShowPw ? <EyeClosed size={16} /> : <Eye size={16} />}</button>
                </div>
              </div>
            </div>
            <button type="submit" className="glassBtn glassBtnPrimary" disabled={prospectBusy} style={{ padding: '12px 24px', width: '100%' }}>{prospectBusy ? 'Signing in…' : 'Sign in & view my enquiries'}</button>
            {prospectMsg && <div role="alert" style={{ fontSize: 13, color: '#fecaca', fontWeight: 600 }}>{prospectMsg}</div>}
          </form>
          {prospectUser && (
            <div style={{ marginTop: 16 }}>
              <div style={{ color: '#ffffff', fontWeight: 700, fontSize: 14, marginBottom: 8 }}>Welcome{prospectUser.full_name ? ', ' + prospectUser.full_name : ''} — your enquiries ({prospectRows.length})</div>
              {prospectRows.length === 0 ? (
                <div style={{ color: '#dbeafe', fontSize: 13 }}>No enquiries found for this account yet. Submit one above and it will appear here with its status.</div>
              ) : prospectRows.map((r: any) => (
                <div key={r.id || r.wo_number} style={{ borderTop: '1px solid rgba(255,255,255,0.12)', padding: '10px 0' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    <span style={{ color: '#ffffff', fontWeight: 700, fontSize: 13 }}>{r.wo_number || 'Enquiry'}</span>
                    <span style={{ background: 'rgba(36,165,160,0.18)', color: '#7dd3fc', border: '1px solid rgba(36,165,160,0.45)', borderRadius: 999, padding: '2px 10px', fontSize: 11, fontWeight: 700 }}>{r.status || 'Submitted'}</span>
                    <span style={{ color: '#dbeafe', fontSize: 12 }}>{r.created_at ? new Date(r.created_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</span>
                  </div>
                  <div style={{ color: '#dbeafe', fontSize: 13, marginTop: 4 }}>{String(r.request || '').slice(0, 220)}</div>
                  <div style={{ color: '#93c5fd', fontSize: 12, marginTop: 2 }}>Status: {r.status || 'Submitted'}{r.technician ? ' · Technician: ' + r.technician : ''}{r.resolved_at ? ' · Resolved ' + new Date(r.resolved_at).toLocaleString('en-GB') : ''}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass glassLg glassCard" style={{ marginTop: 22 }}>
          <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#ffffff' }}>Products &amp; Services</h2>
          <p style={{ color: '#dbeafe', margin: '0 0 12px', fontSize: 13 }}>HVAC &amp; Refrigeration — browse our price catalog by category.</p>
          <div className="catFilterPills" style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '2px 0 12px', WebkitOverflowScrolling: 'touch' }}>
            {CATALOG_SUBCATS.map(sub => (
              <button key={sub} type="button" className="catPill" style={{ flexShrink: 0, padding: '7px 14px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer', border: '1px solid ' + (pubFilter === sub ? 'transparent' : 'rgba(255,255,255,0.25)'), background: pubFilter === sub ? 'linear-gradient(135deg,#2d6daa,#24a5a0)' : 'rgba(255,255,255,0.06)', color: pubFilter === sub ? '#fff' : '#dbeafe', whiteSpace: 'nowrap' }} onClick={() => setPubFilter(pubFilter === sub ? '' : sub)}>{sub}</button>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 10 }}>
            {pubCatalog.filter((r: any) => !pubFilter || r.subcategory === pubFilter).map((r: any) => (
              <div key={r.id} style={{ padding: '10px 12px', borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.14)' }}>
                <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#7dd3fc', marginBottom: 3 }}>{r.subcategory || r.category}</div>
                <div style={{ color: '#fff', fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>{r.name}</div>
                <div style={{ color: '#dbeafe', fontSize: 12, marginTop: 4 }}>K {Number(r.unit_price || 0).toLocaleString('en-GB')} <span style={{ opacity: 0.7 }}>/ {r.unit || 'each'}</span></div>
              </div>
            ))}
            {pubCatalog.filter((r: any) => !pubFilter || r.subcategory === pubFilter).length === 0 && (
              <div style={{ color: '#dbeafe', fontSize: 13 }}>No catalog items in this category yet.</div>
            )}
          </div>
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
  const [clientTab, setClientTab] = useState<'faults' | 'quotes' | 'invoices'>('faults');
  const [portalDocs, setPortalDocs] = useState<any>({ quotes: [], invoices: [], company: null, loading: false });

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

  const loadPortalDocs = (companyName: string) => {
    setPortalDocs((p: any) => ({ ...p, loading: true }));
    fetch('/api/client-portal-docs?company=' + encodeURIComponent(companyName))
      .then(r => r.json())
      .then((d: any) => {
        if (d && d.ok) setPortalDocs({ quotes: d.quotes || [], invoices: d.invoices || [], company: d.company || null, loading: false });
        else setPortalDocs((p: any) => ({ ...p, loading: false }));
      })
      .catch(() => setPortalDocs((p: any) => ({ ...p, loading: false })));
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
                  {(() => {
                    const anyC: any = c;
                    const logoUrl = anyC.logo || anyC.logo_url || '';
                    if (logoUrl) return <img src={logoUrl} alt={c.name} style={{ width: '100%', height: '100%', objectFit: 'contain', flexShrink: 0 }} />;
                    const initials = String(c.name || '?').split(/\s+/).slice(0, 2).map((w: string) => w[0] || '').join('').toUpperCase();
                    return <div aria-label={c.name} style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg,#1e56a0,#24a5a0)', color: '#fff', fontWeight: 800, fontSize: 20, borderRadius: '50%' }}>{initials || 'SB'}</div>;
                  })()}
                </div>
                <h3>{c.name}</h3>
                <p>{c.address}</p>
                <div className="companyBadge">Contract client</div>
              </div>
            ))}
          </div>

          {selectedCompany && (() => {
            const sel: any = companies.find((x: any) => x.name === selectedCompany.name) || {};
            const logoUrl = sel.logo || sel.logo_url || '';
            const initials = String(sel.name || '?').split(/\s+/).slice(0, 2).map((w: string) => w[0] || '').join('').toUpperCase();
            return (
          <div style={{ marginTop: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
              <div style={{ width: 48, height: 48, borderRadius: 12, background: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                {logoUrl
                  ? <img src={logoUrl} alt={sel.name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg,#1e56a0,#24a5a0)', color: '#fff', fontWeight: 800, fontSize: 16, borderRadius: 12 }}>{initials || 'SB'}</div>}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ color: '#fff', fontWeight: 800, fontSize: 15 }}>{sel.name}</div>
                <div style={{ color: '#93c5fd', fontSize: 12 }}>{sel.tpin ? 'TPIN: ' + sel.tpin : 'Contract client'}{sel.phone ? ' · ' + sel.phone : ''}{sel.email ? ' · ' + sel.email : ''}</div>
              </div>
            </div>
            <div className="clientTabs" role="tablist" aria-label="Client portal sections">
              <button type="button" role="tab" aria-selected={clientTab === 'faults'} className={'clientTab' + (clientTab === 'faults' ? ' active' : '')} onClick={() => { setClientTab('faults'); }}>Report / Track Faults</button>
              <button type="button" role="tab" aria-selected={clientTab === 'quotes'} className={'clientTab' + (clientTab === 'quotes' ? ' active' : '')} onClick={() => { setClientTab('quotes'); loadPortalDocs(selectedCompany.name); }}>My Quotations</button>
              <button type="button" role="tab" aria-selected={clientTab === 'invoices'} className={'clientTab' + (clientTab === 'invoices' ? ' active' : '')} onClick={() => { setClientTab('invoices'); loadPortalDocs(selectedCompany.name); }}>My Invoices</button>
            </div>

            {clientTab === 'faults' && (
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
            {clientTab === 'quotes' && (
              <div style={{ marginTop: 14 }}>
                {portalDocs.loading && <div style={{ color: '#93c5fd', fontSize: 13 }}>Loading your quotations…</div>}
                {!portalDocs.loading && (portalDocs.quotes || []).length === 0 && (
                  <div style={{ color: '#dbeafe', fontSize: 13 }}>No quotations yet for {selectedCompany.name}. Quotes created by SIAMS RB staff appear here automatically.</div>
                )}
                {(portalDocs.quotes || []).map((q: any) => {
                  let qItems: any[] = [];
                  try { qItems = typeof q.items === 'string' ? JSON.parse(q.items || '[]') : (q.items || []); } catch { qItems = []; }
                  const quoteData = {
                    title: 'Quotation', docType: 'Quotation PDF', refNo: q.quote_number || String(q.id || '').slice(0, 8),
                    client: q.customer, clientLabel: 'Client', site: q.site || '', contact: q.contact || '', phone: q.contact || sel.phone || '',
                    status: q.status || 'Awaiting response', created: q.created_at ? new Date(q.created_at).toLocaleString('en-GB') : '',
                    section: 'Quotations', problem: String(q.job || 'Quotation'), items: qItems,
                  };
                  return (
                    <div key={q.id} style={{ borderTop: '1px solid rgba(255,255,255,0.12)', padding: '12px 0' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        <span style={{ color: '#dc2626', fontWeight: 800, fontSize: 13 }}>{q.quote_number || 'Quotation'}</span>
                        <span style={{ background: 'rgba(36,165,160,0.18)', color: '#7dd3fc', border: '1px solid rgba(36,165,160,0.45)', borderRadius: 999, padding: '2px 10px', fontSize: 11, fontWeight: 700 }}>{q.status || 'Awaiting response'}</span>
                        <span style={{ color: '#dbeafe', fontSize: 12 }}>{q.created_at ? new Date(q.created_at).toLocaleDateString('en-GB') : ''}</span>
                        <span style={{ color: '#fff', fontWeight: 700, fontSize: 13, marginLeft: 'auto' }}>K {Number(q.total || 0).toLocaleString('en-GB', { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div style={{ color: '#dbeafe', fontSize: 12, marginTop: 4 }}>{qItems.length} line item{qItems.length === 1 ? '' : 's'} · {String(q.job || '').slice(0, 90)}</div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                        <button type="button" className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '8px 14px', cursor: 'pointer' }} onClick={() => openBrandedPdf(quoteData)}>Preview A4 PDF</button>
                        <button type="button" className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '8px 14px', cursor: 'pointer' }} onClick={() => { void downloadBrandedPdf(quoteData); }}>Download PDF</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {clientTab === 'invoices' && (
              <div style={{ marginTop: 14 }}>
                {portalDocs.loading && <div style={{ color: '#93c5fd', fontSize: 13 }}>Loading your invoices…</div>}
                {!portalDocs.loading && (portalDocs.invoices || []).length === 0 && (
                  <div style={{ color: '#dbeafe', fontSize: 13 }}>No invoices yet for {selectedCompany.name}. Invoices created by SIAMS RB staff appear here automatically.</div>
                )}
                {(portalDocs.invoices || []).map((inv: any) => {
                  const paid = String(inv.status || '').toLowerCase() === 'paid';
                  const invItems: any[] = Array.isArray(inv.items) ? inv.items : [];
                  const invoiceData = {
                    title: 'Tax Invoice', docType: 'Invoice PDF', refNo: inv.invoice_number || String(inv.id || '').slice(0, 8),
                    client: inv.customer_name, clientLabel: 'Client', site: inv.site || '', contact: inv.customer_contact || '', phone: inv.customer_contact || sel.phone || '',
                    status: inv.status || 'Draft', created: inv.created_at ? new Date(inv.created_at).toLocaleString('en-GB') : '',
                    section: 'Invoices', problem: String(inv.notes || 'Invoice'), items: invItems.map((it: any) => ({ description: it.description, quantity: it.quantity, unit: it.unit, unitPrice: it.unit_price, total: it.line_total })),
                  };
                  return (
                    <div key={inv.id} style={{ borderTop: '1px solid rgba(255,255,255,0.12)', padding: '12px 0' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        <span style={{ color: '#dc2626', fontWeight: 800, fontSize: 13 }}>{inv.invoice_number || 'Invoice'}</span>
                        <span style={{ background: paid ? 'rgba(30,161,85,0.2)' : 'rgba(250,204,21,0.15)', color: paid ? '#4ade80' : '#fde047', border: '1px solid ' + (paid ? 'rgba(30,161,85,0.5)' : 'rgba(250,204,21,0.45)'), borderRadius: 999, padding: '2px 10px', fontSize: 11, fontWeight: 700 }}>{paid ? 'Paid' : 'Unpaid'}</span>
                        <span style={{ color: '#dbeafe', fontSize: 12 }}>{inv.created_at ? new Date(inv.created_at).toLocaleDateString('en-GB') : ''}</span>
                        <span style={{ color: '#fff', fontWeight: 700, fontSize: 13, marginLeft: 'auto' }}>K {Number(inv.total || 0).toLocaleString('en-GB', { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div style={{ color: '#dbeafe', fontSize: 12, marginTop: 4 }}>{invItems.length} line item{invItems.length === 1 ? '' : 's'}{inv.wo_number ? ' · ' + inv.wo_number : ''}</div>
                      {!paid && (
                        <div style={{ marginTop: 8, padding: '8px 12px', background: 'rgba(45,109,170,0.1)', border: '1px solid rgba(45,109,170,0.35)', borderRadius: 10, fontSize: 12, color: '#e2e8f0' }}>
                          <b style={{ color: '#fff' }}>Pay to:</b> ZANACO Bank — SIAMS RB Engineering &amp; Refrigeration Ltd · <b style={{ color: '#fff' }}>A/C:</b> 0112345678901 · Branch: Cairo Road · <b style={{ color: '#fff' }}>TPIN:</b> 2773992372
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                        <button type="button" className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '8px 14px', cursor: 'pointer' }} onClick={() => openBrandedPdf(invoiceData)}>Preview A4 PDF</button>
                        <button type="button" className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '8px 14px', cursor: 'pointer' }} onClick={() => { void downloadBrandedPdf(invoiceData); }}>Download PDF</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          );
        })()}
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
  const [navOpen, setNavOpen] = useState(false);
  const [user, setUser] = useState<{ email: string; role: string } | null>(null);
  const [modal, setModal] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifRead, setNotifRead] = useState<string[]>(() => {
    try { const raw = localStorage.getItem('sfNotifRead'); const parsed = raw ? JSON.parse(raw) : []; return Array.isArray(parsed) ? parsed : []; } catch { return []; }
  });
  const [notifCenterOpen, setNotifCenterOpen] = useState(false);
  const [selectedNotifId, setSelectedNotifId] = useState<string | null>(null);
  useEffect(() => { try { localStorage.setItem('sfNotifRead', JSON.stringify(notifRead)); } catch {} }, [notifRead]);
  const [live, setLive] = useState<any>({ guest: [], enquiries: [], quotes: [], invoices: [], catalog: [], companies: [], customers: [], equipment: [] });
  const [liveLoading, setLiveLoading] = useState(false);
  const [invoiceEditor, setInvoiceEditor] = useState<any>(null);
  const [invItems, setInvItems] = useState<any[]>([]);
  const [invMsg, setInvMsg] = useState('');
  const [invBusy, setInvBusy] = useState(false);
  const [genBusyId, setGenBusyId] = useState('');
  const [quoteDraft, setQuoteDraft] = useState<any>(null);
  const [quoteItems, setQuoteItems] = useState<any[]>([]);
  const [quoteMsg, setQuoteMsg] = useState('');
  const [savedQuote, setSavedQuote] = useState<any>(null);
  const [catalogDraft, setCatalogDraft] = useState<any>({ category: 'Service', subcategory: '', name: '', code: '', unit: 'each', unit_price: '' });
  const [catalogFilter, setCatalogFilter] = useState('');
  const [companyEditor, setCompanyEditor] = useState<any>(null);
  const [companyBusy, setCompanyBusy] = useState(false);
  const [companyMsg, setCompanyMsg] = useState('');
  const compressLogo = (file: File, cb: (dataUrl: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 256;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
        const ctx = cv.getContext('2d');
        if (!ctx) { cb(String(reader.result)); return; }
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        cb(cv.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };
  const saveCompany = async () => {
    if (!companyEditor) return;
    const e0 = companyEditor;
    const miss: Record<string, boolean> = {};
    if (!String(e0.name || '').trim()) miss.name = true;
    if (Object.keys(miss).length) { setCompanyMsg('Please fill in Company Name before saving.'); return; }
    setCompanyBusy(true); setCompanyMsg('');
    try {
      const body: any = { name: String(e0.name).trim(), site: e0.site || '', address: e0.address || '', logo: e0.logo || '', contact_person: e0.contact_person || '', phone: e0.phone || '', email: e0.email || '', tpin: e0.tpin || '', sla_details: e0.sla_details || '', client_code: e0.client_code || '', active: e0.active !== false };
      const resp: any = e0.id ? await apiPut('/api/contract_companies/' + e0.id, body) : await apiPost('/api/contract_companies', body);
      if (resp && resp.ok) {
        setCompanyMsg(e0.id ? 'Contract client updated.' : 'Contract client added — it now appears in the /clients portal.');
        setCompanyEditor(null);
        const r: any = await apiGet('/api/contract_companies');
        setLive((p: any) => ({ ...p, companies: (r && r.data) || [] }));
      } else setCompanyMsg((resp && resp.error) || 'Save failed — please try again.');
    } catch { setCompanyMsg('Network error — please try again.'); }
    finally { setCompanyBusy(false); }
  };
  const [editingCatalogId, setEditingCatalogId] = useState<string | null>(null);
  const [invPick, setInvPick] = useState('');
  const [quotePick, setQuotePick] = useState('');
  const [toast, setToast] = useState<any>(null);
  const toastTimer = useRef<any>(null);
  const showToast = (kind: string, msg: string, pdfFn?: () => void) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ kind, msg, pdfFn });
    toastTimer.current = setTimeout(() => setToast(null), 9000);
  };
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteMissing, setQuoteMissing] = useState<Record<string, boolean>>({});
  const [catBusy, setCatBusy] = useState(false);
  const [catMsg, setCatMsg] = useState('');
  const [catMissing, setCatMissing] = useState<Record<string, boolean>>({});
  const [invMissing, setInvMissing] = useState<Record<string, boolean>>({});
  const [convertBusyId, setConvertBusyId] = useState('');
  const [newRec, setNewRec] = useState<any>({ customer: '', type: 'Quotation', job: '' });
  const [newRecBusy, setNewRecBusy] = useState(false);
  const [newRecMsg, setNewRecMsg] = useState('');
  const [newRecMissing, setNewRecMissing] = useState<Record<string, boolean>>({});
  const [pushStatus, setPushStatus] = useState<string>('idle');
  const [pushMsg, setPushMsg] = useState('');
  const [pushBusy, setPushBusy] = useState(false);
  const STAFF_ROLES = [
    { value: 'admin', label: 'Admin' },
    { value: 'engineer', label: 'Engineer / Technician' },
    { value: 'sales', label: 'Sales & Marketing' },
    { value: 'accounts', label: 'Accounts' },
    { value: 'operations', label: 'Operations' },
    { value: 'marketing', label: 'Marketing' },
  ];
  const PERM_DEFS = [
    { key: 'manage_quotes_invoices', label: 'Manage Quotations & Invoices' },
    { key: 'resolve_work_orders', label: 'Resolve Work Orders' },
    { key: 'edit_catalog', label: 'Edit Catalog' },
    { key: 'delete_records', label: 'Delete Records' },
  ];
  const roleLabel = (v: string) => STAFF_ROLES.find(r => r.value === v)?.label || v || '—';
  const defaultPermsFor = (role: string) => ({
    manage_quotes_invoices: role === 'admin' || role === 'sales' || role === 'accounts',
    resolve_work_orders: role === 'admin' || role === 'engineer',
    edit_catalog: role === 'admin',
    delete_records: role === 'admin',
  });
  const [staffUsers, setStaffUsers] = useState<any[]>([]);
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffMsg, setStaffMsg] = useState('');
  const [staffShowPw, setStaffShowPw] = useState(false);
  const [staffForm, setStaffForm] = useState<any>({ id: '', full_name: '', email: '', password: '', role: 'engineer', active: true, permissions: defaultPermsFor('engineer') });
  const loadStaffUsers = async () => {
    const resp: any = await apiGet('/api/staff-users');
    const data = (resp?.data && !Array.isArray(resp.data) && Array.isArray(resp.data.data)) ? resp.data.data : resp?.data;
    if (resp?.ok && Array.isArray(data)) { setStaffUsers(data); return true; }
    setStaffMsg('Could not load staff accounts' + (resp?.status ? ' (HTTP ' + resp.status + ')' : '') + ': ' + (resp?.data?.error || resp?.error || 'staff load failed — please retry.'));
    return false;
  };
  useEffect(() => { if (tab === 'Settings' && loggedIn && (user as any)?.role === 'admin') loadStaffUsers(); }, [tab, loggedIn]);
  const saveStaffUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (staffBusy) return;
    setStaffBusy(true); setStaffMsg('');
    try {
      const payload: any = { full_name: staffForm.full_name, email: staffForm.email, role: staffForm.role, active: staffForm.active !== false, permissions: staffForm.permissions };
      let resp: any;
      if (staffForm.id) {
        if (staffForm.password) payload.password = staffForm.password;
        resp = await apiPut('/api/staff-users/' + staffForm.id, payload);
      } else {
        payload.password = staffForm.password;
        resp = await apiPost('/api/staff-users', payload);
      }
      if (resp?.ok) {
        showToast('success', '✓ Staff account saved');
        setStaffForm({ id: '', full_name: '', email: '', password: '', role: 'engineer', active: true, permissions: defaultPermsFor('engineer') });
        await loadStaffUsers();
      } else {
        setStaffMsg(resp?.error || resp?.data?.error || 'Save failed — check the details and try again.');
      }
    } catch { setStaffMsg('Network error — please try again.'); }
    finally { setStaffBusy(false); }
  };
  const editStaffUser = (u: any) => {
    setStaffForm({ id: u.id, full_name: u.full_name || '', email: u.email || '', password: '', role: u.role || 'operations', active: u.active !== false, permissions: { ...defaultPermsFor(u.role || ''), ...(u.permissions || {}) } });
    setStaffMsg('');
  };
  const toggleStaffActive = async (u: any) => {
    const resp: any = await apiPut('/api/staff-users/' + u.id, { active: u.active === false ? true : false });
    if (resp?.ok) { showToast('success', u.active === false ? '✓ Staff login reactivated' : 'Staff login deactivated'); await loadStaffUsers(); }
    else setStaffMsg(resp?.error || resp?.data?.error || 'Update failed.');
  };
  const deleteStaffUser = async (u: any) => {
    if (!window.confirm('Delete staff account ' + (u.full_name || u.email) + '? This cannot be undone.')) return;
    const resp: any = await apiDel('/api/staff-users/' + u.id);
    if (resp?.ok) { showToast('success', '✓ Staff account deleted'); await loadStaffUsers(); }
    else setStaffMsg(resp?.error || resp?.data?.error || 'Delete failed.');
  };

  useEffect(() => {
    if (!loggedIn) return;
    let cancelled = false;
    (async () => {
      setLiveLoading(true);
      const paths: Array<[string, string]> = [
        ['guest', '/api/guest_enquiries'], ['enquiries', '/api/enquiries'],
        ['quotes', '/api/quotes'], ['invoices', '/api/invoices'],
        ['catalog', '/api/catalog_items'], ['companies', '/api/contract_companies'],
        ['customers', '/api/customers'], ['equipment', '/api/equipment'],
      ];
      const results = await Promise.allSettled(paths.map(([, path]) => apiGet(path)));
      if (cancelled) return;
      const out: any = {};
      results.forEach((r, i) => {
        const key = paths[i][0];
        const d: any = r.status === 'fulfilled' ? r.value.data : null;
        out[key] = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
      });
      setLive(out); setLiveLoading(false);
    })();
    return () => { cancelled = true; };
  }, [loggedIn]);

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

  const pushSupported = () =>
    typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  const subscribePush = async (quiet: boolean) => {
    if (!pushSupported()) {
      if (!quiet) { setPushStatus('unsupported'); setPushMsg('Device alerts need the installed SIAMS Staff app (or Chrome) — install the /staff PWA first, then enable Device Alerts.'); }
      return false;
    }
    try {
      const keyResp: any = await apiGet('/api/push/vapid-public-key');
      const publicKey: string = keyResp?.data?.publicKey || keyResp?.data?.data?.publicKey || '';
      if (!keyResp?.ok || !publicKey) {
        if (!quiet) { setPushStatus('unconfigured'); setPushMsg('Device alerts are not configured on the server yet.'); }
        return false;
      }
      const permission = Notification.permission;
      if (permission === 'denied') {
        if (!quiet) { setPushStatus('denied'); setPushMsg('Notifications are blocked for this site — allow them in browser settings, then enable alerts again.'); }
        return false;
      }
      if (permission !== 'granted') {
        if (quiet) return false;
        const ask = await Notification.requestPermission();
        if (ask !== 'granted') { setPushStatus('denied'); setPushMsg('Notification permission was not granted.'); return false; }
      }
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      let sub = await registration.pushManager.getSubscription();
      if (sub) {
        // Stale-key guard: if this browser subscription was created under an old
        // VAPID key, server sends signed with the current key will never decrypt
        // on-device. Drop it so a fresh subscription is created below.
        try {
          const curKey: any = (sub.options && (sub.options as any).applicationServerKey) || null;
          if (curKey) {
            const want = urlBase64ToUint8Array(publicKey);
            const have = new Uint8Array(curKey);
            const mismatch = have.length !== want.length || have.some((v: number, i: number) => v !== want[i]);
            if (mismatch) { try { await sub.unsubscribe(); } catch { /* ignore */ } sub = null; }
          }
        } catch { /* ignore */ }
      }
      if (!sub) {
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as any,
        });
      }
      const resp: any = await apiPost('/api/push/subscribe', { subscription: sub.toJSON(), userAgent: navigator.userAgent });
      if (!resp?.ok) {
        if (!quiet) { setPushStatus('error'); setPushMsg('Could not register this device for alerts: ' + (resp?.error || 'server error')); }
        return false;
      }
      // Renewal: service workers cannot read localStorage, so their automatic
      // re-subscribe POST would arrive unauthenticated (401). Re-post from the
      // page instead, where the bearer token is available.
      try {
        const w: any = window as any;
        if (!w.__sfPushRenewalBound) {
          w.__sfPushRenewalBound = true;
          registration.addEventListener('pushsubscriptionchange', async (ev: any) => {
            try {
              const ns = (ev && ev.newSubscription) || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) as any });
              if (ns) await apiPost('/api/push/subscribe', { subscription: ns.toJSON(), userAgent: navigator.userAgent });
            } catch { /* ignore */ }
          });
        }
      } catch { /* ignore */ }
      setPushStatus('subscribed');
      if (!quiet) setPushMsg('Device Alerts Active ✓ — new enquiries, SLA warnings and contract faults will pop up on this device.');
      return true;
    } catch (err: any) {
      if (!quiet) { setPushStatus('error'); setPushMsg('Device alerts failed: ' + String(err?.message || err).slice(0, 140)); }
      return false;
    }
  };

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isStandalone = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;

  const enablePushAlerts = async () => {
    if (pushBusy) return;
    setPushBusy(true); setPushMsg('');
    try {
      // iOS outside standalone - show clear message
      if (isIOS && !isStandalone) {
        setPushStatus('unsupported');
        setPushMsg('On iPhone, tap Share → Add to Home Screen first, then tap Enable Device Alerts.');
        return;
      }
      // Step 1: register SW, await ready, request permission
      const keyResp: any = await apiGet('/api/push/vapid-public-key');
      const publicKey: string = keyResp?.data?.publicKey || keyResp?.data?.data?.publicKey || '';
      if (!publicKey) {
        setPushStatus('unconfigured');
        setPushMsg('Device alerts are not configured on the server yet.');
        return;
      }
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushStatus('denied');
        setPushMsg('Notification permission was not granted. Please allow notifications in browser settings and try again.');
        return;
      }
      // Step 2: Force clean unsubscribe -> fresh subscribe
      const oldSub = await registration.pushManager.getSubscription();
      if (oldSub) {
        try { await oldSub.unsubscribe(); } catch { /* ignore */ }
      }
      const sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as any,
      });
      const resp: any = await apiPost('/api/push/subscribe', { subscription: sub.toJSON(), userAgent: navigator.userAgent });
      if (!resp?.ok) {
        setPushStatus('error');
        setPushMsg('Could not register this device for alerts: ' + (resp?.error || 'server error'));
        return;
      }
      setPushStatus('subscribed');
      setPushMsg('Device Alerts Active ✓ — test push sending…');
      localStorage.setItem('sf_push_active', 'true');
      // Step 3: Immediately fire test push, show exact result
      try {
        const testResp: any = await apiPost('/api/push/test', {});
        const tp: any = (testResp?.data && typeof testResp.data === 'object') ? testResp.data : testResp;
        if (testResp?.ok && tp.sent > 0) {
          showToast('success', '✓ Test notification delivered to your device (' + tp.sent + '). Check your phone/PC.');
          setPushMsg('Device Alerts Active ✓ — test alert delivered to ' + tp.sent + ' device(s).');
        } else if (testResp?.ok && tp.sent === 0) {
          const errMsg = (tp.errors && tp.errors.length ? tp.errors.join('; ') : 'no valid subscription on server (sent 0 of ' + (tp.total ?? 0) + ')');
          showToast('error', '✗ Test push failed: ' + errMsg.slice(0, 300));
          setPushMsg('Device Alerts Active ✓ — subscribed, but test push failed: ' + errMsg.slice(0, 300));
        } else {
          const errMsg = testResp?.error || tp?.error || ('HTTP ' + (testResp?.status || 'unknown'));
          showToast('error', '✗ Test push failed: ' + String(errMsg).slice(0, 300));
          setPushMsg('Device Alerts Active ✓ — subscribed, but test push could not be sent: ' + String(errMsg).slice(0, 300));
        }
      } catch (e: any) {
        showToast('error', '✗ Test push error: ' + String(e?.message || e).slice(0, 120));
        setPushMsg('Device Alerts Active ✓ — subscribed. Test push could not be sent.');
      }
    } catch (err: any) {
      if (isIOS && !isStandalone) {
        setPushStatus('unsupported');
        setPushMsg('On iPhone, tap Share → Add to Home Screen first, then tap Enable Device Alerts.');
      } else {
        setPushStatus('error');
        setPushMsg('Device alerts failed: ' + String(err?.message || err).slice(0, 140));
      }
    } finally { setPushBusy(false); }
  };

  const sendTestPush = async () => {
    if (pushBusy) return;
    setPushBusy(true); setPushMsg('');
    try {
      const resp: any = await apiPost('/api/push/test', {});
      const rp: any = (resp?.data && typeof resp.data === 'object') ? resp.data : resp;
      if (resp?.ok && rp.sent > 0) {
        showToast('success', '✓ Test notification delivered to your device (' + rp.sent + ').');
        setPushMsg('Test alert delivered — check your phone/PC now.');
      } else if (resp?.ok && rp.sent === 0) {
        const errMsg = (rp.errors && rp.errors.length ? rp.errors.join('; ') : 'no valid subscription on server (sent 0 of ' + (rp.total ?? 0) + ')');
        showToast('error', '✗ Test push failed: ' + errMsg.slice(0, 300));
        setPushMsg('Test push failed: ' + errMsg.slice(0, 300));
      } else {
        const errMsg = resp?.error || rp?.error || ('HTTP ' + (resp?.status || 'unknown'));
        showToast('error', '✗ Test push failed: ' + String(errMsg).slice(0, 300));
        setPushMsg('Test alert failed: ' + String(errMsg).slice(0, 300));
      }
    } finally { setPushBusy(false); }
  };

  // Auto re-register an already-granted phone subscription on sign-in.
  useEffect(() => {
    if (!loggedIn) return;
    if (pushSupported() && Notification.permission === 'granted') {
      if (typeof localStorage !== 'undefined' && localStorage.getItem('sf_push_active') === 'true') setPushStatus('subscribed');
      subscribePush(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loggedIn]);

  // ---- 15-second live polling chime + native notification fallback ----
  const lastSeenPollRef = useRef<number>(0);
  const pollAudioRef = useRef<any>(null);
  const playChime = useCallback(() => {
    try {
      if (!pollAudioRef.current) pollAudioRef.current = new ((window as any).AudioContext || (window as any).webkitAudioContext)();
      const ctx = pollAudioRef.current;
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;
      [880, 1320].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq;
        osc.type = 'sine';
        gain.gain.setValueAtTime(0.12, now + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.12 + 0.4);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(now + i * 0.12); osc.stop(now + i * 0.12 + 0.45);
      });
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    if (!loggedIn) return;
    // Seed lastSeenPollRef from localStorage (so first poll doesn't alert existing items)
    try { lastSeenPollRef.current = Number(localStorage.getItem('sf_last_enquiry_ts') || '0') || 0; } catch { lastSeenPollRef.current = 0; }
    const poll = async () => {
      try {
        const [guestResp, enqResp]: any[] = await Promise.all([apiGet('/api/guest_enquiries'), apiGet('/api/enquiries')]);
        const guestRows: any[] = Array.isArray(guestResp?.data) ? guestResp.data : Array.isArray(guestResp?.data?.data) ? guestResp.data.data : [];
        const enqRows: any[] = Array.isArray(enqResp?.data) ? enqResp.data : Array.isArray(enqResp?.data?.data) ? enqResp.data.data : [];
        // Also include contract faults (guest rows with guest_type=contract are in guestRows already)
        const newest = Math.max(0, ...guestRows.map((r: any) => r?.created_at ? new Date(r.created_at).getTime() : 0), ...enqRows.map((r: any) => r?.created_at ? new Date(r.created_at).getTime() : 0));
        if (newest > lastSeenPollRef.current && lastSeenPollRef.current > 0) {
          // New items arrived since last poll
          playChime();
          // Update live state (badge will increment via notifications recompute)
          setLive((prev: any) => ({ ...prev, guest: guestRows.length ? guestRows : prev.guest, enquiries: enqRows.length ? enqRows : prev.enquiries }));
          // Native Notification fallback when granted
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
              const n = new Notification('SIAMS RB — New enquiry', { body: 'A new prospect enquiry or contract fault just arrived. Open /staff to review.', icon: '/notification-icon-192.png', badge: '/badge-96.png', tag: 'siams-poll-' + newest });
              n.onclick = () => { window.focus(); window.location.href = '/staff'; };
            } catch { /* ignore */ }
          }
        } else if (newest > lastSeenPollRef.current) {
          // First seed — just update state silently
          setLive((prev: any) => ({ ...prev, guest: guestRows.length ? guestRows : prev.guest, enquiries: enqRows.length ? enqRows : prev.enquiries }));
        }
        if (newest > 0) {
          lastSeenPollRef.current = newest;
          try { localStorage.setItem('sf_last_enquiry_ts', String(newest)); } catch { /* ignore */ }
        }
      } catch { /* silent poll errors */ }
    };
    poll();
    const id = setInterval(poll, 15000);
    return () => clearInterval(id);
  }, [loggedIn, playChime]);

  const nav: NavItem[] = [
    { name: 'Dashboard', icon: <LayoutDashboard size={17} /> },
    { name: 'Enquiries', icon: <MessageSquareMore size={17} /> },
    { name: 'Unresolved Issues', icon: <AlertTriangle size={17} /> },
    { name: 'Resolved Issues', icon: <CheckCircle2 size={17} /> },
    { name: 'Quotations', icon: <ClipboardList size={17} /> },
    { name: 'Invoices', icon: <Receipt size={17} /> },
    { name: 'Services & Products', icon: <BookOpen size={17} /> },
    { name: 'Contract Clients', icon: <Users size={17} /> },
    { name: 'Maintenance & Assets', icon: <Wrench size={17} /> },
    { name: 'Google Reviews', icon: <Star size={17} /> },
    { name: 'Settings', icon: <SettingsIcon size={17} /> }
  ];

  const UNRESOLVED = ['New', 'Assigned', 'In Progress', 'Responded', 'Assessment', 'Quoted', 'Open', 'Pending'];
  const rowName = (r: any) => r?.customer_name || r?.customer || r?.name || r?.company_name || '—';
  const rowStatus = (r: any) => r?.status || '—';
  const daysOpen = (r: any) => {
    const t = r?.created_at ? new Date(r.created_at).getTime() : NaN;
    return isNaN(t) ? null : Math.max(0, Math.floor((Date.now() - t) / 86400000));
  };
  const fmtTime = (r: any) => {
    const t = r?.created_at ? new Date(r.created_at) : null;
    return t && !isNaN(t.getTime()) ? t.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  };
  // Newest-first everywhere (created_at DESC): most recent item is always #1.
  const byNewest = (arr: any[]) => [...(arr || [])].sort((a: any, b: any) => {
    const ta = a?.created_at ? new Date(a.created_at).getTime() : 0;
    const tb = b?.created_at ? new Date(b.created_at).getTime() : 0;
    return (isNaN(tb) ? 0 : tb) - (isNaN(ta) ? 0 : ta);
  });
  // STRICT SEPARATION: prospect enquiries (/, external channels) vs contract-client fault tickets (/clients portal)
  const isContractFault = (r: any) => r?.guest_type === 'contract' || r?.source === 'Contract Portal';
  const isClosedRow = (r: any) => r?.status === 'Resolved' || r?.status === 'Closed';
  const contractRows = byNewest((live.guest || []).filter(isContractFault));
  const prospectEnquiries = byNewest([
    ...(live.guest || []).filter((r: any) => !isContractFault(r)).map((r: any) => ({ ...r, __src: 'guest' })),
    ...(live.enquiries || []).map((r: any) => ({ ...r, __src: 'enquiries' })),
  ]);
  const openProspects = prospectEnquiries.filter((r: any) => !isClosedRow(r));
  const allEnquiries = [...prospectEnquiries, ...contractRows];
  const unresolvedList = contractRows.filter((r: any) => !isClosedRow(r));
  const resolvedList = contractRows.filter(isClosedRow);
  const contractClientLabel = (r: any) => [r?.company_id, r?.site, r?.customer_name].filter(Boolean).join(' · ') || rowName(r);
  const pendingQuotes = byNewest((live.quotes || []).filter((r: any) => !['Accepted', 'Converted', 'Declined', 'Expired'].includes(r.status)));
  const invoicesAwaiting = byNewest((live.invoices || []).filter((r: any) => ['Pending Payment', 'Sent', 'Awaiting Payment', 'Overdue', 'Unpaid'].includes(r.status)));
  const unresolvedContract = unresolvedList;
  const notifications: Array<{ id: string; title: string; detail: string; kind: string; tab: string; refNo: string; client: string; problem: string; created: string; status: string; _ts?: number }> = [];
  prospectEnquiries.slice(0, 5).forEach((r: any) => {
    if (r.status === 'Resolved' || r.status === 'Closed') return;
    notifications.push({ id: 'p-' + (r.wo_number || r.id), _ts: r.created_at ? new Date(r.created_at).getTime() : 0, kind: 'Prospect enquiry', tab: 'Enquiries', refNo: r.wo_number || String(r.id || '—'), client: rowName(r) || 'Prospect', problem: String(r.request || r.subject || r.message || r.guest_type || 'New prospect enquiry'), created: fmtTime(r), status: rowStatus(r), title: (r.wo_number || 'New enquiry') + ' — ' + (rowName(r) || 'Prospect'), detail: String(r.subject || r.message || r.guest_type || 'New prospect enquiry').slice(0, 90) });
  });
  allEnquiries.slice(0, 10).forEach((r: any) => {
    if (r.status === 'Resolved' || r.status === 'Closed') return;
    const t = r.created_at ? new Date(r.created_at).getTime() : 0;
    if (t && Date.now() - t > 5 * 60 * 1000 && Date.now() - t < 24 * 60 * 60 * 1000) {
      notifications.push({ id: 'sla-' + (r.wo_number || r.id), _ts: r.created_at ? new Date(r.created_at).getTime() : 0, kind: 'SLA due', tab: isContractFault(r) ? 'Unresolved Issues' : 'Enquiries', refNo: r.wo_number || String(r.id || '—'), client: rowName(r), problem: String(r.request || r.subject || r.message || 'Awaiting first response — 5-minute SLA window passed'), created: fmtTime(r), status: rowStatus(r), title: (r.wo_number || 'Enquiry') + ' — 5-minute SLA window passed', detail: rowName(r) + ' · awaiting first response' });
    }
  });
  unresolvedContract.filter((r: any) => { const d = daysOpen(r); return d !== null && d >= 5; }).slice(0, 5).forEach((r: any) => {
    notifications.push({ id: 'c-' + (r.wo_number || r.id), _ts: r.created_at ? new Date(r.created_at).getTime() : 0, kind: 'Contract fault 5+ days', tab: 'Unresolved Issues', refNo: r.wo_number || String(r.id || '—'), client: contractClientLabel(r), problem: String(r.request || r.subject || r.message || 'Contract fault open ' + daysOpen(r) + ' days'), created: fmtTime(r), status: rowStatus(r), title: (r.wo_number || 'WO') + ' — open ' + daysOpen(r) + 'd', detail: contractClientLabel(r) });
  });
  invoicesAwaiting.slice(0, 5).forEach((r: any) => {
    notifications.push({ id: 'i-' + (r.invoice_number || r.id), _ts: r.created_at ? new Date(r.created_at).getTime() : 0, kind: 'Pending invoice', tab: 'Invoices', refNo: r.invoice_number || String(r.id || '—'), client: rowName(r), problem: String(r.description || r.job || ('Invoice ' + (r.invoice_number || '') + ' awaiting payment')), created: fmtTime(r), status: r.status || 'Pending', title: (r.invoice_number || 'Invoice') + ' — ' + (r.status || 'Pending'), detail: rowName(r) });
  });
  notifications.sort((a, b) => (b._ts || 0) - (a._ts || 0));
  const unreadNotifications = notifications.filter(n => !notifRead.includes(n.id));
  const unreadCount = unreadNotifications.length;
  const escHtml = (v: any) => String(v ?? '—').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const relTime = (ts?: number) => { if (!ts) return ''; const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000)); if (sec < 60) return 'now'; const m = Math.floor(sec / 60); if (m < 60) return m + 'm'; const h = Math.floor(m / 60); if (h < 24) return h + 'h'; return Math.floor(h / 24) + 'd'; };
  const markAllRead = () => setNotifRead(notifications.map(n => n.id));
  const markOneRead = (id: string) => setNotifRead(prev => prev.includes(id) ? prev : [...prev, id]);
  const toggleOneRead = (id: string) => setNotifRead(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const openNotification = (id: string) => { setSelectedNotifId(id); markOneRead(id); setNotifOpen(false); setNotifCenterOpen(true); };
  const selectedNotif = notifications.find(n => n.id === selectedNotifId) || notifications[0] || null;
  const exportNotifPdf = (n: any) => {
    openBrandedPdf({ title: 'Notification Summary', docType: 'SIAMS RB Notification', refNo: n.refNo, client: n.client, status: n.status, created: n.created, section: n.tab, problem: n.problem || n.detail, extraRows: [['Type', n.kind], ['Title', n.title]] });
  };
  const exportRowPdf = (d: any) => openDocumentPreview(d);
  const pdfBtn = (label: string, data: any) => (<button key={label} type="button" className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '6px 12px', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => exportRowPdf(data)}>{label}</button>);
  const urgentCount = prospectEnquiries.filter((r: any) => r.status === 'New').length;
  const overdue5 = unresolvedList.filter((r: any) => (daysOpen(r) ?? 0) > 5).length;
  const recentRows = [
    ...prospectEnquiries.map((r: any) => ({ t: r.created_at, time: fmtTime(r), act: 'Prospect enquiry — ' + (r.request || r.wo_number || 'Enquiry received'), client: rowName(r), status: rowStatus(r), refNo: r.wo_number || String(r.id||'—') })),
    ...contractRows.map((r: any) => ({ t: r.created_at, time: fmtTime(r), act: 'Contract fault — ' + (r.request || r.wo_number || 'Fault filed'), client: contractClientLabel(r), status: rowStatus(r), refNo: r.wo_number || String(r.id||'—') })),
    ...(live.quotes || []).map((r: any) => ({ t: r.created_at, time: fmtTime(r), act: r.job || r.description || ('Quotation ' + (r.id || '')), client: rowName(r), status: rowStatus(r), refNo: r.quote_number || String(r.id||'—') })),
    ...(live.invoices || []).map((r: any) => ({ t: r.created_at, time: fmtTime(r), act: 'Invoice ' + (r.invoice_number || ''), client: rowName(r), status: rowStatus(r), refNo: r.invoice_number || String(r.id||'—') })),
  ].sort((a: any, b: any) => new Date(b.t || 0).getTime() - new Date(a.t || 0).getTime()).slice(0, 8);


  const reloadLiveState = async () => {
    const paths: Array<[string, string]> = [
      ['guest', '/api/guest_enquiries'], ['enquiries', '/api/enquiries'],
      ['quotes', '/api/quotes'], ['invoices', '/api/invoices'],
      ['catalog', '/api/catalog_items'], ['companies', '/api/contract_companies'],
      ['customers', '/api/customers'], ['equipment', '/api/equipment'],
    ];
    const results = await Promise.allSettled(paths.map(([, path]) => apiGet(path)));
    const out: any = {};
    results.forEach((r, i) => {
      const key = paths[i][0];
      const d: any = r.status === 'fulfilled' ? r.value.data : null;
      out[key] = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
    });
    setLive((prev: any) => ({ ...prev, ...out }));
    return out;
  };
  const calcItemsTotals = (items: any[]) => {
    const subtotal = items.reduce((sum: number, it: any) => sum + Number(it.quantity || 1) * Number(it.unit_price || 0), 0);
    const vat = Math.round(subtotal * 0.16 * 100) / 100;
    return { subtotal: Math.round(subtotal * 100) / 100, vat, total: Math.round((subtotal + vat) * 100) / 100 };
  };
  const fmtK = (v: any) => 'K ' + Number(v || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const itemsSummaryText = (items: any[]) => (items || []).map((it: any) => `${it.description || 'Item'} x${it.quantity || 1} — ${fmtK(Number(it.quantity || 1) * Number(it.unit_price || 0))}`).join('\n');
  const openInvoiceEditor = async (inv: any) => {
    setInvMsg('');
    setInvoiceEditor({ ...inv });
    setInvItems(Array.isArray(inv.items) ? inv.items.map((x: any) => ({ ...x })) : []);
    try {
      const r: any = await apiGet('/api/invoices/' + inv.id + '/items');
      const its = r?.data?.data;
      if (Array.isArray(its)) setInvItems(its.map((x: any) => ({ ...x })));
    } catch {}
  };
  const generateInvoice = async (r: any) => {
    setGenBusyId(String(r.id || r.wo_number || ''));
    try {
      const resp: any = await apiPost('/api/invoices/generate-from-wo', { guest_enquiry_id: r.id, wo_number: r.wo_number });
      const inv = resp?.data?.data;
      if (!resp?.ok || !inv?.id) { showToast('error', 'Could not generate invoice: ' + (resp?.error || resp?.data?.error || 'server error')); return; }
      showToast('success', '✓ Invoice ' + (inv.invoice_number || '') + ' created successfully', () => invoicePdf(inv, Array.isArray(inv.items) ? inv.items : []));
      setTab('Invoices');
      setLive((prev: any) => ({ ...prev, invoices: [inv, ...(prev.invoices || []).filter((x: any) => x.id !== inv.id)] }));
      await openInvoiceEditor(inv);
      reloadLiveState();
    } catch { showToast('error', 'Network error while generating invoice — please retry.'); }
    finally { setGenBusyId(''); }
  };
  const saveInvoice = async (statusOverride?: string) => {
    if (!invoiceEditor?.id) return null;
    const miss: Record<string, boolean> = {};
    if (!String(invoiceEditor.customer_name || '').trim()) miss.customer_name = true;
    if (!invItems.length) miss.items = true;
    setInvMissing(miss);
    if (miss.customer_name || miss.items) {
      const msg = 'Please fill in ' + [miss.customer_name ? 'Customer Name' : '', miss.items ? 'at least one line item' : ''].filter(Boolean).join(' and ') + ' before saving the invoice.';
      setInvMsg(msg); showToast('error', msg); return null;
    }
    setInvBusy(true); setInvMsg('');
    try {
      const body: any = {
        customer_name: invoiceEditor.customer_name, customer_contact: invoiceEditor.customer_contact,
        site: invoiceEditor.site, wo_number: invoiceEditor.wo_number,
        status: statusOverride || invoiceEditor.status || 'Draft',
        notes: invoiceEditor.notes || '', currency: 'ZMW', items: invItems,
      };
      const resp: any = await apiPut('/api/invoices/' + invoiceEditor.id, body);
      const saved = resp?.data?.data;
      if (!resp?.ok || !saved?.id) { const em = 'Save failed: ' + (resp?.error || resp?.data?.error || 'server error'); setInvMsg(em); showToast('error', em); return null; }
      setInvoiceEditor({ ...saved });
      if (Array.isArray(saved.items)) setInvItems(saved.items.map((x: any) => ({ ...x })));
      const okMsg = '✓ Invoice ' + saved.invoice_number + ' saved — ' + fmtK(saved.total) + ' (' + saved.status + ')';
      setInvMsg(okMsg);
      showToast('success', okMsg, () => invoicePdf(saved, Array.isArray(saved.items) ? saved.items : invItems));
      reloadLiveState();
      return saved;
    } catch { const em = 'Save failed — network error, please retry.'; setInvMsg(em); showToast('error', em); return null; }
    finally { setInvBusy(false); }
  };
  const invoicePdf = (inv: any, items: any[]) => {
    const t = calcItemsTotals(items);
    openBrandedPdf({ title: 'Tax Invoice', docType: 'Invoice PDF', refNo: inv.invoice_number || String(inv.id || '—'), client: inv.customer_name || rowName(inv), clientLabel: 'Client', site: inv.site || '', contact: inv.customer_contact || '', status: inv.status || 'Draft', created: fmtTime(inv), section: 'Invoices', problem: itemsSummaryText(items) || String(inv.notes || inv.description || 'Invoice'), extraRows: [['Work Order', inv.wo_number || '—'], ['Subtotal', fmtK(t.subtotal)], ['VAT (16%)', fmtK(t.vat)], ['Total (K)', fmtK(t.total)]], items: items.map((it: any) => ({ description: it.description, quantity: it.quantity || 1, unitPrice: fmtK(it.unit_price), total: fmtK(Number(it.quantity || 1) * Number(it.unit_price || 0)) })) });
  };
  const sendInvoiceWhatsApp = async (inv: any, items: any[]) => {
    const saved = await saveInvoice('Sent');
    const useInv = saved || inv;
    const t = calcItemsTotals(items);
    let digits = String(useInv.customer_contact || '').replace(/\D/g, '');
    if (digits.startsWith('0')) digits = '260' + digits.slice(1);
    const msg = `*SIAMS RB Engineering & Refrigeration Ltd*\n\n*Invoice:* ${useInv.invoice_number || ''} (${useInv.status || 'Sent'})\n*Client:* ${useInv.customer_name || ''}\n*Work Order:* ${useInv.wo_number || '—'}\n\n${itemsSummaryText(items)}\nSubtotal: ${fmtK(t.subtotal)}\nVAT (16%): ${fmtK(t.vat)}\n*Total:* ${fmtK(t.total)}\n\nView or download your document in the client portal: https://siamsrb-serviceflow.vercel.app/clients\n\nPayment details on the attached SIAMS RB invoice PDF. Thank you. - SIAMS RB Engineering & Refrigeration Ltd`;
    window.open('https://wa.me/' + digits + '?text=' + encodeURIComponent(msg), '_blank');
  };
  const sendInvoiceEmail = async (inv: any, items: any[]) => {
    const saved = await saveInvoice('Sent');
    const useInv = saved || inv;
    const t = calcItemsTotals(items);
    const to = String(useInv.customer_contact || '').includes('@') ? String(useInv.customer_contact).trim() : '';
    const subject = encodeURIComponent('SIAMS RB Invoice ' + (useInv.invoice_number || ''));
    const body = encodeURIComponent(`Dear ${useInv.customer_name || 'Customer'},\n\nPlease find your SIAMS RB invoice ${useInv.invoice_number || ''} for Work Order ${useInv.wo_number || '—'}.\n\n${itemsSummaryText(items)}\nSubtotal: ${fmtK(t.subtotal)}\nVAT (16%): ${fmtK(t.vat)}\nTOTAL: ${fmtK(t.total)}\n\nKind regards,\nSIAMS RB Engineering & Refrigeration, Lusaka, Zambia`);
    window.location.href = 'mailto:' + to + '?subject=' + subject + '&body=' + body;
  };
  const quoteItemsOf = (r: any) => { try { const its: any[] = Array.isArray(r?.items) ? r.items : JSON.parse(r?.items || '[]'); return Array.isArray(its) ? its : []; } catch { return []; } };
  const openQuoteBuilder = (r: any) => {
    setQuoteMsg(''); setSavedQuote(null); setQuoteItems([]); setQuoteMissing({});
    if (!r) { setQuoteDraft({ customer: '', contact: '', site: '', wo_number: '', job: '', enquiry_id: '' }); return; }
    setQuoteDraft({ customer: rowName(r) === '—' ? '' : rowName(r), contact: r.contact || r.phone || r.email || '', site: r.site || '', wo_number: r.wo_number || '', job: String(r.request || r.subject || r.message || 'Prospect enquiry'), enquiry_id: r.id || '' });
  };
  const saveQuote = async () => {
    const miss: Record<string, boolean> = {};
    if (!String(quoteDraft?.customer || '').trim()) miss.customer = true;
    if (!String(quoteDraft?.job || '').trim()) miss.job = true;
    if (!quoteItems.length) miss.items = true;
    setQuoteMissing(miss);
    if (miss.customer || miss.job || miss.items) {
      const parts: string[] = [];
      if (miss.customer || miss.job) parts.push('Please fill in ' + [miss.customer ? 'Customer Name' : '', miss.job ? 'Scope' : ''].filter(Boolean).join(' and ') + ' before creating the quotation.');
      if (miss.items) parts.push('Please add at least one line item before creating the quotation.');
      const msg = parts.join(' ');
      setQuoteMsg(msg); showToast('error', msg); return;
    }
    setQuoteBusy(true); setQuoteMsg('Creating quotation…');
    try {
      const resp: any = await apiPost('/api/quotes', { customer: String(quoteDraft.customer).trim(), customer_name: String(quoteDraft.customer).trim(), contact: quoteDraft.contact, site: quoteDraft.site, wo_number: quoteDraft.wo_number, enquiry_id: quoteDraft.enquiry_id || undefined, job: String(quoteDraft.job).trim(), scope: String(quoteDraft.job).trim(), items: quoteItems, status: 'Awaiting response' });
      const row = resp?.data?.data || resp?.data?.row || (resp?.data && resp.data.id ? resp.data : null);
      if (!resp?.ok || !row?.id) { const em = 'Save failed: ' + (resp?.error || resp?.data?.error || 'server error'); setQuoteMsg(em); showToast('error', em); return; }
      setSavedQuote(row);
      const t = calcItemsTotals(quoteItems);
      const okMsg = '✓ Quotation ' + (row.quote_number || '') + ' created successfully — ' + fmtK(row.total ?? t.total);
      setQuoteMsg(okMsg);
      setLive((prev: any) => ({ ...prev, quotes: [row, ...(prev.quotes || []).filter((x: any) => x.id !== row.id)] }));
      await reloadLiveState();
      const itemsSnap = quoteItems.map((x: any) => ({ ...x }));
      setQuoteDraft(null);
      showToast('success', okMsg, () => exportQuotePdf(row, itemsSnap));
    } catch { const em = 'Save failed — network error, please retry.'; setQuoteMsg(em); showToast('error', em); }
    finally { setQuoteBusy(false); }
  };
  const convertQuoteToInvoice = async (q: any) => {
    setConvertBusyId(String(q.id || q.quote_number || ''));
    try {
      const items = quoteItemsOf(q);
      const resp: any = await apiPost('/api/invoices', { customer_name: q.customer || rowName(q), customer_contact: q.contact || '', contact: q.contact || '', site: q.site || '', wo_number: q.wo_number || q.quote_number || '', status: 'Draft', notes: 'Converted from quotation ' + (q.quote_number || ''), items });
      const inv = resp?.data?.data || resp?.data;
      if (!resp?.ok || !inv?.id) { showToast('error', 'Convert to Invoice failed: ' + (resp?.error || resp?.data?.error || 'server error')); return; }
      showToast('success', '✓ Invoice ' + (inv.invoice_number || '') + ' created from quotation ' + (q.quote_number || ''), () => invoicePdf(inv, Array.isArray(inv.items) ? inv.items : items));
      setLive((prev: any) => ({ ...prev, invoices: [inv, ...(prev.invoices || []).filter((x: any) => x.id !== inv.id)] }));
      setTab('Invoices');
      await openInvoiceEditor(inv);
      reloadLiveState();
    } catch { showToast('error', 'Network error while converting quotation — please retry.'); }
    finally { setConvertBusyId(''); }
  };
  const exportQuotePdf = (q: any, items: any[]) => {
    const its = items && items.length ? items : (Array.isArray(q.items) ? q.items : (typeof q.items === 'string' ? (() => { try { return JSON.parse(q.items); } catch { return []; } })() : []));
    const t = calcItemsTotals(its);
    openBrandedPdf({ title: 'Quotation', docType: 'Quotation PDF', refNo: q.quote_number || q.wo_number || String(q.id || '—'), client: q.customer || rowName(q), clientLabel: 'Client / Prospect', site: q.site || '', contact: q.contact || '', status: q.status || 'Awaiting response', created: fmtTime(q), section: 'Quotations', problem: q.job || 'Quotation', extraRows: [['Subtotal', fmtK(t.subtotal)], ['VAT (16%)', fmtK(t.vat)], ['Total (K)', fmtK(q.total ?? t.total)]], items: its.map((it: any) => ({ description: it.description, quantity: it.quantity || 1, unitPrice: fmtK(it.unit_price), total: fmtK(Number(it.quantity || 1) * Number(it.unit_price || 0)) })) });
  };
  const quoteLinesOf = (r: any) => { try { const its: any[] = Array.isArray(r.items) ? r.items : JSON.parse(r.items || '[]'); return (its || []).map((it: any) => `${it.description} — ${it.quantity || 1} x ${fmtK(it.unit_price)} = ${fmtK(Number(it.quantity || 1) * Number(it.unit_price || 0))}`); } catch { return []; } };
  const saveCatalogItem = async (e: any) => {
    e.preventDefault();
    const miss: Record<string, boolean> = {};
    if (!String(catalogDraft.name || '').trim()) miss.name = true;
    if (!(Number(catalogDraft.unit_price) > 0)) miss.unit_price = true;
    setCatMissing(miss);
    if (miss.name || miss.unit_price) {
      const msg = 'Please fill in ' + [miss.name ? 'Item Name' : '', miss.unit_price ? 'Price (K)' : ''].filter(Boolean).join(' and ') + ' before saving the catalog item.';
      setCatMsg(msg); showToast('error', msg); return;
    }
    setCatBusy(true); setCatMsg('');
    try {
      const body: any = { category: catalogDraft.category, subcategory: String(catalogDraft.subcategory || '').trim(), name: String(catalogDraft.name).trim(), code: catalogDraft.code || null, unit: catalogDraft.unit || 'each', unit_price: Number(catalogDraft.unit_price || 0) };
      const resp: any = editingCatalogId ? await apiPut('/api/catalog_items/' + editingCatalogId, body) : await apiPost('/api/catalog_items', body);
      if (!resp?.ok) { const em = 'Catalog save failed: ' + (resp?.error || resp?.data?.error || 'server error'); setCatMsg(em); showToast('error', em); return; }
      showToast('success', '✓ Catalog item “' + body.name + '” saved — ' + fmtK(body.unit_price));
      setCatalogDraft({ category: 'Service', name: '', code: '', unit: 'each', unit_price: '' });
      setEditingCatalogId(null); setCatMsg('');
      await reloadLiveState();
    } catch { const em = 'Catalog save failed — network error, please retry.'; setCatMsg(em); showToast('error', em); }
    finally { setCatBusy(false); }
  };
  const [deletingId, setDeletingId] = useState('');
  const [enqFilter, setEnqFilter] = useState<'all' | 'signed' | 'guest'>('all');
  const isSignedUp = (r: any) => r?.guest_type === 'registered';
  const accountBadge = (r: any) => isSignedUp(r)
    ? <span key="badge" style={{ display: 'inline-block', background: 'rgba(30,161,85,0.18)', color: '#86efac', border: '1px solid rgba(30,161,85,0.55)', borderRadius: 999, padding: '3px 10px', fontSize: 11, fontWeight: 800 }}>✓ Signed-Up Account</span>
    : <span key="badge" style={{ display: 'inline-block', background: 'rgba(148,163,184,0.14)', color: '#cbd5e1', border: '1px solid rgba(148,163,184,0.45)', borderRadius: 999, padding: '3px 10px', fontSize: 11, fontWeight: 700 }}>Guest</span>;
  const myPerms: any = (user as any)?.permissions || {};
  const canPerm = (k: string) => (user as any)?.role === 'admin' || myPerms?.[k] === true;
  const deleteEnquiry = async (r: any) => {
    if (!canPerm('delete_records')) { showToast('error', 'Your role does not include Delete Records permission. Ask an administrator.'); return; }
    const label = r.wo_number || rowName(r) || 'this enquiry';
    if (!window.confirm('Delete enquiry ' + label + '? This cannot be undone.')) return;
    setDeletingId(String(r.id || ''));
    try {
      const path = r.__src === 'enquiries' ? '/api/enquiries/' + r.id : '/api/guest_enquiries/' + r.id;
      const resp: any = await apiDel(path);
      if (resp?.status === 401) { showToast('error', 'Session expired — sign in again to delete.'); return; }
      if (!resp?.ok) { const em = 'Delete failed: ' + (resp?.error || resp?.data?.error || 'server error'); showToast('error', em); return; }
      showToast('success', '✓ Enquiry deleted');
      setLive((prev: any) => ({
        ...prev,
        guest: (prev.guest || []).filter((x: any) => x.id !== r.id),
        enquiries: (prev.enquiries || []).filter((x: any) => x.id !== r.id),
      }));
      await reloadLiveState();
    } catch { showToast('error', 'Delete failed — network error, please retry.'); }
    finally { setDeletingId(''); }
  };
  const deleteCatalogItem = async (id: string) => {
    if (!window.confirm('Delete this catalog item?')) return;
    setCatBusy(true);
    try {
      const resp: any = await apiDel('/api/catalog_items/' + id);
      if (!resp?.ok) { const em = 'Delete failed: ' + (resp?.error || resp?.data?.error || 'server error'); setCatMsg(em); showToast('error', em); return; }
      showToast('success', '✓ Catalog item deleted');
      await reloadLiveState();
    } catch { showToast('error', 'Delete failed — network error, please retry.'); }
    finally { setCatBusy(false); }
  };

  const liveTable = (heads: string[], rows: any[][], emptyMsg: string) => (
    <div className="tableScroll respTableScroll">
    <table className="dataTable respCards">
      <thead><tr>{heads.map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.length === 0
          ? <tr className="respEmptyRow"><td colSpan={heads.length} style={{ color: '#dbeafe' }}>{liveLoading ? 'Loading live records…' : emptyMsg}</td></tr>
          : rows.map((r, i) => <tr key={i}>{r.map((c: any, j: number) => <td key={j} data-label={heads[j] || ''}>{c}</td>)}</tr>)}
      </tbody>
    </table>
    </div>
  );

  let tabContent: React.ReactNode;
  switch (tab) {
    case 'Dashboard':
      tabContent = (
        <div className="glass glassCardCompact">
          <div className="statsGrid">
            <div className="statCard">
              <div className="statIcon"><Smartphone size={18} /></div>
              <span className="statLabel">Open Enquiries</span>
              <span className="statValue">{liveLoading ? '…' : openProspects.length}</span>
              <span className="statNote">{urgentCount} new prospects</span>
            </div>
            <div className="statCard">
              <div className="statIcon"><AlertTriangle size={18} /></div>
              <span className="statLabel">Unresolved Issues</span>
              <span className="statValue">{liveLoading ? '…' : unresolvedList.length}</span>
              <span className="statNote">{overdue5} open &gt;5 days</span>
            </div>
            <div className="statCard">
              <div className="statIcon"><ClipboardList size={18} /></div>
              <span className="statLabel">Pending Quotations</span>
              <span className="statValue">{liveLoading ? '…' : pendingQuotes.length}</span>
              <span className="statNote">awaiting response</span>
            </div>
            <div className="statCard">
              <div className="statIcon"><Receipt size={18} /></div>
              <span className="statLabel">Invoices Awaiting Payment</span>
              <span className="statValue">{liveLoading ? '…' : invoicesAwaiting.length}</span>
              <span className="statNote">sent / pending</span>
            </div>
          </div>
          <div className="glass glassCardCompact" style={{ marginTop: 16 }}>
            {liveTable(['Time', 'Activity', 'Client', 'Status', ''],
              recentRows.map((r: any) => [r.time, <ClampedText key="a" text={r.act} />, r.client, <span key="s" className="statNote">{r.status}</span>, pdfBtn('View PDF', { title: 'Activity', docType: 'Activity PDF', refNo: r.refNo || '—', client: r.client, clientLabel: 'Client', status: r.status, created: r.time, section: 'Dashboard', problem: String(r.act || 'Activity') })]),
              'No live records yet — new enquiries, quotations and invoices from Neon will appear here automatically.')}
          </div>
        </div>
      );
      break;
    case 'Enquiries':
      tabContent = (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#ffffff' }}>Enquiries</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '0 0 12px' }} role="tablist" aria-label="Filter enquiries by account type">
            {([['all', 'All (' + prospectEnquiries.length + ')'], ['signed', 'Signed-Up (' + prospectEnquiries.filter((r: any) => isSignedUp(r)).length + ')'], ['guest', 'Guest (' + prospectEnquiries.filter((r: any) => !isSignedUp(r)).length + ')']] as const).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={enqFilter === k} onClick={() => setEnqFilter(k)} style={{ borderRadius: 999, padding: '7px 16px', fontSize: 12, fontWeight: 800, cursor: 'pointer', minHeight: 36, border: enqFilter === k ? '1px solid rgba(36,165,160,0.9)' : '1px solid rgba(255,255,255,0.25)', background: enqFilter === k ? 'rgba(36,165,160,0.28)' : 'rgba(255,255,255,0.06)', color: '#ffffff' }}>{label}</button>
            ))}
          </div>
          <p style={{ color: '#dbeafe', margin: '0 0 16px', fontSize: 13 }}>Prospect enquiries only — from / (guest &amp; signed-up) and external channels (Outlook, Facebook, WhatsApp, TikTok, SMS, Website). Contract-client faults never appear here.</p>
          {liveTable(['Time', 'Work Order', 'Client', 'Request', 'Account', 'Status', ''],
            prospectEnquiries.filter((r: any) => enqFilter === 'all' ? true : enqFilter === 'signed' ? isSignedUp(r) : !isSignedUp(r)).map((r: any) => [fmtTime(r), r.wo_number || '—', rowName(r), <ClampedText key="req" text={String(r.request || r.subject || r.message || '—')} />, accountBadge(r), <span key="s" className="statNote">{rowStatus(r)}</span>, <span key="a" style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}><button type="button" className="primaryBtn" style={{ background: 'linear-gradient(135deg,#1ea155,#24a5a0)', color: '#fff', border: 'none', borderRadius: 10, padding: '6px 12px', font: '600 12px IBM Plex Sans, Arial, sans-serif', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => openQuoteBuilder(r)}>Create Quotation</button><button type="button" disabled={deletingId === String(r.id || '')} aria-label={'Delete enquiry ' + (r.wo_number || rowName(r))} onClick={() => deleteEnquiry(r)} style={{ background: 'rgba(239,68,68,0.14)', color: '#fca5a5', border: '1px solid rgba(239,68,68,0.45)', borderRadius: 10, padding: '6px 12px', font: '600 12px IBM Plex Sans, Arial, sans-serif', cursor: 'pointer', whiteSpace: 'nowrap', opacity: deletingId === String(r.id || '') ? 0.6 : 1 }}>{deletingId === String(r.id || '') ? 'Deleting...' : 'Delete'}</button>{pdfBtn('View PDF', { title: 'Prospect Enquiry', docType: 'Enquiry PDF', refNo: r.wo_number || String(r.id || '—'), client: rowName(r), clientLabel: 'Client / Prospect', site: r.site || r.branch_name || '', contact: r.contact || r.phone || r.email || '', status: rowStatus(r), created: fmtTime(r), section: 'Enquiries', problem: String(r.request || r.subject || r.message || 'Prospect enquiry') })}</span>]),
            enqFilter === 'signed' ? 'No signed-up prospect enquiries yet — prospects who create an account on / will appear here.' : enqFilter === 'guest' ? 'No guest prospect enquiries yet — guest submissions from / and external channels appear here automatically.' : 'No prospect enquiries yet — submissions from / and external channels appear here automatically.')}
        </div>
      );
      break;
    case 'Unresolved Issues':
      tabContent = (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#ffffff' }}>Unresolved Issues</h2>
          <p style={{ color: '#dbeafe', margin: '0 0 16px', fontSize: 13 }}>Contract-client fault tickets only (/clients portal): company · branch · reporter, WO number, Days Open badges, individual &amp; consolidated SIAMS RB PDFs.</p>
          <div style={{ marginBottom: 12 }}>{pdfBtn('View Consolidated PDF', { title: 'Consolidated Unresolved Issues', docType: 'Consolidated Work Order PDF', refNo: 'UNRESOLVED-' + unresolvedList.length, client: 'Contract Clients (' + unresolvedList.length + ' open)', status: overdue5 + ' open >5 days', created: new Date().toLocaleString('en-GB'), section: 'Unresolved Issues', problem: unresolvedList.map((r: any) => (r.wo_number || 'WO') + ' — ' + contractClientLabel(r) + ' — ' + (r.request || 'Fault') + ' (' + (daysOpen(r) ?? '—') + 'd open)').join('\n') || 'No unresolved contract issues.' })}</div>
          {liveTable(['Work Order', 'Client', 'Request', 'Days Open', 'Status', ''],
            unresolvedList.map((r: any) => [r.wo_number || '—', contractClientLabel(r), <ClampedText key="req" text={String(r.request || r.subject || r.message || '—')} />, <span key="d" className="statNote">{daysOpen(r) ?? '—'}d</span>, rowStatus(r), pdfBtn('View PDF', { title: 'Work Order', docType: 'Individual Work Order PDF', refNo: r.wo_number || String(r.id || '—'), client: contractClientLabel(r), clientLabel: 'Contract Client', site: r.site || r.branch_name || '', contact: r.contact || r.phone || r.email || '', status: rowStatus(r), created: fmtTime(r), section: 'Unresolved Issues', reporter: r.customer_name || r.reporter || '', equipment: r.equipment || r.branch_name || '', daysOpen: daysOpen(r) ?? '', problem: String(r.request || r.subject || r.message || 'Contract fault') })]),
            'No unresolved contract issues — everything is resolved.')}
        </div>
      );
      break;
    case 'Resolved Issues':
      tabContent = (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#ffffff' }}>Resolved Issues</h2>
          <p style={{ color: '#dbeafe', margin: '0 0 16px', fontSize: 13 }}>Completed contract-client work orders — consolidated PDF plus one-click invoice generation.</p>
          <div style={{ marginBottom: 12 }}>{pdfBtn('View Consolidated PDF', { title: 'Consolidated Resolved Issues', docType: 'Consolidated Work Order PDF', refNo: 'RESOLVED-' + resolvedList.length, client: 'Contract Clients (' + resolvedList.length + ' resolved)', status: 'Resolved', created: new Date().toLocaleString('en-GB'), section: 'Resolved Issues', problem: resolvedList.map((r: any) => (r.wo_number || 'WO') + ' — ' + contractClientLabel(r) + ' — ' + (r.request || 'Fault') + ' — ' + (r.technician || 'Technician TBC')).join('\n') || 'No resolved contract issues.' })}</div>
          {liveTable(['Work Order', 'Client', 'Request', 'Technician', 'Status', ''],
            resolvedList.map((r: any) => [r.wo_number || '—', contractClientLabel(r), <ClampedText key="req" text={String(r.request || r.subject || r.message || '—')} />, r.technician || '—', rowStatus(r), <span key="g" style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}><button className="primaryBtn" style={{ background: 'linear-gradient(135deg,#2d6daa,#24a5a0)', color: '#fff', border: 'none', borderRadius: 10, padding: '6px 12px', font: '600 12px IBM Plex Sans, Arial, sans-serif', cursor: 'pointer' }} disabled={genBusyId === String(r.id)} onClick={() => generateInvoice(r)}>{genBusyId === String(r.id) ? 'Generating Invoice...' : 'Generate Invoice'}</button>{pdfBtn('View PDF', { title: 'Work Order — Resolved', docType: 'Individual Work Order PDF', refNo: r.wo_number || String(r.id || '—'), client: contractClientLabel(r), clientLabel: 'Contract Client', site: r.site || r.branch_name || '', contact: r.contact || r.phone || r.email || '', status: rowStatus(r), created: fmtTime(r), section: 'Resolved Issues', problem: String(r.request || r.subject || r.message || 'Resolved contract fault'), extraRows: [['Technician', r.technician || '—']] })}</span>]),
            'No resolved contract issues yet.')}
        </div>
      );
      break;
    case 'Quotations':
      tabContent = (
        <div className="glass glassCardCompact">
          <div className="quoteHead" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
            <div className="quoteHeadText">
              <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#ffffff' }}>Quotations</h2>
              <p style={{ color: '#dbeafe', margin: '0 0 16px', fontSize: 13 }}>Catalog auto-priced quotations saved to Neon — view/export the branded PDF or convert straight to an invoice.</p>
            </div>
            <button type="button" className="primaryBtn quoteCreateBtn" style={{ background: 'linear-gradient(135deg,#1ea155,#24a5a0)', color: '#fff', border: 'none', borderRadius: 12, padding: '10px 18px', minHeight: 48, cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => openQuoteBuilder(null)}>+ Create Quotation</button>
          </div>
          {liveTable(['Quote #', 'Date', 'Client', 'Job / Scope', 'Total (K)', 'Status', 'Actions'],
            byNewest(live.quotes || []).map((r: any) => [r.quote_number || '—', fmtTime(r), rowName(r), <ClampedText key="job" text={String(r.job || r.description || r.request || '—')} />, fmtK(r.total ?? r.value ?? 0), <span key="s" className="wfBadge">{rowStatus(r)}</span>, <span key="a" style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}><button type="button" className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '6px 12px', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => exportQuotePdf(r, quoteItemsOf(r))}>View PDF</button><button type="button" className="primaryBtn" disabled={convertBusyId === String(r.id)} style={{ background: 'linear-gradient(135deg,#2d6daa,#24a5a0)', color: '#fff', border: 'none', borderRadius: 10, padding: '6px 12px', font: '600 12px IBM Plex Sans, Arial, sans-serif', cursor: 'pointer', whiteSpace: 'nowrap', opacity: convertBusyId === String(r.id) ? 0.6 : 1 }} onClick={() => convertQuoteToInvoice(r)}>{convertBusyId === String(r.id) ? 'Converting...' : 'Convert to Invoice'}</button></span>]),
            'No quotations yet — create one from an Enquiry row or with + Create Quotation above.')}
        </div>
      );
      break;
    case 'Invoices':
      tabContent = (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#ffffff' }}>Invoices</h2>
          <p style={{ color: '#dbeafe', margin: '0 0 16px', fontSize: 13 }}>Edit invoices and send via WhatsApp / Email. Payment status tracked live.</p>
          {liveTable(['Invoice', 'Client', 'Work Order', 'Total (K)', 'Status', ''],
            byNewest(live.invoices || []).map((r: any) => [r.invoice_number || '—', rowName(r), r.wo_number || '—', r.total ?? '—', <span key="s" className="wfPill active" style={{ cursor: 'default' }}>{rowStatus(r)}</span>, <span key="a" style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}><button type="button" className="primaryBtn" style={{ background: 'linear-gradient(135deg,#2d6daa,#24a5a0)', color: '#fff', border: 'none', borderRadius: 10, padding: '6px 12px', font: '600 12px IBM Plex Sans, Arial, sans-serif', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => openInvoiceEditor(r)}>Edit</button>{pdfBtn('View PDF', { title: 'Invoice', docType: 'Invoice PDF', refNo: r.invoice_number || String(r.id || '—'), client: rowName(r), clientLabel: 'Client', site: r.site || '', contact: r.customer_contact || r.contact || '', status: rowStatus(r), created: fmtTime(r), section: 'Invoices', problem: itemsSummaryText(r.items || []) || String(r.description || r.job || ('Invoice ' + (r.invoice_number || ''))), extraRows: [['Work Order', r.wo_number || '—'], ['Subtotal (K)', String(r.subtotal ?? '—')], ['VAT (16%) (K)', String(r.vat ?? '—')], ['Total (K)', String(r.total ?? '—')]], items: (r.items || []).map((it: any) => ({ description: it.description, quantity: it.quantity || 1, unitPrice: fmtK(it.unit_price), total: fmtK(Number(it.quantity || 1) * Number(it.unit_price || 0)) })) })}</span>]),
            'No invoices yet — generate one from a resolved issue.')}
        </div>
      );
      break;
    case 'Services & Products':
      tabContent = (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#ffffff' }}>Services &amp; Products — Price Catalog</h2>
          <p style={{ color: '#dbeafe', margin: '0 0 16px', fontSize: 13 }}>Price catalog (ZMW) used for quotation and invoice auto-pricing. Add, edit or delete services and parts — prices pull live into quotations and invoices.</p>
          <div className="catFilterPills" style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '2px 0 10px', WebkitOverflowScrolling: 'touch' }}>
            {CATALOG_SUBCATS.map(sub => (
              <button key={sub} type="button" className="catPill" style={{ flexShrink: 0, padding: '7px 14px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer', border: '1px solid ' + (catalogFilter === sub ? 'transparent' : 'rgba(255,255,255,0.25)'), background: catalogFilter === sub ? 'linear-gradient(135deg,#2d6daa,#24a5a0)' : 'rgba(255,255,255,0.06)', color: catalogFilter === sub ? '#fff' : '#dbeafe', whiteSpace: 'nowrap' }} onClick={() => setCatalogFilter(catalogFilter === sub ? '' : sub)}>{sub}</button>
            ))}
          </div>
          <div style={{ marginBottom: 12 }}>{pdfBtn('View Consolidated PDF', { title: 'Services & Products Price List', docType: 'Price Catalog PDF', refNo: 'CATALOG-' + (live.catalog||[]).length, client: 'SIAMS RB Price Catalog (' + (live.catalog||[]).length + ' items)', status: 'Current', created: new Date().toLocaleString('en-GB'), section: 'Services & Products', problem: (live.catalog||[]).map((r: any) => (r.category||'Item') + ' — ' + (r.name||'—') + ' — ' + fmtK(r.unit_price) + ' / ' + (r.unit||'each')).join('\n') || 'No catalog items yet.' })}</div>
          <form onSubmit={saveCatalogItem} className="catalogForm">
            <label>Category<select className="wfInput" value={catalogDraft.category} onChange={(e) => setCatalogDraft({ ...catalogDraft, category: e.target.value })}><option>Service</option><option>Product</option></select></label>
            <label>Subcategory<select className="wfInput" value={catalogDraft.subcategory || ''} onChange={(e) => setCatalogDraft({ ...catalogDraft, subcategory: e.target.value })}><option value="">— None —</option>{CATALOG_SUBCATS.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
            <label>Name<input className={'wfInput' + (catMissing.name ? ' wfInputBad' : '')} value={catalogDraft.name} onChange={(e) => { setCatalogDraft({ ...catalogDraft, name: e.target.value }); if (catMissing.name) setCatMissing({ ...catMissing, name: false }); }} placeholder="e.g. Refrigerant Gas R404A Recharge" /></label>
            <label>Code<input className="wfInput" value={catalogDraft.code} onChange={(e) => setCatalogDraft({ ...catalogDraft, code: e.target.value })} placeholder="SVC-…" /></label>
            <label>Unit<input className="wfInput" value={catalogDraft.unit} onChange={(e) => setCatalogDraft({ ...catalogDraft, unit: e.target.value })} placeholder="each / kg / meter" /></label>
            <label>Price (K)<input className={'wfInput' + (catMissing.unit_price ? ' wfInputBad' : '')} type="number" min="0" step="0.01" value={catalogDraft.unit_price} onChange={(e) => { setCatalogDraft({ ...catalogDraft, unit_price: e.target.value }); if (catMissing.unit_price) setCatMissing({ ...catMissing, unit_price: false }); }} /></label>
            <div className="catalogActions">
              <button type="submit" disabled={catBusy} className="primaryBtn" style={{ background: 'linear-gradient(135deg,#2d6daa,#24a5a0)', color: '#fff', border: 'none', borderRadius: 12, padding: '10px 18px', minHeight: 48, cursor: 'pointer', opacity: catBusy ? 0.6 : 1 }}>{catBusy ? 'Saving Item...' : (editingCatalogId ? 'Save Item' : 'Add Item')}</button>
              {editingCatalogId && <button type="button" className="glassBtn glassBtnOutline" style={{ cursor: 'pointer', minHeight: 48 }} onClick={() => { setEditingCatalogId(null); setCatalogDraft({ category: 'Service', name: '', code: '', unit: 'each', unit_price: '' }); }}>Cancel edit</button>}
            </div>
          </form>
          {catMsg && <div role="alert" className="wfBanner wfBannerErr" style={{ marginBottom: 14 }}>{catMsg}</div>}
          {liveTable(['Category', 'Item', 'Code', 'Unit', 'Price (K)', ''],
            (live.catalog || []).filter((r: any) => !catalogFilter || r.subcategory === catalogFilter).map((r: any) => [r.category || '—', (r.subcategory ? r.subcategory + ' — ' : '') + (r.name || '—'), r.code || '—', r.unit || '—', r.unit_price ?? '—', <span key="a" style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>{pdfBtn('View PDF', { title: 'Catalog Item', docType: 'Services & Products PDF', refNo: r.code || String(r.id||'—'), client: r.name || '—', clientLabel: 'Item', site: r.category || '', status: r.category || 'Active', created: fmtTime(r), section: 'Services & Products', problem: String(r.name || 'Catalog item'), extraRows: [['Code', r.code || '—'], ['Unit', r.unit || 'each'], ['Price (K)', fmtK(r.unit_price)]] })}<button type="button" className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '6px 12px', cursor: 'pointer' }} onClick={() => { setEditingCatalogId(r.id); setCatalogDraft({ category: r.category || 'Service', subcategory: r.subcategory || '', name: r.name || '', code: r.code || '', unit: r.unit || 'each', unit_price: r.unit_price ?? '' }); }}>Edit</button><button type="button" className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '6px 12px', cursor: 'pointer' }} onClick={() => deleteCatalogItem(r.id)}>Delete</button></span>]),
            'No catalog items yet — the 10 standard HVAC & Refrigeration items seed automatically, or add your first item above.')}
        </div>
      );
      break;
    case 'Contract Clients':
      tabContent = (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#ffffff' }}>Contract Clients</h2>
          <p style={{ color: '#dbeafe', margin: '0 0 16px', fontSize: 13 }}>Contract companies fault-reporting from the /clients portal. Added clients see their quotations &amp; invoices automatically in /clients.</p>
          <div style={{ marginBottom: 12 }}>
            <button type="button" className="glassBtn glassBtnPrimary" style={{ padding: '10px 18px', cursor: 'pointer' }} onClick={() => { setCompanyEditor({ name: '', site: '', address: '', contact_person: '', phone: '', email: '', tpin: '', sla_details: '', client_code: '', logo: '' }); setCompanyMsg(''); }}>
              <Plus size={15} style={{ marginRight: 6 }} /> Add Contract Client
            </button>
          </div>
          {companyEditor && (
            <div style={{ marginBottom: 16, padding: 14, borderRadius: 14, background: 'rgba(45,109,170,0.08)', border: '1px solid rgba(45,109,170,0.35)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                <div><label className="glassLabel textOnGlass">Company Name *</label><input className="glassInput" style={{ fontSize: 16 }} value={companyEditor.name || ''} onChange={e => setCompanyEditor((p: any) => ({ ...p, name: e.target.value }))} /></div>
                <div><label className="glassLabel textOnGlass">Contact Person</label><input className="glassInput" style={{ fontSize: 16 }} value={companyEditor.contact_person || ''} onChange={e => setCompanyEditor((p: any) => ({ ...p, contact_person: e.target.value }))} /></div>
                <div><label className="glassLabel textOnGlass">Phone / WhatsApp</label><input className="glassInput" style={{ fontSize: 16 }} inputMode="tel" placeholder="+260 9X XXX XXXX" value={companyEditor.phone || ''} onChange={e => setCompanyEditor((p: any) => ({ ...p, phone: e.target.value }))} /></div>
                <div><label className="glassLabel textOnGlass">Email</label><input className="glassInput" style={{ fontSize: 16 }} type="email" value={companyEditor.email || ''} onChange={e => setCompanyEditor((p: any) => ({ ...p, email: e.target.value }))} /></div>
                <div><label className="glassLabel textOnGlass">TPIN</label><input className="glassInput" style={{ fontSize: 16 }} value={companyEditor.tpin || ''} onChange={e => setCompanyEditor((p: any) => ({ ...p, tpin: e.target.value }))} /></div>
                <div><label className="glassLabel textOnGlass">Site / Branch</label><input className="glassInput" style={{ fontSize: 16 }} value={companyEditor.site || ''} onChange={e => setCompanyEditor((p: any) => ({ ...p, site: e.target.value }))} /></div>
                <div><label className="glassLabel textOnGlass">Address</label><input className="glassInput" style={{ fontSize: 16 }} value={companyEditor.address || ''} onChange={e => setCompanyEditor((p: any) => ({ ...p, address: e.target.value }))} /></div>
                <div><label className="glassLabel textOnGlass">Contract / SLA details</label><input className="glassInput" style={{ fontSize: 16 }} placeholder="e.g. 24h response SLA, quarterly PM" value={companyEditor.sla_details || ''} onChange={e => setCompanyEditor((p: any) => ({ ...p, sla_details: e.target.value }))} /></div>
              </div>
              <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <label className="glassLabel textOnGlass" style={{ margin: 0 }}>Company logo</label>
                <input type="file" accept="image/*" style={{ fontSize: 12, color: '#dbeafe', maxWidth: 260 }} onChange={e => { const f = e.target.files && e.target.files[0]; if (f) compressLogo(f, (dataUrl: string) => setCompanyEditor((p: any) => ({ ...p, logo: dataUrl }))); }} />
                {companyEditor.logo && <img src={companyEditor.logo} alt="logo preview" style={{ width: 44, height: 44, objectFit: 'contain', background: '#fff', borderRadius: 10, padding: 4 }} />}
              </div>
              <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
                <button type="button" className="glassBtn glassBtnPrimary" disabled={companyBusy} style={{ padding: '10px 20px', cursor: 'pointer', minWidth: 140 }} onClick={() => { void saveCompany(); }}>{companyBusy ? 'Saving…' : 'Save Client'}</button>
                <button type="button" className="glassBtn glassBtnOutline" style={{ padding: '10px 20px', cursor: 'pointer' }} onClick={() => { setCompanyEditor(null); setCompanyMsg(''); }}>Cancel</button>
              </div>
              {companyMsg && <div style={{ marginTop: 10, fontSize: 13, color: '#7dd3fc', fontWeight: 600 }}>{companyMsg}</div>}
            </div>
          )}
          <div style={{ marginBottom: 12 }}>{pdfBtn('View Consolidated PDF', { title: 'Contract Clients', docType: 'Contract Clients PDF', refNo: 'CLIENTS-' + (live.companies||[]).length, client: 'Contract Clients (' + (live.companies||[]).length + ')', status: 'Active register', created: new Date().toLocaleString('en-GB'), section: 'Contract Clients', problem: (live.companies||[]).map((r: any) => rowName(r) + ' — ' + (r.site || r.branch_name || '—') + ' — ' + (r.address || '—')).join('\n') || 'No contract clients yet.' })}</div>
          {liveTable(['Company', 'Site', 'Address', 'Status', ''],
            (live.companies || []).map((r: any) => [rowName(r), r.site || r.branch_name || '—', r.address || '—', r.status || 'Active', <span key="a" style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>{pdfBtn('View PDF', { title: 'Contract Client', docType: 'Contract Client PDF', refNo: String(r.id || rowName(r)), client: rowName(r), clientLabel: 'Company', site: r.site || r.branch_name || '', contact: r.contact || r.phone || r.email || '', phone: r.phone || '', status: r.status || 'Active', created: fmtTime(r), section: 'Contract Clients', problem: String(r.address || r.site || 'Contract client'), extraRows: [['Site', r.site || r.branch_name || '—']] })}<button type="button" className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '6px 12px', cursor: 'pointer' }} onClick={() => { setCompanyEditor({ id: r.id, name: r.name || '', site: r.site || '', address: r.address || '', contact_person: r.contact_person || '', phone: r.phone || '', email: r.email || '', tpin: r.tpin || '', sla_details: r.sla_details || '', client_code: r.client_code || '', logo: r.logo || r.logo_url || '' }); setCompanyMsg(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button></span>]),
            'No contract clients yet.')}
        </div>
      );
      break;
    case 'Maintenance & Assets':
      tabContent = (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#ffffff' }}>Maintenance &amp; Assets</h2>
          <p style={{ color: '#dbeafe', margin: '0 0 16px', fontSize: 13 }}>Installed equipment register — types, sites and service status from live records.</p>
          <div style={{ marginBottom: 12 }}>{pdfBtn('View Consolidated PDF', { title: 'Equipment Register', docType: 'Equipment PDF', refNo: 'EQUIPMENT-' + (live.equipment||[]).length, client: 'SIAMS RB Equipment (' + (live.equipment||[]).length + ' items)', status: 'Current register', created: new Date().toLocaleString('en-GB'), section: 'Equipment', problem: (live.equipment||[]).map((r: any) => (r.equipment_type || r.type || r.name || 'Equipment') + ' — ' + rowName(r) + ' — ' + (r.site || '—') + ' — ' + rowStatus(r)).join('\n') || 'No equipment records yet.' })}</div>
          {liveTable(['Equipment', 'Client', 'Site', 'Status', ''],
            (live.equipment || []).map((r: any) => [r.equipment_type || r.type || r.name || '—', rowName(r), r.site || '—', rowStatus(r), pdfBtn('View PDF', { title: 'Equipment', docType: 'Equipment PDF', refNo: String(r.serial_number || r.id || '—'), client: rowName(r), clientLabel: 'Client', site: r.site || '', contact: r.contact || r.phone || r.email || '', status: rowStatus(r), created: fmtTime(r), section: 'Equipment', problem: String(r.equipment_type || r.type || r.name || 'Equipment'), extraRows: [['Serial', r.serial_number || '—'], ['Technician', r.technician || '—']] })]),
            'No equipment records yet.')}
          <h3 style={{ margin: '22px 0 4px', fontSize: 15, color: '#ffffff' }}>Maintenance</h3>
          <p style={{ color: '#dbeafe', margin: '0 0 16px', fontSize: 13 }}>Planned and completed maintenance on installed equipment — service schedules and next-due items.</p>
          <div style={{ marginBottom: 12 }}>{pdfBtn('View Consolidated PDF', { title: 'Maintenance Schedule', docType: 'Maintenance PDF', refNo: 'MAINTENANCE-' + (live.equipment||[]).length, client: 'SIAMS RB Maintenance (' + (live.equipment||[]).length + ' items)', status: 'Current schedule', created: new Date().toLocaleString('en-GB'), section: 'Maintenance', problem: (live.equipment||[]).map((r: any) => (r.equipment_type || r.type || r.name || 'Equipment') + ' — ' + rowName(r) + ' — next: ' + (r.next_service_due || r.next_service || 'TBC') + ' — ' + rowStatus(r)).join('\n') || 'No maintenance records yet.' })}</div>
          {liveTable(['Equipment', 'Client', 'Site', 'Next Service', 'Status', ''],
            (live.equipment || []).map((r: any) => [r.equipment_type || r.type || r.name || '—', rowName(r), r.site || '—', r.next_service_due || r.next_service || 'TBC', rowStatus(r), pdfBtn('View PDF', { title: 'Maintenance', docType: 'Maintenance PDF', refNo: String(r.serial_number || r.id || '—'), client: rowName(r), clientLabel: 'Client', site: r.site || '', contact: r.contact || r.phone || r.email || '', status: rowStatus(r), created: fmtTime(r), section: 'Maintenance', problem: String(r.equipment_type || r.type || r.name || 'Equipment maintenance'), extraRows: [['Next Service', r.next_service_due || r.next_service || 'TBC'], ['Serial', r.serial_number || '—']] })]),
            'No maintenance records yet.')}
        </div>
      );
      break;
    case 'Google Reviews':
      tabContent = (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 12px', fontSize: 18, color: '#ffffff' }}>Google Reviews</h2>
          <p style={{ color: '#dbeafe', margin: '0 0 14px', fontSize: 13 }}>Review campaigns and customer satisfaction follow-ups appear here once live records are captured.</p>
          {pdfBtn('View PDF', { title: 'Google Reviews Summary', docType: 'Reviews PDF', refNo: 'REVIEWS', client: 'SIAMS RB Customer Reviews', status: 'Summary', created: new Date().toLocaleString('en-GB'), section: 'Google Reviews', problem: 'Customer review campaigns and satisfaction follow-ups for SIAMS RB Engineering & Refrigeration, Lusaka, Zambia.' })}
        </div>
      );
      break;
    case 'Settings':
      tabContent = (user as any)?.role !== 'admin' ? (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 8px', fontSize: 18, color: '#ffffff' }}>Settings</h2>
          <p style={{ color: '#dbeafe', margin: 0, fontSize: 13 }}>Staff Accounts &amp; Permissions are restricted to the Admin role. Ask an administrator if you need a login or permission change.</p>
        </div>
      ) : (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 4px', fontSize: 18, color: '#ffffff' }}>Settings — Staff Accounts &amp; Permissions</h2>
          <p style={{ color: '#dbeafe', margin: '0 0 16px', fontSize: 13 }}>Admin only. Create staff logins, assign roles, toggle granular permissions, and activate/deactivate logins. Deactivating also signs that user out immediately.</p>
          <form onSubmit={saveStaffUser} style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 18 }}>
            <div className="staffFormGrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label className="glassLabel textOnGlass">Name</label>
                <input className="glassInput" value={staffForm.full_name} onChange={e => setStaffForm((f: any) => ({ ...f, full_name: e.target.value }))} placeholder="Staff full name" required />
              </div>
              <div>
                <label className="glassLabel textOnGlass">Email</label>
                <input className="glassInput" type="email" value={staffForm.email} onChange={e => setStaffForm((f: any) => ({ ...f, email: e.target.value }))} placeholder="staff@siams.co.zm" required autoComplete="email" />
              </div>
            </div>
            <div className="staffFormGrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label className="glassLabel textOnGlass">Password{staffForm.id ? ' (leave blank to keep current)' : ''}</label>
                <div style={{ position: 'relative', width: '100%' }}>
                  <input className="glassInput" type={staffShowPw ? 'text' : 'password'} value={staffForm.password} onChange={e => setStaffForm((f: any) => ({ ...f, password: e.target.value }))} placeholder={staffForm.id ? 'New password (optional)' : 'Set a password'} required={!staffForm.id} autoComplete="new-password" style={{ paddingRight: 34 }} />
                  <button type="button" onClick={() => setStaffShowPw(v => !v)} aria-label={staffShowPw ? 'Hide password' : 'Show password'} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#ffffff', padding: 4, zIndex: 5 }}>{staffShowPw ? <EyeClosed size={16} /> : <Eye size={16} />}</button>
                </div>
              </div>
              <div>
                <label className="glassLabel textOnGlass">Role</label>
                <select className="glassInput" value={staffForm.role} onChange={e => { const role = e.target.value; setStaffForm((f: any) => ({ ...f, role, permissions: defaultPermsFor(role) })); }} style={{ colorScheme: 'dark' }}>
                  {STAFF_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </div>
            </div>
            <fieldset style={{ border: '1px solid rgba(255,255,255,0.18)', borderRadius: 12, padding: '12px 14px', margin: 0 }}>
              <legend style={{ color: '#ffffff', fontSize: 13, fontWeight: 700, padding: '0 6px' }}>Permissions</legend>
              <div className="staffFormGrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {PERM_DEFS.map(pd => (
                  <label key={pd.key} style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#dbeafe', fontSize: 13, minHeight: 44, cursor: 'pointer' }}>
                    <input type="checkbox" checked={staffForm.permissions?.[pd.key] === true} onChange={e => setStaffForm((f: any) => ({ ...f, permissions: { ...f.permissions, [pd.key]: e.target.checked } }))} style={{ width: 18, height: 18, accentColor: '#24a5a0', flexShrink: 0 }} />
                    {pd.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#dbeafe', fontSize: 13, minHeight: 44, cursor: 'pointer' }}>
              <input type="checkbox" checked={staffForm.active !== false} onChange={e => setStaffForm((f: any) => ({ ...f, active: e.target.checked }))} style={{ width: 18, height: 18, accentColor: '#24a5a0', flexShrink: 0 }} />
              Active login (untick to deactivate)
            </label>
            {staffMsg && <div role="alert" style={{ background: 'rgba(220,38,38,0.12)', border: '1px solid rgba(220,38,38,0.35)', color: '#fecaca', borderRadius: 12, padding: '10px 14px', fontSize: 13, fontWeight: 600 }}>{staffMsg}</div>}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="submit" className="primaryBtn" disabled={staffBusy} style={{ background: 'linear-gradient(135deg,#1ea155,#24a5a0)', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', font: '600 12px IBM Plex Sans, Arial, sans-serif', cursor: 'pointer', opacity: staffBusy ? 0.6 : 1 }}>{staffBusy ? 'Saving…' : staffForm.id ? 'Save changes' : 'Create staff account'}</button>
              {staffForm.id && <button type="button" className="glassBtn glassBtnOutline" onClick={() => setStaffForm({ id: '', full_name: '', email: '', password: '', role: 'engineer', active: true, permissions: defaultPermsFor('engineer') })} style={{ fontSize: 12, padding: '10px 16px', cursor: 'pointer' }}>Cancel edit</button>}
            </div>
          </form>
          {liveTable(['Name', 'Email', 'Role', 'Status', 'Permissions', ''],
            staffUsers.map((u: any) => [
              u.full_name || '—', u.email, roleLabel(u.role),
              u.active === false ? <span key="st" style={{ color: '#fca5a5', fontWeight: 700 }}>Deactivated</span> : <span key="st" style={{ color: '#86efac', fontWeight: 700 }}>Active</span>,
              <span key="pm" style={{ fontSize: 12, color: '#dbeafe' }}>{u.role === 'admin' ? 'All permissions (Admin)' : (PERM_DEFS.filter(pd => u.permissions?.[pd.key]).map(pd => pd.label).join(' · ') || '—')}</span>,
              <span key="a" style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '8px 12px', cursor: 'pointer' }} onClick={() => editStaffUser(u)}>Edit</button>
                <button type="button" className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '8px 12px', cursor: 'pointer' }} onClick={() => toggleStaffActive(u)}>{u.active === false ? 'Reactivate' : 'Deactivate'}</button>
                <button type="button" aria-label={'Delete staff ' + (u.full_name || u.email)} className="glassBtn glassBtnOutline" style={{ fontSize: 12, padding: '8px 12px', cursor: 'pointer', color: '#fca5a5' }} onClick={() => deleteStaffUser(u)}>Delete</button>
              </span>
            ]),
            'No staff accounts yet.')}
        </div>
      );
      break;
    default:
      tabContent = (
        <div className="glass glassCardCompact">
          <h2 style={{ margin: '0 0 12px', fontSize: 18, color: '#ffffff' }}>{tab}</h2>
          <p style={{ color: '#dbeafe', margin: '0 0 14px' }}>{tab} module — SIAMS RB Staff Operations. Live records from Neon Postgres appear here.</p>
          {pdfBtn('View PDF', { title: tab + ' Summary', docType: tab + ' PDF', refNo: tab.toUpperCase(), client: 'SIAMS RB ' + tab, status: 'Summary', created: new Date().toLocaleString('en-GB'), section: tab, problem: tab + ' module summary for SIAMS RB Engineering & Refrigeration, Lusaka, Zambia.' })}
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
    <div className="staffShell" style={{ position: 'relative', display: 'grid', gridTemplateColumns: '240px 1fr', minHeight: '100dvh', width: '100vw', maxWidth: '100%', height: '100dvh', margin: 0, borderRadius: 0, background: '#04070f' }}>
      <div className="staffWallpaper" aria-hidden="true" />
      {navOpen && <div className="staffBackdrop" onClick={() => setNavOpen(false)} aria-hidden="true" />}
      <aside className={'staffSidebar' + (navOpen ? ' open' : '')} style={{
        background: 'rgba(10, 16, 30, 0.65)',
        backdropFilter: 'blur(28px) saturate(185%)',
        WebkitBackdropFilter: 'blur(28px) saturate(185%)',
        borderRight: '1px solid rgba(255, 255, 255, 0.16)',
        padding: 24,
        display: 'flex',
        flexDirection: 'column'
      }}>
        <div className="staffBrand" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 26 }}>
          <div className="staffMarkCircle logoBadge" style={{
            width: 48, height: 48, borderRadius: '50%', padding: 0, overflow: 'hidden',
            background: '#ffffff', display: 'grid', placeItems: 'center', flexShrink: 0
          }}>
            <img src={SIAMS_LOGO} alt="SIAMS RB" style={{ width: '112%', height: '112%', objectFit: 'cover', borderRadius: '50%', display: 'block', flexShrink: 0 }} />
          </div>
          <div>
            <b style={{ fontSize: 15, color: '#ffffff' }}>SIAMS RB</b>
            <div style={{ fontSize: 11, color: '#dbeafe' }}>Engineering &amp; Refrigeration</div>
          </div>
        </div>
        <div className="staffNav" style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
          {nav.map(item => (
            <button key={item.name} onClick={() => { setTab(item.name); setNavOpen(false); }} style={{
              width: '100%', display: 'flex', alignItems: 'center', gap: 10,
              padding: 10, borderRadius: 12,
              background: tab === item.name ? 'rgba(45, 109, 170, 0.35)' : 'rgba(255, 255, 255, 0.04)',
              border: tab === item.name ? '1px solid rgba(255, 255, 255, 0.28)' : '1px solid transparent',
              color: '#ffffff',
              font: '500 14px IBM Plex Sans, Arial, sans-serif',
              cursor: 'pointer', textAlign: 'left'
            }}>
              {item.icon} {item.name}
            </button>
          ))}
        </div>
        <div style={{ marginTop: 'auto', paddingTop: 20, borderTop: '1px solid rgba(255,255,255,0.16)' }}>
          <button onClick={handleLogout} className="staffSignOut glassBtn glassBtnDanger" style={{
            width: '100%', fontSize: '13px', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(248, 113, 113, 0.32)', color: '#fca5a5', borderRadius: 14
          }}>
            <X size={16} /> Sign Out
          </button>
        </div>
      </aside>
      <main className="staffMain" style={{ padding: 32, overflowY: 'auto' }}>
        <header className="staffHeader" style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
          <button type="button" className="staffMenuBtn" aria-label="Open navigation menu" aria-expanded={navOpen} onClick={() => setNavOpen(v => !v)}>
            <Menu size={20} /> Menu
          </button>
          <div>
            <h1 style={{ margin: '0 0 4px', fontSize: 20, color: '#ffffff' }}>{tab}</h1>
            <p style={{ color: '#dbeafe', margin: 0, fontSize: 13 }}>SIAMS RB Staff Operations Dashboard</p>
          </div>
          <div className="headerActionGroup staffActions">
            <button type="button" className="iconBtn notifBellBtn" aria-label={unreadCount > 0 ? 'Notifications, ' + unreadCount + ' unread' : 'Notifications'} aria-haspopup="true" aria-expanded={notifOpen} onClick={(e) => { e.stopPropagation(); setNotifOpen(v => !v); }} style={{ borderRadius: 10, padding: 10, background: 'rgba(255,255,255,0.10)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.24)', cursor: 'pointer', position: 'relative', overflow: 'visible' }}>
              <Bell size={18} />
              {unreadCount > 0 && <span className="badge notifUnreadPill">{unreadCount}</span>}
            </button>
            <button type="button" className="primaryBtn" onClick={() => { setNotifOpen(false); setModal(true); }} style={{ background: 'linear-gradient(135deg, #2d6daa 0%, #1a4d7a 100%)', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', font: '600 13px IBM Plex Sans, Arial, sans-serif', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Plus size={18} /> New record
            </button>
          </div>
        </header>
        {notifOpen && (<>
          <div className="notifBackdrop" aria-hidden="true" onClick={() => setNotifOpen(false)} />
          <div className="notifPanel" role="dialog" aria-label="Notifications">
            <div className="notifHeadIos">
              <div className="notifHeadLeft">
                <h2>Notifications</h2>
                {unreadCount > 0 && <span className="notifUnreadCount" aria-label={unreadCount + ' unread'}>{unreadCount}</span>}
              </div>
              <div className="notifHeadRight">
                <button type="button" className="notifIconBtnIos" disabled={pushBusy} onClick={enablePushAlerts} aria-label="Enable / Refresh Device Alerts" title="Enable / Refresh Device Alerts">{pushBusy ? '…' : '🔔'}<span>Device Alerts</span>{pushStatus === 'subscribed' ? ' ✓' : ''}</button>
                {pushStatus === 'subscribed' && (<button type="button" className="notifIconBtnIos notifTestBtnIos" disabled={pushBusy} onClick={sendTestPush} aria-label="Send Test Alert" title="Send Test Alert">📲</button>)}
                <button type="button" className="notifCloseBtn notifIconBtnIos" aria-label="Close notifications" onClick={() => setNotifOpen(false)}><X size={16} /></button>
              </div>
            </div>
            {pushMsg && <div role="status" className="notifPushMsg" style={{ color: pushStatus === 'subscribed' ? '#86efac' : '#fecaca' }}>{pushMsg}</div>}
            <div className="notifListIos">
            {notifications.length === 0 ? (
              <div className="notifEmptyIos"><b>All caught up</b><span>No new notifications right now.</span></div>
            ) : notifications.map(n => (
              <button key={n.id} type="button" className="notifCardIos" style={{ opacity: notifRead.includes(n.id) ? 0.55 : 1 }} onClick={() => openNotification(n.id)} aria-label={'Open notification ' + n.title}>
                <span className={'notifDotIos ' + (n.kind.includes('SLA') ? 'dotAmber' : n.kind.includes('Contract') ? 'dotOrange' : n.kind.includes('invoice') ? 'dotBlue' : 'dotTeal')} />
                <span className="notifCardText">
                  <span className="notifCardLine1"><span className="notifCardTitle">{n.title}</span><span className="notifCardTime">{relTime(n._ts)}</span></span>
                  <span className="notifCardPreview">{n.detail || n.problem}</span>
                </span>
              </button>
            ))}
            </div>
            <div className="notifFooterIos">
              <button type="button" className="glassBtn glassBtnOutline notifFootBtnIos" onClick={markAllRead}>Mark all read</button>
              <button type="button" className="glassBtn glassBtnPrimary notifFootBtnIos" onClick={() => { setNotifCenterOpen(true); setNotifOpen(false); setSelectedNotifId(notifications[0]?.id || null); }}>View All Details →</button>
            </div>
          </div>
        </>)}
        {notifCenterOpen && (
          <div className="notifCenter" role="dialog" aria-label="Notifications Center">
            <div className="notifCenterInner">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'nowrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <img src={SIAMS_LOGO} alt="SIAMS RB" style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', background: '#ffffff' }} />
                  <div style={{ minWidth: 0 }}>
                    <h2 style={{ margin: 0, fontSize: 20, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>Notifications Center</h2>
                    <p style={{ margin: '4px 0 0', color: '#dbeafe', fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{unreadCount} unread · click a notification to inspect it</p>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 'none' }}>
                  <button type="button" className="glassBtn glassBtnOutline" onClick={markAllRead} style={{ fontSize: 13, padding: '8px 14px', cursor: 'pointer', whiteSpace: 'nowrap' }}>Mark all read</button>
                  <button type="button" className="notifCloseBtn glassBtn glassBtnOutline" aria-label="Close notifications center" onClick={() => setNotifCenterOpen(false)} style={{ fontSize: 13, padding: '8px 12px' }}><X size={16} /></button>
                </div>
              </div>
              <div className="notifCenterGrid">
                <div className="notifCenterList">
                  {notifications.length === 0 ? <div className="notifItem"><b style={{ color: '#ffffff' }}>All caught up</b><div style={{ color: '#dbeafe', fontSize: 12, marginTop: 4 }}>No notifications right now.</div></div> : notifications.map(n => (
                    <button key={n.id} type="button" className={'notifCenterItem' + (selectedNotif && selectedNotif.id === n.id ? ' selected' : '')} style={{ opacity: notifRead.includes(n.id) ? 0.65 : 1 }} onClick={() => { setSelectedNotifId(n.id); markOneRead(n.id); }}>
                      <span style={{ display: 'block', fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', color: notifRead.includes(n.id) ? '#93c5fd' : '#fca5a5', fontWeight: 700 }}>{n.kind}{!notifRead.includes(n.id) ? ' · unread' : ' · read'}</span>
                      <span style={{ display: 'block', color: '#ffffff', fontWeight: 600, fontSize: 14, marginTop: 4 }}>{n.title}</span>
                      <span className="clamp2" style={{ display: 'block', color: '#dbeafe', fontSize: 12, marginTop: 2 }}>{n.detail}</span>
                    </button>
                  ))}
                </div>
                <div className="notifCenterDetail">
                  {selectedNotif ? (<>
                    <div style={{ fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: '#7dd3fc', fontWeight: 700 }}>{selectedNotif.kind}</div>
                    <h3 style={{ margin: '8px 0 12px', color: '#ffffff', fontSize: 18 }}>{selectedNotif.title}</h3>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                      <tbody>
                        <tr><td style={{ padding: '10px 8px', color: '#dbeafe', width: 170 }}>Work Order / Reference</td><td style={{ padding: '10px 8px', color: '#ffffff' }}>{selectedNotif.refNo}</td></tr>
                        <tr><td style={{ padding: '10px 8px', color: '#dbeafe' }}>Client / Prospect</td><td style={{ padding: '10px 8px', color: '#ffffff' }}>{selectedNotif.client}</td></tr>
                        <tr><td style={{ padding: '10px 8px', color: '#dbeafe' }}>Status</td><td style={{ padding: '10px 8px', color: '#ffffff' }}>{selectedNotif.status}</td></tr>
                        <tr><td style={{ padding: '10px 8px', color: '#dbeafe' }}>Timestamp</td><td style={{ padding: '10px 8px', color: '#ffffff' }}>{selectedNotif.created}</td></tr>
                        <tr><td style={{ padding: '10px 8px', color: '#dbeafe' }}>Section</td><td style={{ padding: '10px 8px', color: '#ffffff' }}>{selectedNotif.tab}</td></tr>
                        <tr><td style={{ padding: '10px 8px', color: '#dbeafe', verticalAlign: 'top' }}>Problem / Description</td><td style={{ padding: '10px 8px', color: '#ffffff' }}><ClampedText text={selectedNotif.problem} /></td></tr>
                      </tbody>
                    </table>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
                      <button type="button" className="glassBtn glassBtnPrimary" onClick={() => { setTab(selectedNotif.tab); setNotifCenterOpen(false); }} style={{ padding: '10px 16px', cursor: 'pointer' }}>Open {selectedNotif.tab} tab</button>
                      {notifRead.includes(selectedNotif.id) ? (
                        <button type="button" className="glassBtn glassBtnPrimary" onClick={() => toggleOneRead(selectedNotif.id)} style={{ padding: '10px 16px', cursor: 'pointer' }}>Read ✓</button>
                      ) : (
                        <button type="button" className="glassBtn glassBtnOutline" onClick={() => toggleOneRead(selectedNotif.id)} style={{ padding: '10px 16px', cursor: 'pointer' }}>Mark read</button>
                      )}
                      <button type="button" className="glassBtn glassBtnOutline" onClick={() => exportNotifPdf(selectedNotif)} style={{ padding: '10px 16px', cursor: 'pointer' }}>View PDF</button>
                    </div>
                  </>) : <p style={{ color: '#dbeafe' }}>Select a notification.</p>}
                </div>
              </div>
            </div>
          </div>
        )}
        {toast && (
          <div className={'sfToast ' + (toast.kind === 'error' ? 'sfToastError' : 'sfToastOk')} role={toast.kind === 'error' ? 'alert' : 'status'}>
            <span className="sfToastMsg">{toast.msg}</span>
            {toast.pdfFn && <button type="button" className="sfToastPdf" onClick={() => { toast.pdfFn(); }}>View PDF</button>}
            <button type="button" className="sfToastClose" aria-label="Dismiss" onClick={() => setToast(null)}><X size={15} /></button>
          </div>
        )}
        {tabContent}
        {modal && (
          <div className="glass" style={{
            position: 'fixed', inset: 0, zIndex: 50,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(8, 29, 50, 0.30)'
          }} onMouseDown={() => setModal(false)}>
            <div className="glass staffModalCard" style={{ padding: 32, borderRadius: 22, maxWidth: 450, width: '90%', background: 'linear-gradient(145deg, rgba(255,255,255,0.12) 0%, rgba(8,14,26,0.72) 100%)', backdropFilter: 'blur(26px) saturate(185%)', WebkitBackdropFilter: 'blur(26px) saturate(185%)', border: '1px solid rgba(255,255,255,0.24)', color: '#ffffff' }} onMouseDown={e => e.stopPropagation()}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
                <h2 style={{ margin: 0, fontSize: 20, color: '#ffffff' }}>Add a new customer job</h2>
                <button onClick={() => setModal(false)} className="glassBtn glassBtnOutline" style={{ fontSize: '13px', padding: '6px 12px', minWidth: 36, minHeight: 36 }}><X size={16} /></button>
              </div>
              <p style={{ color: '#dbeafe', margin: '0 0 20px' }}>Quick entry — production records feed the live Neon-backed workflows.</p>
              {newRecMsg && <div role="alert" className={'wfBanner ' + (newRecMsg.startsWith('✓') ? 'wfBannerOk' : 'wfBannerErr')} style={{ marginBottom: 14 }}>{newRecMsg}</div>}
              <div className="formGroup" style={{ marginBottom: 14 }}>
                <label className="glassLabel">Customer / company</label>
                <input className={'glassInput' + (newRecMissing.customer ? ' wfInputBad' : '')} placeholder="e.g. Acme Zambia Ltd" value={newRec.customer || ''} onChange={(e) => { setNewRec({ ...newRec, customer: e.target.value }); if (newRecMissing.customer) setNewRecMissing({ ...newRecMissing, customer: false }); }} />
              </div>
              <div className="formGroup" style={{ marginBottom: 14 }}>
                <label className="glassLabel">Record type</label>
                <select className="glassSelect" value={newRec.type || 'Quotation'} onChange={(e) => setNewRec({ ...newRec, type: e.target.value })}><option>Quotation</option><option>Service / maintenance</option><option>Installation</option></select>
              </div>
              <div className="formGroup">
                <label className="glassLabel">Job or equipment</label>
                <textarea className={'glassInput' + (newRecMissing.job ? ' wfInputBad' : '')} placeholder="Briefly describe the job or equipment" style={{ minHeight: 80 }} value={newRec.job || ''} onChange={(e) => { setNewRec({ ...newRec, job: e.target.value }); if (newRecMissing.job) setNewRecMissing({ ...newRecMissing, job: false }); }} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                <button onClick={() => { setModal(false); setNewRecMsg(''); setNewRecMissing({}); }} className="glassBtn glassBtnOutline" style={{ padding: '8px 16px' }}>Cancel</button>
                <button disabled={newRecBusy} onClick={() => {
                  const miss: Record<string, boolean> = {};
                  if (!String(newRec.customer || '').trim()) miss.customer = true;
                  if (!String(newRec.job || '').trim()) miss.job = true;
                  setNewRecMissing(miss);
                  if (miss.customer || miss.job) { const m = 'Please fill in ' + [miss.customer ? 'Customer / company' : '', miss.job ? 'Job or equipment' : ''].filter(Boolean).join(' and ') + ' before saving.'; setNewRecMsg(m); showToast('error', m); return; }
                  setNewRecBusy(true); setNewRecMsg('Saving Record...');
                  setTimeout(() => { setNewRecBusy(false); const m = '✓ Record saved — ' + String(newRec.customer).trim() + ' (' + newRec.type + ')'; setNewRecMsg(m); showToast('success', m); setModal(false); setNewRec({ customer: '', type: 'Quotation', job: '' }); }, 450);
                }} className="glassBtn glassBtnPrimary" style={{ padding: '8px 18px', opacity: newRecBusy ? 0.6 : 1 }}>{newRecBusy ? 'Saving Record...' : 'Save demo record'}</button>
              </div>
            </div>
          </div>
        )}
{invoiceEditor && (
        <div className="wfOverlay" role="dialog" aria-label="Invoice Editor">
          <div className="wfModal">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <h2 style={{ margin: '0 0 4px', color: '#ffffff', fontSize: 20 }}>Invoice Editor — {invoiceEditor.invoice_number || 'Draft'}</h2>
                <p style={{ margin: 0, color: '#dbeafe', fontSize: 13 }}>Work Order {invoiceEditor.wo_number || '—'} · Status: {invoiceEditor.status || 'Draft'}</p>
              </div>
              <button type="button" className="glassBtn glassBtnOutline" onClick={() => setInvoiceEditor(null)} style={{ minWidth: 44, minHeight: 44, cursor: 'pointer' }} aria-label="Close invoice editor"><X size={18} /></button>
            </div>
            {invMsg && <div role="alert" className={'wfBanner ' + (/failed|Please/i.test(invMsg) && !invMsg.startsWith('✓') ? 'wfBannerErr' : 'wfBannerOk')}>{invMsg}</div>}
            <div className="wfGrid">
              <label>Client / Company<input className={'wfInput' + (invMissing.customer_name ? ' wfInputBad' : '')} value={invoiceEditor.customer_name || ''} onChange={(e) => { setInvoiceEditor({ ...invoiceEditor, customer_name: e.target.value }); if (invMissing.customer_name) setInvMissing({ ...invMissing, customer_name: false }); }} /></label>
              <label>Contact (phone / email)<input className="wfInput" value={invoiceEditor.customer_contact || ''} onChange={(e) => setInvoiceEditor({ ...invoiceEditor, customer_contact: e.target.value })} placeholder="+260… or email" /></label>
              <label>Site<input className="wfInput" value={invoiceEditor.site || ''} onChange={(e) => setInvoiceEditor({ ...invoiceEditor, site: e.target.value })} /></label>
              <label>Work Order<input className="wfInput" value={invoiceEditor.wo_number || ''} readOnly /></label>
            </div>
            <label style={{ display: 'block', marginTop: 10 }}>Notes<textarea className="wfInput" rows={2} value={invoiceEditor.notes || ''} onChange={(e) => setInvoiceEditor({ ...invoiceEditor, notes: e.target.value })} /></label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }} aria-label="Invoice status">
              {['Draft', 'Sent', 'Pending Payment', 'Paid'].map((st: string) => (
                <button key={st} type="button" onClick={() => setInvoiceEditor({ ...invoiceEditor, status: st })} className={'wfPill' + ((invoiceEditor.status || 'Draft') === st ? ' active' : '')}>{st}</button>
              ))}
            </div>
            <h3 style={{ color: '#fff', margin: '18px 0 8px', fontSize: 15 }}>Line items (from Services &amp; Products catalog)</h3>
            <div className="tableScroll">
              <table className="dataTable wfTable">
                <thead><tr><th>Description</th><th>Qty</th><th>Unit Price (K)</th><th>Line Total</th><th></th></tr></thead>
                <tbody>
                  {invItems.length === 0 && <tr><td colSpan={5} style={{ color: invMissing.items ? '#fca5a5' : '#dbeafe', fontWeight: invMissing.items ? 700 : 400 }}>No line items yet — add from the catalog below.</td></tr>}
                  {invItems.map((it: any, idx: number) => (
                    <tr key={idx}>
                      <td><input className="wfInput" value={it.description || ''} onChange={(e) => setInvItems(invItems.map((x: any, i: number) => i === idx ? { ...x, description: e.target.value } : x))} /></td>
                      <td><input className="wfInput" type="number" min="1" step="1" value={it.quantity || 1} onChange={(e) => setInvItems(invItems.map((x: any, i: number) => i === idx ? { ...x, quantity: Number(e.target.value || 1) } : x))} /></td>
                      <td><input className="wfInput" type="number" min="0" step="0.01" value={it.unit_price || 0} onChange={(e) => setInvItems(invItems.map((x: any, i: number) => i === idx ? { ...x, unit_price: Number(e.target.value || 0) } : x))} /></td>
                      <td>{fmtK(Number(it.quantity || 1) * Number(it.unit_price || 0))}</td>
                      <td><button type="button" className="glassBtn glassBtnOutline" style={{ padding: '6px 12px', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => setInvItems(invItems.filter((_: any, i: number) => i !== idx))}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', marginTop: 12 }}>
              <label style={{ flex: '1 1 280px' }}>Add from catalog
                <select className="wfInput" value={invPick} onChange={(e) => setInvPick(e.target.value)}>
                  <option value="">Select a service / product…</option>
                  {(live.catalog || []).map((c: any) => <option key={c.id} value={c.id}>{c.category} — {c.name} · {fmtK(c.unit_price)} / {c.unit}</option>)}
                </select>
              </label>
              <button type="button" className="glassBtn glassBtnOutline" style={{ cursor: 'pointer' }} onClick={() => { const c = (live.catalog || []).find((x: any) => x.id === invPick); if (!c) return; setInvItems([...invItems, { catalog_item_id: c.id, description: c.name, category: c.category, unit: c.unit || 'each', quantity: 1, unit_price: Number(c.unit_price || 0) }]); setInvPick(''); }}>Add Item</button>
            </div>
            <div className="wfTotals">
              <span>Subtotal: <b>{fmtK(calcItemsTotals(invItems).subtotal)}</b></span>
              <span>VAT (16%): <b>{fmtK(calcItemsTotals(invItems).vat)}</b></span>
              <span>Total: <b>{fmtK(calcItemsTotals(invItems).total)}</b></span>
            </div>
            <div className="wfActions">
              <button type="button" className="primaryBtn" disabled={invBusy} onClick={() => saveInvoice()} style={{ background: 'linear-gradient(135deg,#2d6daa,#24a5a0)', color: '#fff', border: 'none', borderRadius: 12, padding: '10px 18px', cursor: 'pointer', opacity: invBusy ? 0.6 : 1 }}>{invBusy ? 'Saving Invoice...' : 'Save Invoice'}</button>
              <button type="button" className="glassBtn glassBtnOutline" style={{ cursor: 'pointer' }} onClick={() => invoicePdf(invoiceEditor, invItems)}>View PDF</button>
              <button type="button" className="glassBtn glassBtnOutline" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }} onClick={() => sendInvoiceWhatsApp(invoiceEditor, invItems)}><WhatsAppIcon size={16} style={{ color: '#25D366' }} /> Send via WhatsApp</button>
              <button type="button" className="glassBtn glassBtnOutline" style={{ cursor: 'pointer' }} onClick={() => sendInvoiceEmail(invoiceEditor, invItems)}>Send via Email</button>
            </div>
          </div>
        </div>
      )}
      {quoteDraft && (
        <div className="wfOverlay" role="dialog" aria-label="Quotation Builder">
          <div className="wfModal">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <h2 style={{ margin: '0 0 4px', color: '#ffffff', fontSize: 20 }}>Create Quotation — {quoteDraft.customer}</h2>
                <p style={{ margin: 0, color: '#dbeafe', fontSize: 13 }}>Catalog-powered builder pre-filled from the enquiry.</p>
              </div>
              <button type="button" className="glassBtn glassBtnOutline" onClick={() => setQuoteDraft(null)} style={{ minWidth: 44, minHeight: 44, cursor: 'pointer' }} aria-label="Close quotation builder"><X size={18} /></button>
            </div>
            {quoteMsg && <div role="alert" className={'wfBanner ' + (/failed|Please/i.test(quoteMsg) && !quoteMsg.startsWith('✓') ? 'wfBannerErr' : 'wfBannerOk')}>{quoteMsg}</div>}
            <div className="wfGrid">
              <label>Prospect / Client<input className={'wfInput' + (quoteMissing.customer ? ' wfInputBad' : '')} value={quoteDraft.customer || ''} onChange={(e) => { setQuoteDraft({ ...quoteDraft, customer: e.target.value }); if (quoteMissing.customer) setQuoteMissing({ ...quoteMissing, customer: false }); }} /></label>
              <label>Contact<input className="wfInput" value={quoteDraft.contact || ''} onChange={(e) => setQuoteDraft({ ...quoteDraft, contact: e.target.value })} /></label>
              <label>Site<input className="wfInput" value={quoteDraft.site || ''} onChange={(e) => setQuoteDraft({ ...quoteDraft, site: e.target.value })} /></label>
              <label>Work Order<input className="wfInput" value={quoteDraft.wo_number || ''} onChange={(e) => setQuoteDraft({ ...quoteDraft, wo_number: e.target.value })} /></label>
            </div>
            <label style={{ display: 'block', marginTop: 10 }}>Problem / Job description<textarea className={'wfInput' + (quoteMissing.job ? ' wfInputBad' : '')} rows={3} value={quoteDraft.job || ''} onChange={(e) => { setQuoteDraft({ ...quoteDraft, job: e.target.value }); if (quoteMissing.job) setQuoteMissing({ ...quoteMissing, job: false }); }} /></label>
            <div className="tableScroll" style={{ marginTop: 14 }}>
              <table className="dataTable wfTable">
                <thead><tr><th>Description</th><th>Qty</th><th>Unit Price (K)</th><th>Line Total</th><th></th></tr></thead>
                <tbody>
                  {quoteItems.length === 0 && <tr><td colSpan={5} style={{ color: quoteMissing.items ? '#fca5a5' : '#dbeafe', fontWeight: quoteMissing.items ? 700 : 400 }}>No line items yet — add from the catalog below.</td></tr>}
                  {quoteItems.map((it: any, idx: number) => (
                    <tr key={idx}>
                      <td><input className="wfInput" value={it.description || ''} onChange={(e) => setQuoteItems(quoteItems.map((x: any, i: number) => i === idx ? { ...x, description: e.target.value } : x))} /></td>
                      <td><input className="wfInput" type="number" min="1" step="1" value={it.quantity || 1} onChange={(e) => setQuoteItems(quoteItems.map((x: any, i: number) => i === idx ? { ...x, quantity: Number(e.target.value || 1) } : x))} /></td>
                      <td><input className="wfInput" type="number" min="0" step="0.01" value={it.unit_price || 0} onChange={(e) => setQuoteItems(quoteItems.map((x: any, i: number) => i === idx ? { ...x, unit_price: Number(e.target.value || 0) } : x))} /></td>
                      <td>{fmtK(Number(it.quantity || 1) * Number(it.unit_price || 0))}</td>
                      <td><button type="button" className="glassBtn glassBtnOutline" style={{ padding: '6px 12px', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => setQuoteItems(quoteItems.filter((_: any, i: number) => i !== idx))}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', marginTop: 12 }}>
              <label style={{ flex: '1 1 280px' }}>Add from catalog
                <select className="wfInput" value={quotePick} onChange={(e) => setQuotePick(e.target.value)}>
                  <option value="">Select a service / product…</option>
                  {(live.catalog || []).map((c: any) => <option key={c.id} value={c.id}>{c.category} — {c.name} · {fmtK(c.unit_price)} / {c.unit}</option>)}
                </select>
              </label>
              <button type="button" className="glassBtn glassBtnOutline" style={{ cursor: 'pointer' }} onClick={() => { const c = (live.catalog || []).find((x: any) => x.id === quotePick); if (!c) return; setQuoteItems([...quoteItems, { catalog_item_id: c.id, description: c.name, category: c.category, unit: c.unit || 'each', quantity: 1, unit_price: Number(c.unit_price || 0) }]); setQuotePick(''); }}>Add Item</button>
            </div>
            <div className="wfTotals">
              <span>Subtotal: <b>{fmtK(calcItemsTotals(quoteItems).subtotal)}</b></span>
              <span>VAT (16%): <b>{fmtK(calcItemsTotals(quoteItems).vat)}</b></span>
              <span>Total: <b>{fmtK(calcItemsTotals(quoteItems).total)}</b></span>
            </div>
            <div className="wfActions">
              <button type="button" className="primaryBtn" disabled={quoteBusy} onClick={saveQuote} style={{ background: 'linear-gradient(135deg,#2d6daa,#24a5a0)', color: '#fff', border: 'none', borderRadius: 12, padding: '10px 18px', cursor: 'pointer', opacity: quoteBusy ? 0.6 : 1 }}>{quoteBusy ? 'Creating Quotation...' : 'Create Quotation'}</button>
              <button type="button" className="glassBtn glassBtnOutline" style={{ cursor: 'pointer' }} onClick={() => exportQuotePdf(savedQuote || { ...quoteDraft, job: quoteDraft.job }, quoteItems)}>View PDF</button>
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
// Normalize only for route STATE — window.location.pathname is NEVER
// rewritten here, so /staff and /clients URLs stay bookmarkable by iOS.
function normalizeRoute(p: string): string {
  const base = p.length > 1 ? p.replace(/\/+$/, '') : p;
  if (base === '/staff' || base.startsWith('/staff/')) return '/staff';
  if (base === '/clients' || base.startsWith('/clients/')) return '/clients';
  return '/';
}

export default function App() {
  const [route, setRoute] = useState<string>(() => normalizeRoute(window.location.pathname));

  useEffect(() => {
    const onPop = () => {
      const n = normalizeRoute(window.location.pathname);
      try {
        if (n === '/staff' || n === '/clients') localStorage.setItem('siams_installed_portal', n);
      } catch {}
      setRoute(n);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  function navigateTo(path: string) {
    window.history.pushState({}, '', path);
    const n = normalizeRoute(path);
    try {
      if (n === '/staff' || n === '/clients') localStorage.setItem('siams_installed_portal', n);
    } catch {}
    setRoute(n);
  }

  // Strictly isolated — no cross-route links, no shared navigation
  if (route === '/clients') return <ClientsPage />;
  if (route === '/staff') return <StaffPage />;
  return <PublicPage />;
}
