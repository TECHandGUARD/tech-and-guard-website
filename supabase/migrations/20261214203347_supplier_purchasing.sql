create table corporate_private.purchase_orders (
 id uuid primary key, supplier text not null, reference text not null,
 expected_on date, lines jsonb not null, actor uuid not null,
 created_at timestamptz not null default clock_timestamp(), closed_at timestamptz, closed_by uuid
);
create unique index purchase_orders_supplier_reference on corporate_private.purchase_orders(lower(supplier), lower(reference));
create table corporate_private.purchase_receipts (
 id uuid primary key references corporate_private.stock_operations(id), order_id uuid not null references corporate_private.purchase_orders(id),
 sku text not null, quantity integer not null check(quantity>0), delivery_note text not null, actor uuid not null
);
create unique index purchase_receipt_note_sku on corporate_private.purchase_receipts(order_id,lower(delivery_note),sku);
alter table corporate_private.purchase_orders enable row level security;
alter table corporate_private.purchase_receipts enable row level security;
revoke all on corporate_private.purchase_orders,corporate_private.purchase_receipts from public,anon,authenticated;

create function corporate_private.purchase_action(key uuid,cmd jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare po corporate_private.purchase_orders; prior corporate_private.purchase_receipts; l jsonb; ordered integer; received bigint; qty integer;
 supplier_name text:=trim(cmd->>'supplier'); ref text:=trim(cmd->>'reference'); note text:=trim(cmd->>'delivery_note');
 eta date:=nullif(cmd->>'expected_on','')::date;
begin
 if not corporate_private.is_admin() then raise exception 'Store administrator required';end if;
 if key is null then raise exception 'invalid_purchase';end if;
 perform pg_advisory_xact_lock(hashtextextended(key::text,57));
 if cmd->>'action'='open' then
  if coalesce(length(supplier_name),0) not between 1 and 120 or coalesce(length(ref),0) not between 1 and 120
   or jsonb_typeof(cmd->'lines') is distinct from 'array' then raise exception 'invalid_purchase';end if;
  if jsonb_array_length(cmd->'lines') not between 1 and 100 or
    (select count(distinct x->>'sku') from jsonb_array_elements(cmd->'lines') x)<>jsonb_array_length(cmd->'lines') then raise exception 'invalid_purchase';end if;
  for l in select value from jsonb_array_elements(cmd->'lines') loop
   if coalesce(l->>'quantity','') !~ '^[1-9][0-9]{0,5}$' or not exists(select from public.corporate_products p where p.sku=l->>'sku') then raise exception 'invalid_purchase';end if;
  end loop;
  select * into po from corporate_private.purchase_orders where id=key;
  if found then
   if po.actor=auth.uid() and po.supplier=supplier_name and po.reference=ref and po.lines=cmd->'lines' and po.expected_on is not distinct from eta then return key;end if;
   raise exception 'request_changed';
  end if;
  insert into corporate_private.purchase_orders(id,supplier,reference,expected_on,lines,actor) values(key,supplier_name,ref,eta,cmd->'lines',auth.uid()) on conflict do nothing;
  if not found then raise exception 'purchase_reference_used';end if;
  return key;
 end if;
 select * into po from corporate_private.purchase_orders where id=(cmd->>'order_id')::uuid for update;
 if not found then raise exception 'invalid_purchase';end if;
 if cmd->>'action'='close' then
  update corporate_private.purchase_orders set closed_at=clock_timestamp(),closed_by=auth.uid() where id=po.id and closed_at is null;
  return po.id;
 end if;
 if cmd->>'action' is distinct from 'receive' or coalesce(length(note),0) not between 1 and 120 or coalesce(cmd->>'quantity','') !~ '^[1-9][0-9]{0,5}$' then raise exception 'invalid_purchase';end if;
 qty:=(cmd->>'quantity')::integer;
 select * into prior from corporate_private.purchase_receipts where id=key;
 if found then
  if prior.actor=auth.uid() and prior.order_id=po.id and prior.sku=cmd->>'sku' and prior.quantity=qty and prior.delivery_note=note then return key;end if;
  raise exception 'request_changed';
 end if;
 if po.closed_at is not null then raise exception 'purchase_closed';end if;
 select (x->>'quantity')::integer into ordered from jsonb_array_elements(po.lines) x where x->>'sku'=cmd->>'sku';
 select coalesce(sum(quantity),0) into received from corporate_private.purchase_receipts where order_id=po.id and sku=cmd->>'sku';
 if ordered is null or qty>ordered-received then raise exception 'purchase_excess';end if;
 perform corporate_private.stock_operation(key,jsonb_build_object('action','receive','reference',po.reference,'purchase_order',po.id,'delivery_note',note,'lines',jsonb_build_array(jsonb_build_object('sku',cmd->>'sku','quantity',qty))));
 insert into corporate_private.purchase_receipts values(key,po.id,cmd->>'sku',qty,note,auth.uid()) on conflict do nothing;
 if not found then raise exception 'purchase_delivery_used';end if;
 return key;
end;$$;
create function corporate_private.purchase_list(page_offset integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not corporate_private.is_admin() then raise exception 'Store administrator required';end if;
 if page_offset is null or page_offset<0 then raise exception 'invalid_purchase';end if;
 return coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc,p.id) from (
 select o.id,o.supplier,o.reference,o.expected_on,o.created_at,o.closed_at,
 (select jsonb_agg(jsonb_build_object('sku',x->>'sku','ordered',(x->>'quantity')::integer,'received',coalesce((select sum(r.quantity) from corporate_private.purchase_receipts r where r.order_id=o.id and r.sku=x->>'sku'),0)) order by ord)
 from jsonb_array_elements(o.lines) with ordinality as a(x,ord)) lines
 from corporate_private.purchase_orders o order by o.created_at desc,o.id limit 50 offset page_offset) p),'[]'::jsonb);
end;$$;
create function public.corporate_purchase_action(key uuid,cmd jsonb) returns uuid language sql security invoker set search_path='' as $$select corporate_private.purchase_action(key,cmd)$$;
create function public.corporate_purchase_list(page_offset integer default 0) returns jsonb language sql security invoker set search_path='' as $$select corporate_private.purchase_list(page_offset)$$;
revoke all on function corporate_private.purchase_action(uuid,jsonb),public.corporate_purchase_action(uuid,jsonb),corporate_private.purchase_list(integer),public.corporate_purchase_list(integer) from public,anon;
grant execute on function corporate_private.purchase_action(uuid,jsonb),public.corporate_purchase_action(uuid,jsonb),corporate_private.purchase_list(integer),public.corporate_purchase_list(integer) to authenticated;
