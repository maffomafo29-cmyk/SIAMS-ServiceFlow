import{useEffect,useMemo,useState}from'react';import{Activity,AirVent,Bell,CalendarClock,CheckCircle2,ChevronRight,ClipboardList,FileText,Gauge,LayoutDashboard,MessageSquareMore,PauseCircle,Plus,Search,Settings,Users,Wrench,X}from'lucide-react';
import{FrontDoorPortal,StaffEnquiryBoard}from'./Phase1Portal';
import{CatalogTab,QuoteFromEnquiry,InvoiceTab}from'./Phase2Portal';
type Quote={id:string,customer:string,job:string,value:number,sent:string,next:string,status:'Awaiting response'|'Follow-up due'|'Accepted'};
type Service={id:string,customer:string,equipment:string,site:string,due:string,status:'Due soon'|'Scheduled'|'Active'};
const quotes:Quote[]=[{id:'Q-1048',customer:'Kafue Foods Ltd',job:'Cold room compressor replacement',value:18400,sent:'18 Sep',next:'Today',status:'Follow-up due'},{id:'Q-1047',customer:'Manda Hill Offices',job:'6 × split AC preventive service',value:7200,sent:'20 Sep',next:'25 Sep',status:'Awaiting response'},{id:'Q-1046',customer:'Blue Ridge Lodge',job:'Refrigeration repair',value:4950,sent:'17 Sep',next:'—',status:'Accepted'},{id:'Q-1045',customer:'Prime Logistics',job:'Warehouse ventilation assessment',value:12600,sent:'16 Sep',next:'Today',status:'Follow-up due'}];
const services:Service[]=[{id:'SV-218',customer:'ABC Mining Services',equipment:'4 × 24,000 BTU Split AC',site:'Lusaka',due:'25 Sep 2026',status:'Due soon'},{id:'SV-219',customer:'FreshMart Zambia',equipment:'Cold room system',site:'Lusaka',due:'27 Sep 2026',status:'Scheduled'},{id:'SV-220',customer:'Greenfield School',equipment:'8 × Split AC units',site:'Chongwe',due:'30 Sep 2026',status:'Due soon'},{id:'SV-221',customer:'Delta Offices',equipment:'VRF HVAC system',site:'Lusaka',due:'05 Oct 2026',status:'Active'}];
const logs=[['Today, 09:15','Quotation follow-up queued','Kafue Foods Ltd','Waiting for messaging connection'],['Today, 08:00','Maintenance reminder prepared','ABC Mining Services','7-day service reminder'],['22 Sep, 16:42','Quotation marked accepted','Blue Ridge Lodge','Follow-up stopped automatically'],['22 Sep, 14:05','Next service scheduled','Delta Offices','Maintenance cycle created']];
function Badge({children}:{children:string}){return <span className={'badge '+children.toLowerCase().replaceAll(' ','-')}>{children}</span>}
export default function App(){
  const[loggedIn,setLoggedIn]=useState(false);
  const[tab,setTab]=useState('Overview');
  const[search,setSearch]=useState('');
  const[modal,setModal]=useState(false);
  const[companies,setCompanies]=useState<any>([]);
  const[branches,setBranches]=useState<any>([]);
  const[enquiries,setEnquiries]=useState<any>([]);
  useEffect(()=>{
    const t=localStorage.getItem('sfToken');
    if(t){setLoggedIn(true);}
  },[]);
  if(!loggedIn){return <FrontDoorPortal onLogin={()=>setLoggedIn(true)} />;}
  const filtered=useMemo(()=>quotes.filter(q=>(q.customer+q.job).toLowerCase().includes(search.toLowerCase())),[search]);
  const nav=[['Overview',LayoutDashboard],['Enquiries',MessageSquareMore],['Catalog',ClipboardList],['Quotations',FileText],['Invoices',Activity],['Customers',Users],['Equipment',AirVent],['Maintenance',Wrench],['Automation log',Activity]];
  let tabContent:any=null;
  if(tab==='Overview'){
    tabContent=(
      <>
        <section className="stats"><Stat icon={Users} label="Active customers" value="42" note="+4 this month"/><Stat icon={CalendarClock} label="Services due soon" value="7" note="Next 14 days"/><Stat icon={FileText} label="Open quotations" value="5" note="K 51,650 outstanding"/><Stat icon={MessageSquareMore} label="Follow-ups required" value="2" note="Action due today"/></section>
        <section className="grid"><div className="panel wide"><div className="panelhead"><div><h2>Quotation follow-ups</h2><p>Keep potential jobs from going quiet.</p></div><button onClick={()=>setTab('Quotations')}>View all <ChevronRight size={16}/></button></div><div className="search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search quotations…"/></div><div className="tablewrap"><table><thead><tr><th>Customer</th><th>Job</th><th>Value</th><th>Next action</th><th>Status</th></tr></thead><tbody>{filtered.map(q=><tr key={q.id}><td><b>{q.customer}</b><small>{q.id}</small></td><td>{q.job}</td><td>K {q.value.toLocaleString()}</td><td>{q.next}</td><td><Badge>{q.status}</Badge></td></tr>)}</tbody></table></div></div><div className="panel"><div className="panelhead"><div><h2>Maintenance queue</h2><p>Upcoming customer servicing.</p></div></div>{services.slice(0,3).map(s=><div className="service" key={s.id}><div className="cal"><b>{s.due.split(' ')[0]}</b><span>SEP</span></div><div><b>{s.customer}</b><span>{s.equipment}</span><small>{s.site}</small></div><Badge>{s.status}</Badge></div>)}<button className="outline" onClick={()=>setTab('Maintenance')}>Open maintenance schedule</button></div></section><section className="panel log"><div className="panelhead"><div><h2>Recent automation activity</h2><p>A clear record of what ServiceFlow has done.</p></div><span className="live"><i/> DEMO</span></div>{logs.map((l,i)=><div className="logrow" key={i}><CheckCircle2 size={18}/><span>{l[0]}</span><div><b>{l[1]}</b><small>{l[2]} · {l[3]}</small></div></div>)}</section>
      </>
    );
  }else if(tab==='Enquiries'){
    tabContent=<StaffEnquiryBoard contractCompanies={companies} contractBranches={branches} guestEnquiries={enquiries} setGuestEnquiries={setEnquiries}/>;
  }else if(tab==='Catalog'){
    tabContent=<CatalogTab/>;
  }else if(tab==='Quotations'){
    tabContent=<QuoteFromEnquiry enquiry={null} onClose={()=>{}}/>;
  }else if(tab==='Invoices'){
    tabContent=<InvoiceTab resolvedEnquiries={enquiries}/>;
  }else{
    tabContent=<Module tab={tab}/>;
  }
  return (
    <div className="shell">
      <aside>
        <div className="brand"><div className="mark">S</div><div><b>SIAMS</b><span>ServiceFlow</span></div></div>
        <div className="nav">{nav.map(([n,I]:any)=><button className={tab===n?'active':''} onClick={()=>setTab(n)} key={n}><I size={19}/>{n}</button>)}</div>
        <div className="sidecard"><Gauge/><b>Automation status</b><span>Demo mode</span><small>Workflows are simulated. No customer messages are being sent.</small></div>
        <button className="settings" onClick={()=>setTab('Overview')}>Dashboard</button>
      </aside>
      <main>
        <header><div><p className="eyebrow">OPERATIONS CONTROL CENTRE</p><h1>{tab}</h1><p className="muted">SIAMS ServiceFlow · Operations dashboard</p></div><div className="head-actions"><button className="icon"><Bell size={19}/><i/></button><button className="primary" onClick={()=>setModal(true)}><Plus size={18}/>New record</button></div></header>
        {tabContent}
      </main>
      {modal&&<div className="overlay" onMouseDown={()=>setModal(false)}><div className="modal" onMouseDown={e=>e.stopPropagation()}><button className="close" onClick={()=>setModal(false)}><X/></button><p className="eyebrow">SERVICEFLOW RECORD</p><h2>Add a new customer job</h2><p className="muted">Demo entry — production records will feed the automation workflows.</p><label>Customer / company<input placeholder="e.g. Acme Zambia Ltd"/></label><label>Record type<select><option>Quotation</option><option>Service / maintenance</option><option>Installation</option></select></label><label>Job or equipment<textarea placeholder="Briefly describe the job or equipment"/></label><div className="modalactions"><button className="outline" onClick={()=>setModal(false)}>Cancel</button><button className="primary" onClick={()=>setModal(false)}>Save demo record</button></div></div></div>}
    </div>
  );
}
function Stat({icon:I,label,value,note}:any){return <div><span className="statIcon"><I/></span><p>{label}</p><strong>{value}</strong><small>{note}</small></div>}
function Module({tab}:{tab:string}){const copy:any={'Customers':['Customer records','Centralise customer contacts, sites, equipment and service history.'],'Equipment':['Equipment register','Track installed and serviced AC, refrigeration and electrical equipment by customer and site.'],'Quotations':['Quotation pipeline','See every open quote, when it was sent and exactly when the next follow-up is due.'],'Maintenance':['Maintenance schedule','Automatically surface upcoming services so recurring work is never forgotten.'],'Automation log':['Automation log','Audit every reminder, follow-up and workflow action from one place.']};const icons:any={'Customers':Users,'Equipment':AirVent,'Quotations':ClipboardList,'Maintenance':CalendarClock,'Automation log':Activity};const I=icons[tab]||Wrench;return <section className="panel module"><div className="modulehero"><span><I/></span><div><p className="eyebrow">SIAMS SERVICEFLOW</p><h2>{copy[tab]?.[0]||tab}</h2><p>{copy[tab]?.[1]}</p></div></div><div className="workflow"><div><b>1</b><span>Record</span><small>Staff adds or updates the job</small></div><ChevronRight/><div><b>2</b><span>Track</span><small>ServiceFlow watches dates and status</small></div><ChevronRight/><div><b>3</b><span>Act</span><small>Reminder or follow-up becomes due</small></div><ChevronRight/><div><b>4</b><span>Close loop</span><small>Staff confirms outcome and next action</small></div></div><div className="notice"><PauseCircle/><div><b>Safe demo mode</b><p>No live SMS, WhatsApp messages or customer data are connected yet. Messaging will only be enabled after SIAMS approves the workflow.</p></div></div></section>}
