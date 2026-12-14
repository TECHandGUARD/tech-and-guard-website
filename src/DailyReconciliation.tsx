import {useEffect,useState} from 'react';
import {money} from './commerce';
import {storeRequest} from './store-api';

type Line={sku:string;quantity:number};
type Report={
 till:{reference:string;cents:number|null;lines:Line[]}[];
 payments:{reference:string;order_id:string;kind:string;lines:Line[]|null;cents:number}[];
 refunds:{order_id:string;reference:string|null;cents:number}[];
 movements:{sku:string;before:number|null;after:number|null;reason:string;note:string}[];
 warehouse:{reference:string;action:string;lines:Line[]}[];
};
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Johannesburg'}).format(new Date());
const items=(lines:Line[])=>lines.map(l=>l.sku+' × '+l.quantity).join(', ');
function Comparison({label,expected}:{label:string;expected:number|null}){
 const [amount,setAmount]=useState('');
 const cents=/^\d{1,10}(\.\d{1,2})?$/.test(amount)?Math.round(Number(amount)*100):null;
 return <label>{label}<input inputMode="decimal" placeholder="Amount in rand" value={amount} onChange={e=>setAmount(e.target.value)}/>
 <small aria-live="polite">{expected===null?'Some till receipts have no recorded amount.':!amount?'Enter the matching statement total.':cents===null?'Use rand with up to two decimal places.':cents===expected?'Totals match.':'Difference (statement less recorded): '+money(cents-expected)}</small></label>;
}
export function DailyReconciliation(){
 const [day,setDay]=useState(today),[revision,refresh]=useState(0),[data,setData]=useState<Report|null>(null),[error,setError]=useState('');
 useEffect(()=>{const c=new AbortController();setData(null);setError('');
 if(day)storeRequest('/rest/v1/rpc/corporate_daily_reconciliation',{method:'POST',body:JSON.stringify({day}),signal:c.signal})
 .then(value=>{if(!c.signal.aborted)setData(value as Report);}).catch(e=>{if(!c.signal.aborted)setError(e.message);});
 return ()=>c.abort();},[day,revision]);
 const confirmed=data?.payments.filter(p=>['payment_confirmed','late_payment_received'].includes(p.kind))??[];
 const gross=confirmed.reduce((sum,p)=>sum+p.cents,0);
 const till=data?.till.reduce((sum,r)=>sum+(r.cents??0),0)??0;
 const missing=data?.till.filter(r=>r.cents===null).length??0;
 return <section className="store-panel"><h3>Daily reconciliation</h3>
 <div className="form-row"><label>Trading day (South African time)<input type="date" value={day} max={today()} onChange={e=>setDay(e.target.value)}/></label><button onClick={()=>refresh(v=>v+1)}>Refresh report</button></div>
 {error?<p role="alert">{error}</p>:!data?<p role="status">{day?'Loading report…':'Choose a trading day.'}</p>:<>
 <p><strong>{data.till.length} till receipts · {money(till)} recorded</strong> · {missing} missing amounts</p>
 <p><strong>{money(gross)} online payments received</strong> · {money(data.refunds.reduce((s,r)=>s+r.cents,0))} marked refunded in store records</p>
 <div className="form-row"><Comparison key={day+'till'} label="Till closing total" expected={missing?null:till}/><Comparison key={day+'online'} label="Payment-provider gross receipts before fees and refunds" expected={gross}/></div>
 <p>Statement comparisons are temporary. Verify refunds and payment exceptions against the provider statement.</p>
 <h4>Receipts and payment references</h4>
 <div className="store-table"><table><thead><tr><th>Channel / event</th><th>Reference</th><th>Amount</th><th>Items or order</th></tr></thead><tbody>
 {data.till.map((r,i)=><tr key={'t'+i}><td>Till</td><td>{r.reference}</td><td>{r.cents===null?'Missing':money(r.cents)}</td><td>{items(r.lines)}</td></tr>)}
 {data.payments.map((p,i)=><tr key={'p'+i}><td>{p.kind.replace(/_/g,' ')}</td><td>{p.reference}</td><td>{money(p.cents)}</td><td>{p.order_id}<small className="sku">{items(p.lines??[])}</small></td></tr>)}
 {data.refunds.map((r,i)=><tr key={'r'+i}><td>Marked refunded</td><td>{r.reference}</td><td>{money(r.cents)}</td><td>{r.order_id}</td></tr>)}</tbody></table></div>
 <h4>Stock movements</h4><div className="store-table"><table><thead><tr><th>Location / operation</th><th>SKU or reference</th><th>Quantity or movement</th></tr></thead><tbody>
 {data.movements.map((m,i)=><tr key={'m'+i}><td>Shop · {m.reason.replace(/_/g,' ')}</td><td>{m.sku}<small className="sku">{m.note}</small></td><td>{m.before??'Unknown'} → {m.after??'Unknown'}</td></tr>)}
 {data.warehouse.map((w,i)=><tr key={'w'+i}><td>Warehouse · {w.action.replace(/_/g,' ')}</td><td>{w.reference}</td><td>{items(w.lines)}</td></tr>)}
 </tbody></table></div></>}</section>;
}
