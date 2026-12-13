-- Store stock is the existing shared till/web pool. Warehouse counts start at zero.
create table corporate_private.warehouse_skus (
  sku text primary key references public.corporate_products(sku),
  on_hand integer not null default 0 check (on_hand between 0 and 1000000),
  allocated integer not null default 0 check (allocated between 0 and on_hand),
  family text not null default '', size text not null default '', colour text not null default ''
);
create table corporate_private.stock_operations (
  id uuid primary key, actor uuid not null, action text not null, details jsonb not null,
  reference text not null, department text not null, lines jsonb not null,
  reservation uuid unique references corporate_private.stock_operations(id),
  created_at timestamptz not null default clock_timestamp()
);
create index stock_operations_date on corporate_private.stock_operations(created_at desc);
alter table corporate_private.warehouse_skus enable row level security;
alter table corporate_private.stock_operations enable row level security;
revoke all on corporate_private.warehouse_skus, corporate_private.stock_operations from public, anon, authenticated;

create function corporate_private.stock_operation(request_id uuid, command jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  op text := command->>'action';
  ref text := trim(command->>'reference');
  dept text := trim(coalesce(command->>'department',''));
  items jsonb := command->'lines';
  previous corporate_private.stock_operations;
  original corporate_private.stock_operations;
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
    if not found or exists(select 1 from corporate_private.stock_operations where reservation=original.id)
      then raise exception 'stock_order_closed'; end if;
    items:=original.lines; dept:=original.department; ref:=original.reference;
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

create function corporate_private.stock_workspace(page_offset integer default 0) returns jsonb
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
      (select o.id,o.action,o.reference,o.department,o.lines,o.created_at,
       exists(select 1 from corporate_private.stock_operations t where t.reservation=o.id) closed
       from corporate_private.stock_operations o order by o.created_at desc,o.id limit 50 offset page_offset) h),'[]'::jsonb));
end;$$;
create function public.corporate_stock_operation(request_id uuid,command jsonb) returns uuid
language sql security invoker set search_path='' as $$select corporate_private.stock_operation(request_id,command)$$;
create function public.corporate_stock_workspace(page_offset integer default 0) returns jsonb
language sql security invoker set search_path='' as $$select corporate_private.stock_workspace(page_offset)$$;
revoke all on function corporate_private.stock_operation(uuid,jsonb),public.corporate_stock_operation(uuid,jsonb),
  corporate_private.stock_workspace(integer),public.corporate_stock_workspace(integer) from public,anon;
grant execute on function corporate_private.stock_operation(uuid,jsonb),public.corporate_stock_operation(uuid,jsonb),
  corporate_private.stock_workspace(integer),public.corporate_stock_workspace(integer) to authenticated;
