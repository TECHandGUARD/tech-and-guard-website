import {useEffect,useRef,useState} from 'react';
import type {Product} from './commerce';
import {storeRequest,StoreRejection} from './store-api';

import {salesChannels as channels} from './parcel-import';
import {TrackingDetails,CarrierField} from './DeliveryServices';
import {ParcelImport} from './ParcelImport';
type Parcel={id:string;channel:string;order_ref:string;supplier:string;parcel_ref:string;lines:{sku:string;quantity:number}[];status:string;carrier:string|null;tracking:string|null};
type Command={parcel_id:string;details:Record<string,unknown>};

export function DirectShipments({products}:{products:Product[]}){
 const [parcels,setParcels]=useState<Parcel[]>([]),[query,setQuery]=useState(''),[offset,setOffset]=useState(0),[revision,reload]=useState(0);
 const [editor,setEditor]=useState(''),[lineCount,setLineCount]=useState(1),[loading,setLoading]=useState(true);
 const [readError,setReadError]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [busy,setBusy]=useState(false),[retry,setRetry]=useState<Command|null>(null);
 const sending=useRef(false);
 useEffect(()=>{
  const c=new AbortController();
  setLoading(true);setReadError('');
  storeRequest('/rest/v1/rpc/corporate_direct_shipment_list',{method:'POST',signal:c.signal,body:JSON.stringify({page_offset:offset,order_reference:query})})
   .then(data=>{if(!c.signal.aborted)setParcels(data as Parcel[]);})
   .catch(e=>{if(!c.signal.aborted)setReadError(e.message);})
   .finally(()=>{if(!c.signal.aborted)setLoading(false);});
  return ()=>c.abort();
 },[offset,query,revision]);
 async function save(command:Command){
  if(sending.current)return;
  sending.current=true;setBusy(true);setError('');setMessage('');
  try{
   await storeRequest('/rest/v1/rpc/corporate_direct_shipment_save',{method:'POST',body:JSON.stringify(command)});
   setEditor('');setRetry(null);setLineCount(1);setMessage('Parcel saved.');setOffset(0);
   if(command.details.action==='open')setQuery(String(command.details.order_ref));
   reload(n=>n+1);
  }catch(e){setError(e instanceof Error?e.message:'Could not save parcel.');setRetry(e instanceof StoreRejection?null:command);}
  finally{sending.current=false;setBusy(false);}
 }
 const locked=busy||Boolean(retry);
 return <section className="store-panel" aria-labelledby="direct-title">
  <div className="admin-card-heading"><h2 id="direct-title">Direct supplier shipments</h2><button disabled={locked} onClick={()=>{setEditor(editor==='new'?'':'new');setLineCount(1);}}> {editor==='new'?'Hide parcel form':'New direct shipment'} </button></div>
  <p>Track parcels sent directly to customers. Record the sales channel manually. Warehouse and shop quantities stay the same.</p>
  <ParcelImport products={products} onSaved={()=>{setQuery('');setOffset(0);reload(n=>n+1);}}/>
  {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  {retry&&<button disabled={busy} onClick={()=>void save(retry)}>Retry parcel submission</button>}
  {editor==='new'&&<form className="product-editor" onSubmit={e=>{
   e.preventDefault();const data=new FormData(e.currentTarget);
   const lines=data.getAll('sku').map((sku,i)=>({sku,quantity:Number(data.getAll('quantity')[i])}));
   if(new Set(lines.map(l=>l.sku)).size!==lines.length){setError('Combine units for each SKU on one line.');return;}
   void save({parcel_id:crypto.randomUUID(),details:{action:'open',channel:data.get('channel'),order_ref:data.get('order_ref'),supplier:data.get('supplier'),parcel_ref:data.get('parcel_ref'),lines}});
  }}><fieldset disabled={locked}><legend>New customer parcel</legend><div className="form-row">
   <label>Sales channel<select name="channel">{channels.map(c=><option key={c}>{c}</option>)}</select></label>
   <label>Customer order reference<input name="order_ref" required maxLength={120}/></label>
   <label>Fulfilment supplier<input name="supplier" required list="direct-sources" maxLength={120}/></label>
   <datalist id="direct-sources">{['Syntech','CJ Dropshipping','Temu','SHEIN'].map(s=><option key={s}>{s}</option>)}</datalist>
   <label>Supplier parcel reference<input name="parcel_ref" required maxLength={120}/></label></div>
   {Array.from({length:lineCount},(_,i)=><div key={i} className="form-row"><label>Parcel SKU {i+1}<select name="sku" required defaultValue=""><option value="">Choose a product</option>{products.map(p=><option key={p.sku} value={p.sku}>{p.title} · {p.sku}</option>)}</select></label>
    <label>Units in line {i+1}<input type="number" required name="quantity" min={1} max={999999} defaultValue={1}/></label></div>)}
   <button type="button" disabled={lineCount>=Math.min(products.length,100)} onClick={()=>setLineCount(lineCount+1)}>Add parcel line</button>
   {lineCount>1&&<button type="button" onClick={()=>setLineCount(lineCount-1)}>Remove last line</button>}
   <button className="button primary">Save direct shipment</button></fieldset></form>}
  <form className="product-editor" key={query} onSubmit={e=>{e.preventDefault();setQuery(String(new FormData(e.currentTarget).get('search')).trim());setOffset(0);reload(n=>n+1);}}>
   <label>Find by exact customer order reference<input name="search" defaultValue={query} maxLength={120}/></label>
   <button>Find parcels</button>{query&&<button type="button" onClick={()=>{setQuery('');setOffset(0);}}>Show all parcels</button>}
  </form>
  {readError?<p role="alert">{readError} <button onClick={()=>reload(n=>n+1)}>Reload parcels</button></p>:loading?<p role="status">Loading parcels…</p>:<>
   {!parcels.length&&<p>No parcels found.</p>}
   {parcels.map(p=><article key={p.id} className="store-panel"><h3>{p.channel} · {p.order_ref}</h3>
    <p>{p.status} · {p.supplier} · {p.parcel_ref}</p><ul>{p.lines.map(l=><li key={l.sku}>{l.sku} × {l.quantity}</li>)}</ul>
    {p.tracking&&<TrackingDetails carrier={p.carrier??'Courier'} waybill={p.tracking}/>}
    {p.status==='Awaiting dispatch'&&<><button disabled={locked} onClick={()=>setEditor(p.id)}>Record dispatch</button> <button disabled={locked} onClick={()=>setEditor('cancel-'+p.id)}>Cancel parcel</button></>}
    {p.status==='Dispatched'&&<button disabled={locked} onClick={()=>setEditor('deliver-'+p.id)}>Mark delivered</button>}
    {editor===p.id&&<form className="product-editor" onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);void save({parcel_id:p.id,details:{action:'Dispatched',carrier:d.get('carrier'),tracking:d.get('tracking')}});}}>
     <fieldset disabled={locked}><legend>Dispatch details</legend><CarrierField custom/><label>Tracking reference<input required maxLength={120} name="tracking"/></label><button>Confirm dispatch</button></fieldset></form>}
    {(editor==='cancel-'+p.id||editor==='deliver-'+p.id)&&<p><button disabled={locked} onClick={()=>void save({parcel_id:p.id,details:{action:editor.startsWith('cancel-')?'Cancelled':'Delivered'}})}>{editor.startsWith('cancel-')?'Confirm cancellation':'Confirm delivery'}</button> <button disabled={locked} onClick={()=>setEditor('')}>Go back</button></p>}
   </article>)}
   <button disabled={!offset||locked} onClick={()=>setOffset(offset-25)}>Previous parcels</button> Page {offset/25+1} <button disabled={parcels.length<25||locked} onClick={()=>setOffset(offset+25)}>Next parcels</button>
  </>}
 </section>;
}
