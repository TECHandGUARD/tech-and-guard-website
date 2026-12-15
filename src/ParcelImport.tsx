import {useRef,useState} from 'react';
import type {Product} from './commerce';
import {previewParcels,parcelTemplate} from './parcel-import';
import {storeRequest} from './store-api';

export function ParcelImport({products,onSaved}:{products:Product[];onSaved:()=>void}){
 const [draft,setDraft]=useState<ReturnType<typeof previewParcels>>([]),[busy,setBusy]=useState(false);
 const [message,setMessage]=useState(''),[error,setError]=useState('');
 const selection=useRef(0),submitting=useRef(false);
 async function preview(file?:File){
  const version=++selection.current;
  setDraft([]);setError('');setMessage('');
  if(!file)return;
  try{
   if(file.size>512*1024)throw new Error('Choose a CSV up to 512 KB.');
   const parcels=previewParcels(await file.text(),new Set(products.map(p=>p.sku)));
   if(version===selection.current)setDraft(parcels);
  }catch(e){if(version===selection.current)setError(e instanceof Error?e.message:'Could not read file.');}
 }
 async function submit(){
  if(submitting.current||!draft.length)return;
  submitting.current=true;setBusy(true);setError('');
  try{
   const result=await storeRequest('/rest/v1/rpc/corporate_import_direct_shipments',{method:'POST',body:JSON.stringify({parcels:draft})}) as {added:number;existing:number};
   setMessage('Import complete. New parcels: '+result.added+'. Already recorded: '+result.existing+'.');setDraft([]);onSaved();
  }catch(e){setError(e instanceof Error?e.message:'Could not confirm import. Retry the same file.');}
  finally{submitting.current=false;setBusy(false);}
 }
 return <details className="store-panel"><summary>Import supplier parcels from CSV</summary>
  <p>Copy your marketplace order references and supplier parcel details into the template. Use one row per SKU. You can review up to 50 parcels before saving.</p>
  <a href={'data:text/csv;charset=utf-8,'+encodeURIComponent(parcelTemplate)} download="tech-guard-parcels.csv">Download parcel template</a>
  <label>Parcel CSV file<input type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>{void preview(e.target.files?.[0]);e.target.value='';}}/></label>
  {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  {draft.length>0&&<><h3>Review parcel import</h3><div className="store-table"><table><thead><tr><th>Channel and order</th><th>Supplier and parcel</th><th>SKU and units</th></tr></thead>
   <tbody>{draft.map((p,i)=><tr key={i}><td>{p.channel} · {p.order_ref}</td><td>{p.supplier} · {p.parcel_ref}</td><td>{p.lines.map(l=><div key={l.sku}>{l.sku} × {l.quantity}</div>)}</td></tr>)}</tbody></table></div>
   <p>Matching parcels are skipped. A conflicting quantity or SKU stops the whole import.</p>
   <button disabled={busy} onClick={()=>void submit()}>{busy?'Saving parcels…':'Confirm parcel import ('+draft.length+')'}</button> <button disabled={busy} onClick={()=>setDraft([])}>Discard preview</button></>}
 </details>;
}
