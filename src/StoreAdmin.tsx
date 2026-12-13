import './admin.css';
import {StoreThemeEditor} from './StoreThemeEditor';
import {useEffect,useRef,useState} from 'react';
import {checkAdminAccess} from './admin-access';
import {authErrorMessage} from './auth-errors';
import {AccountControls,StaffControls,corporateAuth} from './AccountControls';
import {storeRequest,setStoreToken,themeUpload} from './store-api';
import {importProducts,inspectTheme,ProductDraft} from './store-import';
import {Product,OrderRequest,ShopOrder} from './commerce';
import {Inventory} from './Inventory';
import {InventoryWorkspace,AuditEvents} from './InventoryWorkspace';
import {AdminShell} from './AdminShell';
import {AdminOverview,OperationsInsights,CustomerRequests,FeatureReadiness,RolePermissions} from './AdminOverview';
import {AdminRoute,AdminSection,AdminTask,adminHash,parseAdminRoute} from './admin-navigation';
import {PUBLIC_STORE_URL} from './admin-links';
import {Orders} from './Orders';
import {EnquiryQueue} from './EnquiryQueue';
import {ShopOrders} from './ShopOrders';
async function loadCatalogue(){
 const catalogue:Product[]=[];
 const pageSize=500;
 for(let offset=0;;offset+=pageSize){
  const page=await storeRequest('/rest/v1/corporate_products?select=*&order=title,sku&limit='+pageSize+'&offset='+offset);
  if(!Array.isArray(page))throw new Error('Unable to load the catalogue.');
  catalogue.push(...page);
  if(page.length<pageSize)return catalogue;
 }
}
export function StoreAdmin(){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[admin,setAdmin]=useState(false),[owner,setOwner]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [rows,setRows]=useState<Product[]>([]),[orders,setOrders]=useState<OrderRequest[]>([]),[route,setRoute]=useState<AdminRoute>({section:'dashboard'});
 const {section:tab,task}=route;
 const [shopOrders,setShopOrders]=useState<ShopOrder[]>([]);
 const [sessionUser,setSessionUser]=useState(''),[accessRevision,setAccessRevision]=useState(0),[checking,setChecking]=useState(false),[dataLoading,setDataLoading]=useState(false),[dataError,setDataError]=useState(''),[hasData,setHasData]=useState(false),[navLocked,setNavLocked]=useState(false);
 const submitGuard=useRef(false),heading=useRef<HTMLHeadingElement>(null),loadVersion=useRef(0);
 const load=async()=>{const version=++loadVersion.current;setDataLoading(true);setDataError('');try{const [products,requests,shopSales]=await Promise.all([loadCatalogue(),storeRequest('/rest/v1/corporate_orders?select=*&order=created_at.desc&limit=100'),storeRequest('/rest/v1/rpc/corporate_list_shop_orders',{method:'POST',body:JSON.stringify({p_limit:100})})]);if(!Array.isArray(products)||!Array.isArray(requests)||!Array.isArray(shopSales))throw new Error('Unable to load the dashboard.');if(version===loadVersion.current){setRows(products);setOrders(requests);setShopOrders(shopSales);setHasData(true);}}catch(error){if(version===loadVersion.current){setRows([]);setOrders([]);setShopOrders([]);setHasData(false);setDataError(error instanceof Error?error.message:'Dashboard data could not be loaded.');}throw error;}finally{if(version===loadVersion.current)setDataLoading(false);}};
 useEffect(()=>{let alive=true;void corporateAuth.auth.getSession().then(({data,error})=>{if(!alive)return;if(error)setMessage(authErrorMessage(error,'login'));setStoreToken(data.session?.access_token||'');setSessionUser(data.session?.user.id||'');}).catch(()=>{if(alive)setMessage('Your session could not be checked. Try signing in below.');});const {data}=corporateAuth.auth.onAuthStateChange((_event,session)=>{if(alive){setStoreToken(session?.access_token||'');setSessionUser(session?.user.id||'');}});return()=>{alive=false;data.subscription.unsubscribe();loadVersion.current++;};},[]);
 useEffect(()=>{let alive=true;loadVersion.current++;setAdmin(false);setOwner(false);setRows([]);setOrders([]);setShopOrders([]);setDataError('');setDataLoading(false);setHasData(false);setChecking(Boolean(sessionUser));if(!sessionUser)return;
 setMessage('Signed in. Checking store administrator access…');
 void checkAdminAccess(storeRequest).then(access=>{if(!alive)return;setOwner(access.owner);setAdmin(true);setRoute(parseAdminRoute(window.location.hash,access.owner));setMessage('');setChecking(false);void load().catch(()=>{});}).catch(error=>{if(alive)setMessage(error instanceof Error?error.message:'Administrator access could not be checked. Retry below.');}).finally(()=>{if(alive)setChecking(false);});return()=>{alive=false;loadVersion.current++;};},[sessionUser,accessRevision]);
 useEffect(()=>{if(admin)heading.current?.focus();},[admin]);
 const navigate=(section:AdminSection,task?:AdminTask)=>{
  if(navLocked)return;
  const next={section,task};
  const hash=adminHash(next);
  if(window.location.hash!==hash)window.history.pushState(null,'',hash);
  setRoute(next);
  setMessage('');
 };
 useEffect(()=>{
  if(!admin)return;
  const sync=()=>{
   if(navLocked){window.history.replaceState(null,'',adminHash(route));return;}
   setRoute(parseAdminRoute(window.location.hash,owner));
  };
  window.addEventListener('popstate',sync);
  window.addEventListener('hashchange',sync);
  return()=>{window.removeEventListener('popstate',sync);window.removeEventListener('hashchange',sync);};
 },[admin,owner,navLocked,route]);
 useEffect(()=>{if(!navLocked)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[navLocked]);
 const login=async(e:React.FormEvent)=>{e.preventDefault();if(submitGuard.current)return;submitGuard.current=true;setBusy(true);setMessage('Contacting the account service…');try{const {data,error}=await corporateAuth.auth.signInWithPassword({email:email.trim(),password});if(error)throw new Error(authErrorMessage(error,'login'));if(!data.session)throw new Error('Sign-in did not return a session. Please retry.');setStoreToken(data.session.access_token);setSessionUser(data.session.user.id);setPassword('');}catch(error){setMessage(error instanceof Error?error.message:'Sign-in failed. Please retry.');}finally{submitGuard.current=false;setBusy(false);}};
 const logout=async()=>{setBusy(true);setMessage('Signing out…');try{const {error}=await corporateAuth.auth.signOut({scope:'local'});if(error)throw error;setStoreToken('');setSessionUser('');setMessage('Signed out.');}catch{setMessage('Sign-out could not be completed. Please retry.');}finally{setBusy(false);}};
 const refresh=async()=>{setBusy(true);setMessage('');try{const access=await checkAdminAccess(storeRequest);setOwner(access.owner);await load().catch(()=>{});}catch(error){setMessage(error instanceof Error?error.message:'Refresh failed.');setAdmin(false);}finally{setBusy(false);}};
 if(admin)return <AdminShell section={tab} owner={owner} locked={navLocked} onNavigate={navigate} toolbar={<><button className="button secondary" disabled={busy||dataLoading||navLocked} onClick={()=>void refresh()}>Refresh data</button><button className="button secondary" disabled={busy||navLocked} onClick={()=>void logout()}>Sign out</button></>}>
 {message&&<p className="admin-notice" role="status">{message}</p>}{dataLoading&&<p className="admin-notice" role="status">Loading store data…</p>}{dataError&&<p className="admin-notice is-error" role="alert">{dataError} Use Refresh data to retry.</p>}{navLocked&&<p className="admin-notice" role="status">Finish or retry the current stock adjustment before leaving this section.</p>}
 {tab==='online-store'&&<section className="store-panel">
  <h2>Storefront</h2>
  <div className="actions">
   <a className="button primary" href={PUBLIC_STORE_URL}>View online store</a>
   <a className="button secondary" href={new URL('/store-themes/',PUBLIC_STORE_URL).href}>Browse theme previews</a>
  </div>
  {owner && <StoreThemeEditor/>}
 </section>}
 {hasData&&<>{tab==='dashboard'&&<AdminOverview products={rows} orders={orders} shopOrders={shopOrders} onNavigate={navigate}/>}{(tab==='executive'||tab==='analytics'||tab==='finance')&&<OperationsInsights products={rows} orders={orders} finance={tab==='finance'}/>}{tab==='products'&&<Inventory key={task} initiallyPublished={task==='published'} products={rows} refresh={load} onLockChange={setNavLocked}/>}{(tab==='inventory'||tab==='stock-adjustments')&&<InventoryWorkspace key={task??tab} initiallyAttention={task==='stock-alerts'} products={rows} refresh={load} mode={tab} onLockChange={setNavLocked}/>}{tab==='orders'&&<>
  <div role="group" className="catalogue-views" aria-label="Order workspace">
   <button aria-pressed={!task} onClick={()=>navigate('orders')}>All shop orders</button>
   <button aria-pressed={task==='to-fulfil'} onClick={()=>navigate('orders','to-fulfil')}>To fulfil</button>
   <button aria-pressed={task==='requests'||task==='awaiting-review'} onClick={()=>navigate('orders','requests')}>Unpaid requests</button>
  </div>
  {task==='requests'||task==='awaiting-review'
   ? <Orders key={task} initiallyAll={task==='requests'} orders={orders} refresh={load}/>
   : <ShopOrders key={task} fulfilOnly={task==='to-fulfil'} orders={shopOrders} refresh={load}/>}
 </>}{tab==='customers'&&<CustomerRequests orders={orders}/>}</>}
 {tab==='enquiries'&&<EnquiryQueue userId={sessionUser}/>} {tab==='imports'&&<ImportTools refresh={load}/>} {tab==='staff'&&owner&&<StaffControls/>}{tab==='permissions'&&<RolePermissions owner={owner}/>} {tab==='audit'&&owner&&<AuditEvents/>}{tab==='roadmap'&&<FeatureReadiness/>}{tab==='settings'&&<><CheckoutReadiness/><section className="store-panel"><h2>Account settings</h2><p>Manage your administrator account and access below. Payment processing is implemented, while store-wide fulfilment, tax and email-template controls remain outside this dashboard.</p></section><AccountControls signedIn/></>}
 </AdminShell>;
 return <section id="main" tabIndex={-1} className="admin-login-page"><div className="admin-login-brand"><span className="label">TECH & GUARD</span><h1 ref={heading} tabIndex={-1}>Store administration</h1><p>Sign in with your approved owner or staff account.</p><a href={PUBLIC_STORE_URL} className="text-link">Back to Store</a></div>{message&&<p className="admin-notice" role="status" aria-live="polite">{message}</p>}{sessionUser?<section className="store-panel"><h2>{checking?'Checking administrator access…':'Store account signed in'}</h2><p>{checking?'Please wait while store permissions are checked.':'Retry access checking below, or sign out and use your approved email.'}</p><div className="actions"><button className="button primary" disabled={checking||busy} onClick={()=>setAccessRevision(v=>v+1)}>Retry administrator access</button><button className="button secondary" disabled={busy} onClick={()=>void logout()}>Sign out</button></div></section>:<form className="store-panel" onSubmit={login} onInvalid={()=>setMessage('Enter a valid email and your password in the Administrator sign in form.')} aria-busy={busy}><h2>Administrator sign in</h2><label>Email<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="button primary" disabled={busy}>{busy?'Signing in…':'Sign in to dashboard'}</button>{message&&<p role="status">{message}</p>}</form>}<AccountControls/></section>;
}
function CheckoutReadiness(){
 const [state,setState]=useState<'checking'|'ready'|'disabled'|'unavailable'>('checking');
 const [mode,setMode]=useState<'sandbox'|'live'|null>(null);
 useEffect(()=>{let alive=true;const controller=new AbortController();void storeRequest('/functions/v1/payfast-store-config',{method:'POST',body:'{}',signal:controller.signal}).then(value=>{
  if(!alive)return;
  if(!value||typeof value!=='object'||!('enabled' in value)||!('mode' in value)){setState('unavailable');return;}
  const config=value as {enabled:unknown;mode:unknown};
  setMode(config.mode==='live'?'live':'sandbox');setState(config.enabled===true?'ready':'disabled');
 }).catch(()=>{if(alive)setState('unavailable');});return()=>{alive=false;controller.abort();};},[]);
 const status=state==='checking'?'Checking secure checkout configuration…':state==='ready'?`Checkout is enabled in ${mode==='live'?'live':'sandbox'} mode.`:state==='unavailable'?'Configuration status could not be checked. Refresh this page to try again.':'Checkout is safely disabled until the owner completes the setup.';
 return <section className="store-panel" aria-labelledby="checkout-readiness-title"><h2 id="checkout-readiness-title">Online checkout readiness</h2><p role="status">{status}</p><p>The PayFast hosted checkout, payment verification and order queue are implemented. Merchant secrets stay in Supabase and are never shown here.</p>{state==='disabled'&&<><h3>Owner setup still required</h3><ol><li>Confirm the live products, prices and stock are ready to sell.</li><li>Approve and publish the terms, returns and delivery policies.</li><li>Confirm collection details and courier fees or coverage.</li><li>Configure the PayFast merchant secrets in Supabase; start in sandbox mode.</li><li>Complete the documented sandbox payment, cancellation and stock-conflict checks before enabling live payments.</li></ol></>}{state==='ready'&&<p>{mode==='sandbox'?'Finish the documented sandbox payment, cancellation and stock-conflict checks before switching to live payments.':'Live payments are enabled. Keep the product, fulfilment and refund processes current and review each paid order in the Orders workspace.'}</p>}<div className="actions"><a className="button secondary" href="https://supabase.com/dashboard/project/vthjdkwfvbfryofsmtdb/functions/secrets" target="_blank" rel="noopener noreferrer">Open Supabase function secrets</a><a className="text-link" href="https://github.com/TECHandGUARD/tech-and-guard-website/blob/main/docs/payfast-shop-setup.md" target="_blank" rel="noopener noreferrer">View the setup guide</a></div></section>;
}
function ImportTools({refresh}:{refresh:()=>Promise<void>}){
 const [draft,setDraft]=useState<ProductDraft[]>([]),[errors,setErrors]=useState<string[]>([]),[warnings,setWarnings]=useState<string[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const preview=async(file?:File)=>{setDraft([]);setErrors([]);setWarnings([]);if(!file)return;setBusy(true);try{if(file.size>5*1024*1024)throw new Error('CSV must be under 5 MB.');const result=importProducts(await file.text());setDraft(result.products);setErrors(result.errors);setWarnings(result.warnings);}catch(e){setErrors([e instanceof Error?e.message:'Invalid CSV.']);}finally{setBusy(false);}};
 const save=async()=>{setBusy(true);try{await storeRequest('/rest/v1/rpc/corporate_import_products',{method:'POST',body:JSON.stringify({items:draft})});setDraft([]);await refresh();setMessage('Products saved as drafts. Review them in Products & stock before publishing.');}catch(e){setMessage(e instanceof Error?e.message:'Import failed.');}finally{setBusy(false);}};
 const upload=async(file?:File)=>{if(!file)return;setBusy(true);try{const report=await inspectTheme(file);await themeUpload(file);setMessage(`Theme ZIP stored privately: ${report.files} files, ${report.liquid} Liquid templates, ${report.assets} assets. It is a design reference and has not been activated.`);}catch(e){setMessage(e instanceof Error?e.message:'Upload failed.');}finally{setBusy(false);}};
 return <section className="store-panel"><h3>Import product CSV</h3><p>Shopify variants and simple CSVs supported. Imports update matching SKUs, retain unlisted products and return imported products to draft.</p><label>CSV file (maximum 5 MB)<input type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>void preview(e.target.files?.[0])}/></label>{warnings.length>0&&<aside className="import-notes"><h4>Review before saving</h4><ul>{warnings.map(w=><li key={w}>{w}</li>)}</ul></aside>}{errors.map((e,i)=><p role="alert" key={i}>{e}</p>)}{draft.length>0&&<><p>{draft.length} validated variants. Preview shows the first 100.</p><div className="store-table"><table><thead><tr><th>Product</th><th>SKU / variant</th><th>ZAR price</th><th>Stock</th></tr></thead><tbody>{draft.slice(0,100).map(p=><tr key={p.sku}><td>{p.title}</td><td>{p.sku}</td><td>R{(p.price_cents/100).toFixed(2)}</td><td>{p.stock??'Unknown'}</td></tr>)}</tbody></table></div><button className="button primary" disabled={busy||errors.length>0} onClick={()=>void save()}>Save products as drafts</button></>}<h3>Shopify theme reference</h3><p>ZIP files up to 20 MB are stored privately. Shopify templates are not executed or installed automatically.</p><label>Theme ZIP<input type="file" accept=".zip,application/zip" disabled={busy} onChange={e=>void upload(e.target.files?.[0])}/></label>{message&&<p role="status">{message}</p>}</section>;
}
