import {ArrowUpRight,ShoppingCart,Package,Bell,ClipboardCheck} from 'lucide-react';
import {Product,OrderRequest,ShopOrder,money} from './commerce';
import {AdminTask,AdminSection,adminGroups} from './admin-navigation';
import {lowStockLimit,needsFulfilment,operationsSummary} from './admin-insights';
export function AdminOverview({products,orders,shopOrders,onNavigate}:{products:Product[];orders:OrderRequest[];shopOrders:ShopOrder[];onNavigate:(s:AdminSection,task?:AdminTask)=>void}){
 const s=operationsSummary(products,orders);
 const toFulfil=shopOrders.filter(needsFulfilment).length;
 const metrics=[
  {section:'orders',task:'to-fulfil',label:'Paid orders to fulfil',value:toFulfil,note:'Processing or ready for dispatch',Icon:ShoppingCart},
  {section:'orders',task:'awaiting-review',label:'Requests to review',value:s.requested,note:'Unpaid customer requests',Icon:ClipboardCheck},
  {section:'inventory',task:'stock-alerts',label:'Stock alerts',value:s.low+s.out+s.unknown,note:'Low, unavailable or unconfirmed',Icon:Bell},
  {section:'products',task:'published',label:'Published products',value:s.published,note:`${s.products} products in catalogue`,Icon:Package},
 ] as const;
 return <><div className="admin-stat-grid">{metrics.map(({section,task,label,value,note,Icon})=>
  <button type="button" key={label} className="admin-stat task-metric" onClick={()=>onNavigate(section,task)}>
   <div><span>{label}</span><Icon size={18} aria-hidden="true"/></div>
   <strong>{value}</strong><small>{note}</small>
  </button>
 )}</div><p className="admin-sample-note">Order and request counts cover the latest 100 records in each list.</p><div className="admin-two-column"><section className="store-panel"><div className="admin-card-heading"><h2>Recent order requests</h2><button className="text-link" onClick={()=>onNavigate('orders','requests')}>View all <ArrowUpRight size={15}/></button></div>{!orders.length?<div className="admin-empty"><ShoppingCart size={30}/><h3>No order requests yet</h3><p>Verified customer submissions will appear here.</p></div>:<div className="store-table admin-table-region" role="region" aria-label="Recent order requests table" tabIndex={0}><table><thead><tr><th>Customer</th><th>Request subtotal</th><th>Status</th></tr></thead><tbody>{orders.slice(0,6).map(o=><tr key={o.id}><td>{o.customer_name}<small className="sku">{new Date(o.created_at).toLocaleDateString('en-ZA')}</small></td><td>{money(o.subtotal_cents)}</td><td><span className="admin-chip">{o.status}</span></td></tr>)}</tbody></table></div>}</section><section className="store-panel"><h2>Inventory overview</h2><dl className="admin-definition"><div><dt>Known units on hand</dt><dd>{s.units}</dd></div><div><dt>Low stock (1–{lowStockLimit})</dt><dd>{s.low}</dd></div><div><dt>Out of stock</dt><dd>{s.out}</dd></div><div><dt>Unknown quantity</dt><dd>{s.unknown}</dd></div></dl><button className="button secondary" onClick={()=>onNavigate('inventory')}>Manage inventory</button></section></div><section className="store-panel"><h2>Quick actions</h2><div className="admin-quick-actions">{[['products','Manage products','Names, prices and publication'],['stock-adjustments','Record stock movement','Deliveries, damage and counts'],['orders','Review requests','Check customer submissions'],['imports','Import products','Preview and validate a CSV']].map(([section,label,note])=><button key={section} onClick={()=>onNavigate(section as AdminSection,section==='orders'?'awaiting-review':undefined)}><span><strong>{label}</strong><small>{note}</small></span><ArrowUpRight size={20}/></button>)}</div></section></>;
}
export function OperationsInsights({products,orders,finance=false}:{products:Product[];orders:OrderRequest[];finance?:boolean}){const s=operationsSummary(products,orders);return <><p className="admin-page-description">Based on the current catalogue and the latest {s.requests} of up to 100 customer requests. These figures are not completed sales.</p>{finance&&<div className="admin-callout"><div><strong>Unpaid request values</strong><p>These subtotals exclude shipping and tax. Open Orders for individual payment and fulfilment records.</p></div></div>}<div className="admin-stat-grid"><article className="admin-stat"><span>Active request value · unpaid</span><strong>{money(s.requestValue)}</strong><small>Excludes cancelled requests</small></article><article className="admin-stat"><span>Awaiting review</span><strong>{s.requested}</strong><small>Latest 100 requests</small></article><article className="admin-stat"><span>Reviewed</span><strong>{s.reviewed}</strong><small>Still unpaid</small></article><article className="admin-stat"><span>Cancelled</span><strong>{s.cancelled}</strong><small>Latest 100 requests</small></article></div><section className="store-panel"><h2>Request breakdown</h2><div className="store-table"><table><thead><tr><th>Status</th><th>Requests</th></tr></thead><tbody>{[['Awaiting review',s.requested],['Reviewed',s.reviewed],['Cancelled',s.cancelled]].map(([label,value])=><tr key={label}><td>{label}</td><td>{value}</td></tr>)}</tbody></table></div></section></>;}
export function CustomerRequests({orders}:{orders:OrderRequest[]}){const customers=Array.from(new Set(orders.map(o=>o.email))).map(email=>{const requests=orders.filter(o=>o.email===email);return {email,name:requests[0].customer_name,count:requests.length};});return <section className="store-panel"><h2>Customers with order requests</h2><p>This list is derived from the latest 100 requests. It is not the full registered-user directory.</p>{customers.length?<div className="store-table"><table><thead><tr><th>Customer</th><th>Email</th><th>Requests in this view</th></tr></thead><tbody>{customers.map(c=><tr key={c.email}><td>{c.name}</td><td>{c.email}</td><td>{c.count}</td></tr>)}</tbody></table></div>:<div className="admin-empty"><h3>No customer requests yet</h3><p>Customers will appear after submitting a saved request.</p></div>}</section>;}
type Capability={status:'Available'|'Partial'|'Configuration required';scope:string;section:AdminSection};
const coverage:Record<string,Capability>={
 dashboard:{status:'Available',scope:'Open staff queues and stock alerts.',section:'dashboard'},
 orders:{status:'Available',scope:'Review orders, payment status and fulfilment.',section:'orders'},
 enquiries:{status:'Available',scope:'Record enquiries, schedule follow-ups and manage quotes.',section:'enquiries'},
 customers:{status:'Partial',scope:'Recent request contacts. A full customer directory is pending.',section:'customers'},
 products:{status:'Available',scope:'Create, edit and publish catalogue SKUs.',section:'products'},
 inventory:{status:'Available',scope:'Shop and warehouse balances, variants, counts and reservations.',section:'inventory'},
 'stock-adjustments':{status:'Available',scope:'Record adjustments and inspect stock movement history.',section:'stock-adjustments'},
 imports:{status:'Available',scope:'Preview and import the product catalogue.',section:'imports'},
 shipping:{status:'Partial',scope:'Save couriers and record waybills at dispatch. Carrier booking and live rates require integration.',section:'shipping'},
 suppliers:{status:'Partial',scope:'Record supplier orders, receive deliveries by SKU and close outstanding units. Track supplier-to-customer parcels by sales channel. Import parcels using the Tech & Guard CSV template. Automatic supplier feeds and seller-account synchronisation are pending.',section:'suppliers'},
 executive:{status:'Available',scope:'Review operational stock and order indicators.',section:'executive'},
 analytics:{status:'Partial',scope:'Request analytics. Sales attribution is pending.',section:'analytics'},
 finance:{status:'Partial',scope:'Financial overview and a daily reconciliation report in Inventory. Saved close approval is pending.',section:'finance'},
 dispatch:{status:'Partial',scope:'Dispatch reserved items in stages from Inventory. Backorders and proof of delivery are pending.',section:'inventory'},
 payments:{status:'Configuration required',scope:'PayFast integration exists. Check current checkout and fulfilment configuration in Settings.',section:'settings'},
 staff:{status:'Available',scope:'Owner-managed staff access.',section:'staff'},
 permissions:{status:'Partial',scope:'Staff and owner roles. Custom permissions per feature are pending.',section:'permissions'},
 audit:{status:'Partial',scope:'Recorded store events and stock history. Coverage varies by operation.',section:'audit'},
 settings:{status:'Available',scope:'Review checkout configuration and manage your account.',section:'settings'}
};
const plannedWork:Record<string,string>={
 categories:'Assign catalogue SKUs to collections and publish those collections to the store.',
 'stock-alerts':'Let a customer subscribe to one SKU and send a notification when sellable stock returns.',
 support:'Track customer issues through assignment, response and resolution.',
 feedback:'Review submitted feedback before publishing or removing it.',
 'customer-groups':'Group customers for agreed pricing and service terms.',
 campaigns:'Prepare a campaign, preview it and send it to an authorised audience.',
 subscribers:'Record consent and honour unsubscribe requests.',
 coupons:'Apply validated discounts consistently at checkout and on refunds.',
 'marketing-analytics':'Trace qualified enquiries and completed orders back to a campaign.',

 services:'Schedule a service, assign staff and confirm the appointment.',
 invoices:'Issue numbered invoices and link credits to the original sale.',
 tax:'Apply approved tax rules and retain the rate used on each transaction.',
 documents:'Store and retrieve staff documents with access controls.',
 content:'Preview, publish and roll back public content edits.',
 'email-templates':'Preview transactional emails and test delivery before publishing changes.',
 'course-materials':'Manage access to uploaded learning resources.',
 tasks:'Assign work to staff with due dates and completion status.',
 system:'Review service health, errors and recovery checks.'
};
export function FeatureReadiness({owner,navigate}:{owner:boolean;navigate:(section:AdminSection)=>void}){
 return <section className="store-panel"><h2>Store capabilities</h2>
 {adminGroups.map(group=><details key={group.label} open={group.label==='Catalogue'}><summary>{group.label}</summary>
 <div className="store-table"><table><thead><tr><th>Feature</th><th>Readiness</th><th>Workflow</th></tr></thead>
 <tbody>{group.items.filter(item=>item.id!=='roadmap').map(item=>{const feature=coverage[item.id];return <tr key={item.id}>
 <td>{item.label}</td><td>{feature?.status??'Planned'}</td><td>{feature&&<>{feature.scope} {(!item.ownerOnly||owner)&&<button onClick={()=>navigate(feature.section)}>Open workflow</button>}</>}{!feature&&plannedWork[item.id]}</td>
 </tr>;})}</tbody></table></div></details>)}</section>;
}
export function RolePermissions({owner}:{owner:boolean}){return <section className="store-panel"><h2>Current access rules</h2><p>Your role: {owner?'Owner administrator':'Store staff'}. Permissions are checked by the database for each protected operation.</p><div className="store-table"><table><thead><tr><th>Action</th><th>Owner</th><th>Staff</th></tr></thead><tbody>{[['Manage catalogue and inventory','Allowed','Allowed'],['Review unpaid requests','Allowed','Allowed'],['Import CSV / upload theme reference','Allowed','Allowed'],['Read stock adjustment history','Allowed','Allowed'],['Grant or revoke staff access','Allowed','Denied'],['Read store audit events','Allowed','Denied'],['Mark an order paid','Unavailable','Unavailable']].map(([action,owner,staff])=><tr key={action}><td>{action}</td><td>{owner}</td><td>{staff}</td></tr>)}</tbody></table></div><p>Custom per-feature permissions from the reference are not implemented yet.</p></section>;}
