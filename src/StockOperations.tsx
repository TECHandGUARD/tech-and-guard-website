import {DailyReconciliation} from './DailyReconciliation';
import {useEffect,useRef,useState} from 'react';
import type {Product} from './commerce';
import {StoreRejection,storeRequest} from './store-api';

const labels={receive:'Receive into warehouse',warehouse_count:'Count warehouse stock',to_shop:'Transfer to shop',to_warehouse:'Transfer to warehouse',till_sale:'Record till sale',reserve:'Reserve departmental order',variant:'Set variant details',dispatch:'Dispatch order',cancel:'Release reservation'};
type Action=keyof typeof labels;
type Line={sku:string;quantity:number};
type Balance={sku:string;family:string;size:string;colour:string;on_hand:number;allocated:number};
type Entry={id:string;action:Action;reference:string;department:string;lines:Line[];created_at:string;closed:boolean;remaining?:Line[]};
type Workspace={balances:Balance[];holds:Record<string,number>;history:Entry[]};
const newLine=():Line=>({sku:'',quantity:1});

export function StockOperations({products,refresh,onLockChange}:{products:Product[];refresh:()=>Promise<void>;onLockChange:(value:boolean)=>void}){
 const [data,setData]=useState<Workspace|null>(null),[offset,setOffset]=useState(0),[version,reload]=useState(0);
 const [dispatchId,selectDispatch]=useState('');
 const [report,setReport]=useState(false),[receipt,setReceipt]=useState('');
 const [action,setAction]=useState<Action>('receive'),[reference,setReference]=useState(''),[department,setDepartment]=useState('');
 const [family,setFamily]=useState(''),[size,setSize]=useState(''),[colour,setColour]=useState('');
 const [lines,setLines]=useState<Line[]>([newLine()]),[search,setSearch]=useState('');
 const [busy,setBusy]=useState(false),[retry,setRetry]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [stockPage,setStockPage]=useState(0);
 const [readError,setReadError]=useState('');const pending=useRef(''),sending=useRef(false);
 useEffect(()=>{
   const controller=new AbortController();setReadError('');setData(null);
   storeRequest('/rest/v1/rpc/corporate_stock_workspace',{method:'POST',body:JSON.stringify({page_offset:offset}),signal:controller.signal})
     .then(value=>{if(!controller.signal.aborted)setData(value as Workspace);})
     .catch(e=>{if(!controller.signal.aborted)setReadError(e.message);});
   return ()=>controller.abort();
 },[version,offset]);
 async function save(command?:object){
   if(sending.current)return;
   if(!pending.current && !command)return;
   if(!pending.current)pending.current=JSON.stringify({request_id:crypto.randomUUID(),command});
   sending.current=true;setBusy(true);onLockChange(true);setError('');setMessage('');
   try{
     await storeRequest('/rest/v1/rpc/corporate_stock_operation',{method:'POST',body:pending.current});
     pending.current='';selectDispatch('');setRetry(false);setLines([newLine()]);setReference('');setDepartment('');setReceipt('');
     setMessage('Stock operation recorded.');setOffset(0);reload(v=>v+1);
     try{await refresh();}catch{setMessage('Operation recorded. Refresh store data for the latest shop quantities.');}
   }catch(e){
     const rejected=e instanceof StoreRejection;
     if(rejected)pending.current='';
     setRetry(!rejected);setError(e instanceof Error?e.message:'Could not save the stock operation.');
   }finally{sending.current=false;setBusy(false);onLockChange(false);}
 }
 function updateLine(index:number,changes:Partial<Line>){setLines(current=>current.map((line,i)=>i===index?{...line,...changes}:line));}
 const balances=new Map(data?.balances.map(b=>[b.sku,b]));
 const shown=products.filter(p=>[p.title,p.sku,balances.get(p.sku)?.family,balances.get(p.sku)?.size,balances.get(p.sku)?.colour].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
 return <section className="store-panel">
  <div className="admin-card-heading"><h2>Shop &amp; warehouse</h2><button disabled={busy} onClick={()=>reload(v=>v+1)}>Reload workspace</button></div>
  <p>The shop shares stock with online checkout. Departmental reservations draw from the warehouse.</p>
  <button aria-expanded={report} onClick={()=>setReport(!report)}>Daily reconciliation</button>{report&&<DailyReconciliation key={version}/>}
  {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  {retry&&<button disabled={busy} onClick={()=>void save()}>Retry the same operation</button>}
  {readError?<p role="alert">{readError}</p>:!data?<p role="status">Loading locations and orders…</p>:<>
  <label>Find stock by product, SKU, family, size or colour<input type="search" value={search} onChange={e=>{setSearch(e.target.value);setStockPage(0);}}/></label>
  <div className="store-table"><table><thead><tr><th>Product / variant</th><th>Shop available</th><th>Warehouse on hand</th><th>Reserved</th><th>Warehouse available</th></tr></thead>
  <tbody>{shown.slice(stockPage*50,(stockPage+1)*50).map(p=>{const w=balances.get(p.sku);return <tr key={p.sku}><td>{p.title}<small className="sku">{[p.sku,w?.family,w?.size,w?.colour].filter(Boolean).join(' · ')}</small></td><td>{p.stock===null?'Unknown':Math.max(0,p.stock-(data.holds[p.sku]??0))}</td><td>{w?.on_hand??0}</td><td>{w?.allocated??0}</td><td>{(w?.on_hand??0)-(w?.allocated??0)}</td></tr>;})}</tbody></table></div>
  {!shown.length&&<p>No matching stock.</p>}
  {shown.length>50&&<div className="actions"><button disabled={!stockPage} onClick={()=>setStockPage(stockPage-1)}>Previous stock page</button><span>{stockPage+1} / {Math.ceil(shown.length/50)}</span><button disabled={(stockPage+1)*50>=shown.length} onClick={()=>setStockPage(stockPage+1)}>Next stock page</button></div>}
  <h3>Record an operation</h3>
  <form className="product-editor" onSubmit={e=>{e.preventDefault();void save({action,reference,...(action==='till_sale'?{receipt_cents:Math.round(Number(receipt)*100)}:{}),department:action==='reserve'?department:'',lines:action==='warehouse_count'?lines.map(l=>({...l,expected_on_hand:balances.get(l.sku)?.on_hand??0})):lines,...(action==='variant'?{family,size,colour}:{})});}}>
   <fieldset disabled={busy||retry}><label>Operation<select value={action} onChange={e=>{const next=e.target.value as Action;setAction(next);if(next==='variant')setLines([newLine()]);}}>{(Object.keys(labels) as Action[]).filter(k=>k!=='dispatch'&&k!=='cancel').map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label>
   {action==='warehouse_count'&&<p>Enter the total physically counted, including units reserved for departments.</p>}
   {action==='till_sale'&&<label>Paid receipt total (R)<input required type="number" min="0.01" max="9999999.99" step="0.01" value={receipt} onChange={e=>setReceipt(e.target.value)}/></label>}
   {action==='till_sale'&&<p>Record a sale already paid at the till. Enter its receipt number for reconciliation.</p>}
   <label>Reference (receipt, delivery note or order number)<input required maxLength={120} value={reference} onChange={e=>setReference(e.target.value)}/></label>
   {action==='reserve'&&<label>Department<input required maxLength={120} value={department} onChange={e=>setDepartment(e.target.value)}/></label>}
   {lines.map((line,i)=><div className="form-row" key={i}><label>Product SKU {i+1}<select required value={line.sku} onChange={e=>updateLine(i,{sku:e.target.value})}><option value="">Choose a variant</option>{products.map(p=><option key={p.sku} value={p.sku} disabled={lines.some((l,j)=>j!==i&&l.sku===p.sku)}>{p.title} · {p.sku}</option>)}</select></label>
    {action!=='variant'&&<label>Quantity {i+1}<input required type="number" min={action==='warehouse_count'?0:1} max="999999" step="1" value={line.quantity} onChange={e=>updateLine(i,{quantity:Number(e.target.value)})}/></label>}
    {lines.length>1&&<button type="button" onClick={()=>setLines(lines.filter((_,j)=>j!==i))}>Remove line {i+1}</button>}</div>)}
   {action==='variant'?<div className="form-row"><label>Product family<input required maxLength={120} value={family} onChange={e=>setFamily(e.target.value)}/></label><label>Size<input maxLength={80} value={size} onChange={e=>setSize(e.target.value)}/></label><label>Colour<input maxLength={80} value={colour} onChange={e=>setColour(e.target.value)}/></label></div>:<button type="button" disabled={lines.length>=Math.min(products.length,100)} onClick={()=>setLines([...lines,newLine()])}>Add another SKU</button>}
   <button className="button primary" type="submit">{labels[action]}</button></fieldset>
  </form>
  <h3>Department orders and movement history</h3>
  <div className="store-table"><table><thead><tr><th>Reference / date</th><th>Operation</th><th>Items</th><th>Next step</th></tr></thead><tbody>{data.history.map(row=><tr key={row.id}><td>{row.reference}<small className="sku">{row.department} {new Date(row.created_at).toLocaleDateString('en-ZA')}</small></td><td>{labels[row.action]}</td><td>{row.lines.map(l=><div key={l.sku}>{l.sku}{row.action!=='variant'&&' × '+l.quantity}</div>)}</td><td> {row.action==='reserve'&&(row.closed?'Closed':<>
    {(row.remaining??row.lines).map(l=><div key={l.sku}>{l.sku} · {l.quantity} outstanding</div>)}
    {dispatchId===row.id?<DispatchForm key={JSON.stringify(row.remaining??row.lines)} remaining={row.remaining??row.lines} disabled={busy||retry}
      cancel={()=>selectDispatch('')} submit={lines=>void save({action:'dispatch',reservation:row.id,lines})}/>:
      <><button disabled={busy||retry} onClick={()=>selectDispatch(row.id)}>Dispatch items</button>
      <button disabled={busy||retry} onClick={()=>void save({action:'cancel',reservation:row.id})}>Release remaining stock</button></>}
    </>)}</td></tr>)}</tbody></table></div>
  {!data.history.length&&<p>No operations on this page.</p>}
  <div className="actions"><button disabled={!offset||busy} onClick={()=>setOffset(offset-50)}>Newer</button><span>Page {offset/50+1}</span><button disabled={data.history.length<50||busy} onClick={()=>setOffset(offset+50)}>Older</button></div>
  </>}
 </section>;
}

function DispatchForm({remaining,disabled,submit,cancel}:{remaining:Line[];disabled:boolean;submit:(lines:Line[])=>void;cancel:()=>void}){
 const [quantities,setQuantities]=useState<Record<string,number>>({});
 const lines=remaining.map(l=>({sku:l.sku,quantity:quantities[l.sku]??0})).filter(l=>l.quantity>0);
 return <form onSubmit={e=>{e.preventDefault();if(lines.length)submit(lines);}}>
  <fieldset disabled={disabled}><legend>Quantities to dispatch now</legend>
  {remaining.map(l=><label key={l.sku}>{l.sku} (up to {l.quantity})
   <input type="number" min={0} max={l.quantity} step={1} value={quantities[l.sku]??''}
    onChange={e=>setQuantities({...quantities,[l.sku]:Number(e.target.value)})}/></label>)}
  <button type="button" onClick={()=>setQuantities(Object.fromEntries(remaining.map(l=>[l.sku,l.quantity])))}>Fill all remaining</button>
  <button type="submit" disabled={!lines.length}>Confirm dispatch</button>
  <button type="button" onClick={cancel}>Back</button></fieldset></form>;
}
