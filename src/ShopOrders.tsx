import { needsFulfilment } from './admin-insights';
import { useState } from 'react';
import { money, type ShopOrder } from './commerce';
import { storeRequest } from './store-api';

import {CarrierField,TrackingDetails} from './DeliveryServices';

const nextStatus: Partial<Record<ShopOrder['fulfilment_status'], ShopOrder['fulfilment_status']>> = {
  payment_review: 'processing', processing: 'ready_for_dispatch', ready_for_dispatch: 'dispatched', dispatched: 'delivered',
};

function addressText(address: Record<string, string>) {
  return [address.line1, address.line2, address.town, address.province, address.postal_code].filter(Boolean).join(', ');
}

export function ShopOrders({ orders, refresh, fulfilOnly=false }: { fulfilOnly?: boolean; orders: ShopOrder[]; refresh: () => Promise<void> }) {
  const [dispatchId,setDispatchId]=useState('');
  const [query, setQuery] = useState('');
  const [payment, setPayment] = useState('all');
  const queue = fulfilOnly ? orders.filter(needsFulfilment) : orders;
  const visible = queue.filter(order => {
    const matchesPayment = payment === 'all' || order.payment_status === payment;
    const searchable = [order.id, order.customer_name, order.email].join(' ').toLowerCase();
    return matchesPayment && searchable.includes(query.trim().replace(/^#/, '').toLowerCase());
  });
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const move = async (order: ShopOrder, status: ShopOrder['fulfilment_status'], dispatch?:FormData) => {
    if (status === 'refunded' && !window.confirm('Confirm that you have already completed the refund in PayFast. This only records the completed refund in the store.')) return;
    setBusy(order.id); setMessage('');
    try {
      await storeRequest(dispatch?'/rest/v1/rpc/corporate_dispatch_with_waybill':'/rest/v1/rpc/corporate_update_shop_fulfilment', {
        method: 'POST', body: JSON.stringify({ p_order_id: order.id, ...(dispatch?{p_carrier:dispatch.get('carrier'),p_waybill:dispatch.get('waybill')}:{p_next_status:status}), p_expected_updated_at: order.updated_at }),
      });
      setDispatchId('');await refresh(); setMessage(`Order ${order.id.slice(0, 8)} updated to ${status.replace(/_/g, ' ')}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Order could not be updated. Refresh and try again.');
    } finally { setBusy(''); }
  };

  return <section className="shop-orders-admin" aria-labelledby="shop-orders-title">
    <div className="admin-section-heading"><div><h2 id="shop-orders-title">{fulfilOnly ? 'Paid orders to fulfil' : 'Online shop orders'}</h2></div><span>{queue.length} recent</span></div>
    <p>Only verified PayFast notifications mark orders paid. Check payment review items and complete refunds in PayFast before recording them here.</p>
    {message && <p role="status" className="admin-notice">{message}</p>}
    {!queue.length && <div className="store-panel"><h3>{fulfilOnly ? 'No orders awaiting fulfilment' : 'No online shop orders yet'}</h3><p>{fulfilOnly ? 'Paid orders appear here when they are ready for processing or dispatch.' : 'Orders will appear here when a customer starts checkout.'}</p></div>}
    {queue.length > 0 && <>
      <div className="catalogue-filter-row">
        <label>Find an order<input type="search" value={query} placeholder="Order number, customer or email" onChange={event => setQuery(event.target.value)}/></label>
        {!fulfilOnly && <label>Payment status<select value={payment} onChange={event => setPayment(event.target.value)}>
          <option value="all">All payments</option>
          {['paid','pending','failed','expired','refunded'].map(status => <option key={status} value={status}>{status[0].toUpperCase()+status.slice(1)}</option>)}
        </select></label>}
      </div>
      <div className="catalogue-results"><span role="status">{visible.length} matching {visible.length===1?'order':'orders'}</span>
        {(query||payment!=='all')&&<button type="button" onClick={()=>{setQuery('');setPayment('all');}}>Clear filters</button>}
      </div>
    </>}
    <div className="shop-order-list">{visible.map(order => {
      const action = nextStatus[order.fulfilment_status];
      return <article className="shop-order-card" key={order.id}>
        <header><div><strong>#{order.id.slice(0, 8)}</strong><small>{new Date(order.created_at).toLocaleString('en-ZA')}</small></div><div className="shop-order-badges"><span>{order.payment_status.replace(/_/g, ' ')}</span><span>{order.fulfilment_status.replace(/_/g, ' ')}</span></div></header>
        <div className="shop-order-summary"><div><strong>{order.customer_name}</strong><a href={`mailto:${order.email}`}>{order.email}</a><a href={`tel:${order.phone}`}>{order.phone}</a></div><div><strong>{money(order.total_cents)}</strong><small>{order.fulfilment_method === 'collection' ? 'Collection' : 'Courier delivery'}{order.fulfilment_cents ? ` · ${money(order.fulfilment_cents)}` : ''}</small></div></div>
        {order.fulfilment_method === 'delivery' && <p><strong>Delivery:</strong> {addressText(order.delivery_address)}</p>}
        <ul className="shop-order-items">{order.items.map((item,index)=><li key={`${item.sku}-${index}`}><span>{item.quantity} × {item.title}{item.options ? ` · ${item.options}` : ''}</span><strong>{money(item.unit_price_cents * item.quantity)}</strong></li>)}</ul>
        {order.payfast_payment_id && <p className="shop-payment-reference"><strong>PayFast reference:</strong> {order.payfast_payment_id}</p>}
        {order.payment_events.length > 0 && <details><summary>Payment events ({order.payment_events.length})</summary><ul>{order.payment_events.map((event,index)=><li key={`${event.event_type}-${index}`}><strong>{event.event_type.replace(/_/g,' ')}</strong> · {new Date(event.created_at).toLocaleString('en-ZA')}{event.provider_payment_id?` · ${event.provider_payment_id}`:''}{event.details.received_amount_cents?` · received ${money(Number(event.details.received_amount_cents))}`:''}</li>)}</ul></details>}
        {order.carrier&&order.waybill&&<TrackingDetails carrier={order.carrier} waybill={order.waybill}/>}
        {dispatchId===order.id&&action==='dispatched'&&<form className="product-editor" onSubmit={e=>{e.preventDefault();void move(order,'dispatched',new FormData(e.currentTarget));}}>
          <fieldset disabled={!!busy}><legend>Dispatch delivery order</legend><CarrierField/><label>Waybill number<input required name="waybill" maxLength={120}/></label>
          <button className="button primary">Confirm courier dispatch</button><button type="button" onClick={()=>setDispatchId('')}>Cancel</button></fieldset></form>}
        <footer>{action && order.payment_status === 'paid' && <button className="button secondary" disabled={!!busy} onClick={()=>{if(action==='dispatched'&&order.fulfilment_method==='delivery')setDispatchId(order.id);else void move(order,action);}}>{busy===order.id?'Saving…':order.fulfilment_status==='payment_review'?'Resolve review and process':'Mark '+action.replace(/_/g,' ')}</button>}
          {order.payment_status==='paid'&&order.fulfilment_status!=='refunded'&&<button className="button secondary" disabled={!!busy} onClick={()=>void move(order,'refunded')}>Record completed refund</button>}</footer>
      </article>;
    })}</div>
    <p>Showing up to 100 recent orders. Refresh data to check for new payments.</p>
  </section>;
}
