import {useEffect,useRef,useState} from 'react';
import type {Product} from './commerce';
import {storeRequest, StoreRejection} from './store-api';

const sources=['Syntech','CJ Dropshipping','Temu','SHEIN'];
type Item={sku:string;ordered:number;received:number};
type Order={id:string;supplier:string;reference:string;expected_on:string|null;closed_at:string|null;lines:Item[]};
type DraftLine={sku:string;quantity:number};
const blank=():DraftLine=>({sku:'',quantity:1});

export function Purchasing({products,refresh}:{products:Product[];refresh:()=>Promise<void>}){
 const [orders,setOrders]=useState<Order[]>([]),[offset,setOffset]=useState(0),[revision,reload]=useState(0);
 const [supplier,setSupplier]=useState('Syntech'),[reference,setReference]=useState(''),[eta,setEta]=useState(''),[lines,setLines]=useState<DraftLine[]>([blank()]);
 const [open,setOpen]=useState(false),[receipt,setReceipt]=useState<{id:string;sku:string}|null>(null),[note,setNote]=useState(''),[quantity,setQuantity]=useState(1);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[readError,setReadError]=useState(''),[message,setMessage]=useState('');
 const [closing,setClosing]=useState(''),[retry,setRetry]=useState(false);const pending=useRef(''),sending=useRef(false);
 useEffect(()=>{const c=new AbortController();setLoading(true);setReadError('');
  storeRequest('/rest/v1/rpc/corporate_purchase_list',{method:'POST',signal:c.signal,body:JSON.stringify({page_offset:offset})})
   .then(value=>{if(!c.signal.aborted)setOrders(value as Order[]);}).catch(e=>{if(!c.signal.aborted)setReadError(e.message);})
   .finally(()=>{if(!c.signal.aborted)setLoading(false);});return ()=>c.abort();
 },[offset,revision]);
 async function save(cmd?:object){
  if(sending.current||(!pending.current&&!cmd))return;
  if(!pending.current)pending.current=JSON.stringify({key:crypto.randomUUID(),cmd});
  sending.current=true;setBusy(true);setError('');setMessage('');
  try{
   await storeRequest('/rest/v1/rpc/corporate_purchase_action',{method:'POST',body:pending.current});
   pending.current='';setRetry(false);setOpen(false);setClosing('');setReceipt(null);setLines([blank()]);setReference('');setEta('');
   setMessage('Purchase record saved.');setOffset(0);reload(v=>v+1);await refresh();
  }catch(e){if(e instanceof StoreRejection)pending.current='';setRetry(Boolean(pending.current));setError(e instanceof Error?e.message:'Could not save purchase record.');}
  finally{setBusy(false);sending.current=false;}
 }
 const locked=busy||retry;
 return <section className="store-panel">
  <div className="admin-card-heading"><h2>Purchase orders</h2><button disabled={locked} onClick={()=>{setOpen(!open);setReceipt(null);setClosing('');}}>{open?'Hide order form':'New purchase order'}</button></div>
  <p>Record orders placed with suppliers. A delivery increases warehouse stock when you receive its items here.</p>
  {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  {retry&&<button disabled={busy} onClick={()=>void save()}>Retry same submission</button>}
  {open&&<form className="product-editor" onSubmit={e=>{e.preventDefault();void save({action:'open',supplier,reference,expected_on:eta,lines});}}>
   <fieldset disabled={locked}><legend>Supplier order</legend>
   <div className="form-row"><label>Supplier<input required maxLength={120} list="purchase-sources" value={supplier} onChange={e=>setSupplier(e.target.value)}/></label>
   <datalist id="purchase-sources">{sources.map(s=><option key={s} value={s}/>)}</datalist>
   <label>Order reference<input required maxLength={120} value={reference} onChange={e=>setReference(e.target.value)}/></label>
   <label>Expected delivery<input type="date" value={eta} onChange={e=>setEta(e.target.value)}/></label></div>
   {lines.map((l,i)=><div key={i} className="form-row"><label>SKU {i+1}<select required value={l.sku} onChange={e=>setLines(lines.map((x,j)=>i===j?{...x,sku:e.target.value}:x))}><option value="">Choose a product</option>{products.map(p=><option key={p.sku} value={p.sku} disabled={lines.some((x,j)=>i!==j&&x.sku===p.sku)}>{p.title} · {p.sku}</option>)}</select></label>
   <label>Units ordered<input type="number" required min={1} max={999999} value={l.quantity||''} onChange={e=>setLines(lines.map((x,j)=>i===j?{...x,quantity:Number(e.target.value)}:x))}/></label>
   {lines.length>1&&<button type="button" onClick={()=>setLines(lines.filter((_,j)=>j!==i))}>Remove line {i+1}</button>}</div>)}
   <button type="button" disabled={lines.length>=Math.min(products.length,100)} onClick={()=>setLines([...lines,blank()])}>Add SKU</button>
   <button className="button primary">Save purchase order</button></fieldset></form>}
  {readError?<div role="alert">{readError} <button onClick={()=>reload(v=>v+1)}>Retry loading</button></div>:loading?<p role="status">Loading orders…</p>:<>
  {!orders.length&&<p>No purchase orders on this page.</p>}
  {orders.map(o=>{const remaining=o.lines.reduce((sum,l)=>sum+l.ordered-l.received,0);return <article className="store-panel" key={o.id}>
   <h3>{o.reference} · {o.supplier}</h3><p>{o.closed_at?'Closed':remaining?remaining+' units awaiting delivery':'Fully received'}{o.expected_on&&' · Expected '+o.expected_on}</p>
   <div className="store-table"><table><thead><tr><th>SKU</th><th>Ordered</th><th>Received</th><th>Action</th></tr></thead><tbody>{o.lines.map(l=><tr key={l.sku}><td>{l.sku}</td><td>{l.ordered}</td><td>{l.received}</td><td>{!o.closed_at&&l.received<l.ordered&&<button disabled={locked} onClick={()=>{setReceipt({id:o.id,sku:l.sku});setQuantity(l.ordered-l.received);setNote('');setClosing('');setOpen(false);}}>Receive {l.sku}</button>}</td></tr>)}</tbody></table></div>
   {receipt?.id===o.id&&<form className="product-editor" onSubmit={e=>{e.preventDefault();void save({action:'receive',order_id:o.id,sku:receipt.sku,quantity,delivery_note:note});}}><fieldset disabled={locked}><legend>Receive {receipt.sku} into warehouse</legend>
   <label>Delivery note or shipment reference<input required maxLength={120} value={note} onChange={e=>setNote(e.target.value)}/></label>
   <label>Units received<input required type="number" min={1} max={o.lines.find(l=>l.sku===receipt.sku)!.ordered-o.lines.find(l=>l.sku===receipt.sku)!.received} value={quantity||''} onChange={e=>setQuantity(Number(e.target.value))}/></label>
   <button className="button primary">Confirm warehouse receipt</button><button type="button" onClick={()=>setReceipt(null)}>Cancel</button></fieldset></form>}
   {!o.closed_at&&remaining>0&&(closing===o.id?<div><p>Close the unreceived balance of {remaining} units?</p><button disabled={locked} onClick={()=>void save({action:'close',order_id:o.id})}>Confirm close</button><button disabled={locked} onClick={()=>setClosing('')}>Keep open</button></div>:<button disabled={locked} onClick={()=>{setClosing(o.id);setReceipt(null);}}>Close outstanding balance</button>)}
  </article>;})}
  <button disabled={locked||offset===0} onClick={()=>setOffset(offset-50)}>Newer</button> Page {offset/50+1} <button disabled={locked||orders.length<50} onClick={()=>setOffset(offset+50)}>Older</button>
  </>}
 </section>;
}
