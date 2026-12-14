-- Each fulfilment or release remains an immutable child of its original order.
alter table corporate_private.stock_operations drop constraint stock_operations_reservation_key;
create index stock_operations_reservation_idx on corporate_private.stock_operations(reservation) where reservation is not null;

create function corporate_private.remaining_order_lines(parent uuid, ordered jsonb) returns jsonb
language sql stable set search_path='' as $$
 with used as (
   select l->>'sku' sku, sum((l->>'quantity')::integer) qty
   from corporate_private.stock_operations o cross join lateral jsonb_array_elements(o.lines) l
   where o.reservation=parent group by l->>'sku'
 ), balance as (
   select l->>'sku' sku, (l->>'quantity')::integer-coalesce(u.qty,0) quantity,ord
   from jsonb_array_elements(ordered) with ordinality as line(l,ord)
   left join used u on u.sku=l->>'sku'
 )
 select coalesce(jsonb_agg(jsonb_build_object('sku',sku,'quantity',quantity) order by ord)
   filter(where quantity>0),'[]'::jsonb) from balance
$$;
revoke all on function corporate_private.remaining_order_lines(uuid,jsonb) from public,anon,authenticated;

create or replace function corporate_private.stock_operation(request_id uuid, command jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  op text := command->>'action';
  ref text := trim(command->>'reference');
  dept text := trim(coalesce(command->>'department',''));
  items jsonb := command->'lines';
  previous corporate_private.stock_operations;
  original corporate_private.stock_operations; outstanding jsonb;
  entry jsonb; product public.corporate_products; warehouse corporate_private.warehouse_skus;
  qty integer; holds bigint; shop_delta integer; warehouse_delta integer; allocated_delta integer;
begin
  if not corporate_private.is_admin() then raise exception 'Store administrator required'; end if;
  if request_id is null or op is null or op not in ('receive','warehouse_count','to_shop','to_warehouse','till_sale','reserve','dispatch','cancel','variant')
    then raise exception 'invalid_stock_operation'; end if;
  perform pg_advisory_xact_lock(hashtextextended(request_id::text,42));
  select * into previous from corporate_private.stock_operations where id=request_id;
  if found then
    if previous.actor=auth.uid() and previous.details=command then return request_id; end if;
    raise exception 'request_changed';
  end if;
  if op in ('dispatch','cancel') then
    select * into original from corporate_private.stock_operations where id=(command->>'reservation')::uuid and action='reserve' for update;
    if not found then raise exception 'stock_order_closed'; end if;
    outstanding:=corporate_private.remaining_order_lines(original.id,original.lines);
    if outstanding='[]'::jsonb then raise exception 'stock_order_closed'; end if;
    -- Older clients omit lines and dispatch or release the entire outstanding balance.
    if op='cancel' or not (command ? 'lines') then items:=outstanding; end if;
    dept:=original.department; ref:=original.reference;
  end if;
  if coalesce(length(ref),0) not between 1 and 120 or length(dept)>120 or (op='reserve' and dept='')
    or jsonb_typeof(items) is distinct from 'array' then raise exception 'invalid_stock_operation'; end if;
  if jsonb_array_length(items) not between 1 and 100 or
    (select count(distinct x->>'sku') from jsonb_array_elements(items) x)<>jsonb_array_length(items)
    then raise exception 'invalid_stock_operation'; end if;

  -- All channels lock product rows first, in SKU order, including paid checkout.
  for entry in select value from jsonb_array_elements(items) order by value->>'sku' loop
    select * into product from public.corporate_products where sku=entry->>'sku' for update;
    if not found then raise exception 'invalid_product'; end if;
    insert into corporate_private.warehouse_skus(sku) values(product.sku) on conflict do nothing;
    select * into warehouse from corporate_private.warehouse_skus where sku=product.sku for update;
    if op='variant' then
      if jsonb_array_length(items)<>1 or coalesce(length(trim(command->>'family')),0) not between 1 and 120
        or length(coalesce(command->>'size',''))>80 or length(coalesce(command->>'colour',''))>80 then raise exception 'invalid_stock_operation'; end if;
      update corporate_private.warehouse_skus set family=trim(command->>'family'),size=trim(coalesce(command->>'size','')),colour=trim(coalesce(command->>'colour','')) where sku=product.sku;
      continue;
    end if;
    if coalesce(entry->>'quantity','') !~ '^(0|[1-9][0-9]{0,5})$' or (entry->>'quantity'='0' and op<>'warehouse_count') then raise exception 'invalid_stock_operation'; end if;
    if op='warehouse_count' and (entry->>'expected_on_hand') is distinct from warehouse.on_hand::text then raise exception 'record_changed'; end if;
    qty:=(entry->>'quantity')::integer;
    if op in ('dispatch','cancel') and not exists (
      select 1 from jsonb_array_elements(outstanding) l
      where l->>'sku'=product.sku and (l->>'quantity')::integer>=qty
    ) then raise exception 'order_quantity_exceeded'; end if;
    shop_delta:=case when op='to_shop' then qty when op in ('to_warehouse','till_sale') then -qty else 0 end;
    warehouse_delta:=case when op='warehouse_count' then qty-warehouse.on_hand when op in ('receive','to_warehouse') then qty when op in ('to_shop','dispatch') then -qty else 0 end;
    allocated_delta:=case when op='reserve' then qty when op in ('dispatch','cancel') then -qty else 0 end;
    if warehouse.on_hand+warehouse_delta not between 0 and 1000000 or
       warehouse.allocated+allocated_delta not between 0 and warehouse.on_hand+warehouse_delta then raise exception 'warehouse_short'; end if;
    if shop_delta<>0 then
      if product.stock is null then raise exception 'stock_unknown'; end if;
      select coalesce(sum(i.quantity),0) into holds from public.corporate_shop_order_items i
        join public.corporate_shop_orders o on i.order_id=o.id
        where i.sku=product.sku and o.payment_status='pending' and o.reservation_expires_at>now();
      if product.stock+shop_delta not between 0 and 1000000 or (shop_delta<0 and product.stock+shop_delta<holds) then raise exception 'shop_short'; end if;
      perform set_config('corporate.stock_context',jsonb_build_object('reason',op,'note',ref)::text,true);
      update public.corporate_products set stock=stock+shop_delta,updated_at=clock_timestamp() where sku=product.sku;
      perform set_config('corporate.stock_context','',true);
    end if;
    update corporate_private.warehouse_skus set on_hand=on_hand+warehouse_delta,allocated=allocated+allocated_delta where sku=product.sku;
  end loop;
  insert into corporate_private.stock_operations(id,actor,action,details,reference,department,lines,reservation)
    values(request_id,auth.uid(),op,command,ref,dept,items,original.id);
  return request_id;
end;$$;

create or replace function corporate_private.stock_workspace(page_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not corporate_private.is_admin() then raise exception 'Store administrator required'; end if;
  if page_offset is null or page_offset<0 then raise exception 'invalid_stock_operation'; end if;
  return jsonb_build_object(
    'balances',coalesce((select jsonb_agg(to_jsonb(w)) from corporate_private.warehouse_skus w),'[]'::jsonb),
    'holds',coalesce((select jsonb_object_agg(h.sku,h.qty) from
      (select i.sku,sum(i.quantity) qty from public.corporate_shop_order_items i join public.corporate_shop_orders o on o.id=i.order_id
       where o.payment_status='pending' and o.reservation_expires_at>now() group by i.sku) h),'{}'::jsonb),
    'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id) from
      (select o.id,o.action,o.reference,o.department,o.lines,o.created_at,b.remaining,
       coalesce(b.remaining='[]'::jsonb,false) closed
       from (select * from corporate_private.stock_operations order by created_at desc,id limit 50 offset page_offset) o
       left join lateral (select corporate_private.remaining_order_lines(o.id,o.lines) remaining where o.action='reserve') b on true) h),'[]'::jsonb));
end;$$;
