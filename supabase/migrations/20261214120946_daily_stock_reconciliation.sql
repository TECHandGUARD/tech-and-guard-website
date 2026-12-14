-- Reserve each normalised till slip exactly once, including historical slips.
create table corporate_private.till_receipt_keys (reference text primary key);
alter table corporate_private.till_receipt_keys enable row level security;
revoke all on corporate_private.till_receipt_keys from public,anon,authenticated;
lock table corporate_private.stock_operations in share row exclusive mode;
insert into corporate_private.till_receipt_keys select distinct upper(trim(reference))
from corporate_private.stock_operations where action='till_sale';
create function corporate_private.guard_till_receipt() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.details ? 'receipt_cents' and coalesce(new.details->>'receipt_cents','') !~ '^[1-9][0-9]{0,8}$'
 then raise exception 'invalid_receipt_amount'; end if;
 insert into corporate_private.till_receipt_keys values(upper(trim(new.reference))) on conflict do nothing;
 if not found then raise exception 'receipt_already_recorded'; end if;
 return new;
end;$$;
revoke all on function corporate_private.guard_till_receipt() from public,anon,authenticated;
create trigger guard_till_receipt before insert on corporate_private.stock_operations
 for each row when (new.action='till_sale') execute function corporate_private.guard_till_receipt();

create function corporate_private.daily_reconciliation(day date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 starts timestamptz:=day::timestamp at time zone 'Africa/Johannesburg';
 ends timestamptz:=(day+1)::timestamp at time zone 'Africa/Johannesburg';
begin
 if not corporate_private.is_admin() then raise exception 'Store administrator required'; end if;
 if day is null then raise exception 'Choose a trading date'; end if;
 return jsonb_build_object(
 'till',coalesce((select jsonb_agg(jsonb_build_object('reference',reference,'cents',(details->>'receipt_cents')::bigint,'lines',lines) order by created_at,id)
  from corporate_private.stock_operations where action='till_sale' and created_at>=starts and created_at<ends),'[]'),
 'payments',coalesce((select jsonb_agg(jsonb_build_object('reference',provider_payment_id,'order_id',order_id,'kind',event_type,'lines',(select jsonb_agg(jsonb_build_object('sku',i.sku,'quantity',i.quantity) order by i.sku) from public.corporate_shop_order_items i where i.order_id=e.order_id),'cents',coalesce(details->>'amount_cents',details->>'received_amount_cents')::bigint) order by created_at,id)
  from corporate_private.shop_payment_events e where created_at>=starts and created_at<ends and event_type in ('payment_confirmed','late_payment_received','payment_amount_mismatch','duplicate_payment_received')),'[]'),
 'refunds',coalesce((select jsonb_agg(jsonb_build_object('order_id',o.id,'reference',o.payfast_payment_id,'cents',o.total_cents) order by e.created_at)
  from corporate_private.store_events e join public.corporate_shop_orders o on o.id::text=e.subject
  where e.created_at>=starts and e.created_at<ends and e.event_type='shop_fulfilment_updated' and e.details->>'fulfilment_status'='refunded'),'[]'),
 'movements',coalesce((select jsonb_agg(jsonb_build_object('sku',sku,'before',old_stock,'after',new_stock,'reason',reason,'note',note) order by created_at,id)
  from corporate_private.stock_movements where created_at>=starts and created_at<ends),'[]'),
 'warehouse',coalesce((select jsonb_agg(jsonb_build_object('reference',reference,'action',action,'lines',lines) order by created_at,id)
  from corporate_private.stock_operations where created_at>=starts and created_at<ends and action not in ('variant','till_sale')),'[]'));
end;$$;
create function public.corporate_daily_reconciliation(day date) returns jsonb language sql security invoker set search_path=''
as $$select corporate_private.daily_reconciliation(day)$$;
revoke all on function corporate_private.daily_reconciliation(date),public.corporate_daily_reconciliation(date) from public,anon;
grant execute on function corporate_private.daily_reconciliation(date),public.corporate_daily_reconciliation(date) to authenticated;
