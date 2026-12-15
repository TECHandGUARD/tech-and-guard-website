create table corporate_private.delivery_services (
 name text primary key check (name=btrim(name) and length(name) between 1 and 120),
 added_by uuid, created_at timestamptz not null default now()
);
create unique index delivery_service_name on corporate_private.delivery_services(lower(name));
insert into corporate_private.delivery_services(name) values ('The Courier Guy');
create table corporate_private.shop_waybills (
 order_id uuid primary key references public.corporate_shop_orders(id),
 carrier text not null references corporate_private.delivery_services(name),
 waybill text not null check(length(waybill) between 1 and 120),
 actor uuid not null, created_at timestamptz not null default now()
);
alter table corporate_private.delivery_services enable row level security;
alter table corporate_private.shop_waybills enable row level security;
revoke all on corporate_private.delivery_services,corporate_private.shop_waybills from public,anon,authenticated;

create function corporate_private.delivery_service_list(new_name text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not corporate_private.is_admin() then raise exception 'Store administrator required'; end if;
 if new_name is not null then
  if length(trim(new_name)) not between 1 and 120 or new_name ~ '[[:cntrl:]]' then raise exception 'invalid_delivery_service'; end if;
  insert into corporate_private.delivery_services(name,added_by) values(trim(new_name),auth.uid()) on conflict do nothing;
 end if;
 return (select jsonb_agg(name order by name) from corporate_private.delivery_services);
end;$$;
create function public.corporate_delivery_services(new_name text default null) returns jsonb language sql security invoker set search_path='' as $$select corporate_private.delivery_service_list(new_name)$$;

create function corporate_private.dispatch_with_waybill(p_order_id uuid,p_expected_updated_at timestamptz,p_carrier text,p_waybill text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 result jsonb; order_row public.corporate_shop_orders; prior corporate_private.shop_waybills;
begin
 if auth.uid() is null or not corporate_private.is_admin() then raise exception 'Store administrator required'; end if;
 select * into order_row from public.corporate_shop_orders where id=p_order_id for update;
 if not found or order_row.fulfilment_method<>'delivery' or order_row.payment_status<>'paid' then raise exception 'invalid_shop_order'; end if;
 if coalesce(length(trim(p_waybill)),0) not between 1 and 120 or p_waybill ~ '[[:cntrl:]]' or not exists(select from corporate_private.delivery_services where name=p_carrier) then raise exception 'invalid_waybill'; end if;
 select * into prior from corporate_private.shop_waybills where order_id=p_order_id;
 if found then
  if prior.carrier=p_carrier and prior.waybill=trim(p_waybill) and order_row.fulfilment_status in ('dispatched','delivered') then return jsonb_build_object('id',p_order_id); end if;
  raise exception 'record_changed';
 end if;
 result:=corporate_private.update_shop_fulfilment(p_order_id,'dispatched',p_expected_updated_at);
 insert into corporate_private.shop_waybills(order_id,carrier,waybill,actor) values(p_order_id,p_carrier,trim(p_waybill),auth.uid());
 return result;
end;$$;
create function public.corporate_dispatch_with_waybill(p_order_id uuid,p_expected_updated_at timestamptz,p_carrier text,p_waybill text) returns jsonb language sql security invoker set search_path='' as $$select corporate_private.dispatch_with_waybill(p_order_id,p_expected_updated_at,p_carrier,p_waybill)$$;
create function corporate_private.orders_with_waybills(p_limit integer) returns jsonb language sql security definer set search_path='' as $$
 select coalesce(jsonb_agg(case when w.order_id is null then o else o||jsonb_build_object('carrier',w.carrier,'waybill',w.waybill) end order by pos),'[]'::jsonb)
 from jsonb_array_elements(corporate_private.list_shop_orders(p_limit)) with ordinality orders(o,pos)
 left join corporate_private.shop_waybills w on w.order_id=(o->>'id')::uuid
$$;
create or replace function public.corporate_list_shop_orders(p_limit integer default 100) returns jsonb language sql security invoker set search_path='' as $$select corporate_private.orders_with_waybills(p_limit)$$;
revoke all on function corporate_private.delivery_service_list(text),public.corporate_delivery_services(text),corporate_private.dispatch_with_waybill(uuid,timestamptz,text,text),public.corporate_dispatch_with_waybill(uuid,timestamptz,text,text),corporate_private.orders_with_waybills(integer) from public,anon;
grant execute on function corporate_private.delivery_service_list(text),public.corporate_delivery_services(text),corporate_private.dispatch_with_waybill(uuid,timestamptz,text,text),public.corporate_dispatch_with_waybill(uuid,timestamptz,text,text),corporate_private.orders_with_waybills(integer) to authenticated;
