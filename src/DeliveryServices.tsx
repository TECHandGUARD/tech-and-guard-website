import {useEffect,useId,useState} from 'react';
import {storeRequest} from './store-api';

export const courierTrackingPage='https://thecourierguy.co.za/tracking/';
export function TrackingDetails({carrier,waybill}:{carrier:string;waybill:string}){
 return <p><strong>{carrier}</strong> · Waybill {waybill}{carrier.trim().toLowerCase()==='the courier guy'&&<> · <a className="text-link" href={courierTrackingPage} target="_blank" rel="noopener noreferrer">Track with The Courier Guy</a></>}</p>;
}
function useServices(){
 const [services,setServices]=useState<string[]>([]),[error,setError]=useState(''),[attempt,reload]=useState(0);
 useEffect(()=>{
  const c=new AbortController();
  setError('');
  storeRequest('/rest/v1/rpc/corporate_delivery_services',{method:'POST',body:'{}',signal:c.signal})
   .then(data=>{if(!c.signal.aborted)setServices(data as string[]);})
   .catch(e=>{if(!c.signal.aborted)setError(e.message);});
  return ()=>c.abort();
 },[attempt]);
 return {services,setServices,error,retry:()=>reload(n=>n+1)};
}
export function CarrierField({custom=false}:{custom?:boolean}){
 const {services,error,retry}=useServices(),id=useId();
 return <><label htmlFor={id+'-field'}>Carrier</label>{custom?<><input id={id+'-field'} name="carrier" required maxLength={120} list={id}/><datalist id={id}>{services.map(s=><option key={s}>{s}</option>)}</datalist></>:<select id={id+'-field'} required name="carrier"  defaultValue=""><option value="">Choose delivery service</option>{services.map(s=><option key={s}>{s}</option>)}</select>}
 {error&&<p role="alert">{error} <button type="button" onClick={retry}>Reload carriers</button></p>}</>;
}
export function DeliveryServices(){
 const {services,setServices,error,retry}=useServices(),[name,setName]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 return <section className="store-panel"><h2>Delivery services</h2><p>Choose a saved courier when dispatching a paid delivery order or a supplier parcel. Enter the waybill supplied by the courier after booking.</p>
 {error&&<p role="alert">{error} <button onClick={retry}>Retry loading</button></p>}
 <ul>{services.map(s=><li key={s}>{s}</li>)}</ul>
 <form className="product-editor" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setMessage('');
 try{const data=await storeRequest('/rest/v1/rpc/corporate_delivery_services',{method:'POST',body:JSON.stringify({new_name:name.trim()})});setServices(data as string[]);setMessage('Delivery service saved.');setName('');}
 catch(e){setMessage(e instanceof Error?e.message:'Could not save delivery service.');}finally{setBusy(false);}
 }}><label>Courier name<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label><button disabled={busy||!name.trim()}>Add delivery service</button></form>
 {message&&<p role="status">{message}</p>}</section>;
}
