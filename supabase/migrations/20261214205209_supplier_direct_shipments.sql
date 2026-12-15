create table corporate_private.direct_shipments (
 id uuid primary key,
 channel text not null check(channel in ('Tech & Guard','Makro','Takealot','Amazon')),
 order_ref text not null, supplier text not null, parcel_ref text not null,
 lines jsonb not null, carrier text, tracking text,
 status text not null default 'Awaiting dispatch' check(status in ('Awaiting dispatch','Dispatched','Delivered','Cancelled')),
 created_by uuid not null, updated_by uuid not null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index direct_parcel_unique on corporate_private.direct_shipments(channel,lower(order_ref),lower(supplier),lower(parcel_ref));
create index direct_parcel_latest on corporate_private.direct_shipments(created_at desc,id);
alter table corporate_private.direct_shipments enable row level security;
revoke all on corporate_private.direct_shipments from public,anon,authenticated;

create function corporate_private.direct_shipment_save(parcel_id uuid, details jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 parcel corporate_private.direct_shipments;
 op text:=details->>'action';
 sale text:=details->>'channel'; ref text:=trim(details->>'order_ref');
 source text:=trim(details->>'supplier'); parcel_ref_text text:=trim(details->>'parcel_ref');
 courier text:=trim(details->>'carrier'); tracking_ref text:=trim(details->>'tracking');
 items jsonb:=details->'lines';
begin
 if not corporate_private.is_admin() or auth.uid() is null then raise exception 'Store administrator required'; end if;
 if parcel_id is null then raise exception 'invalid_parcel'; end if;
 perform pg_advisory_xact_lock(hashtextextended(parcel_id::text,65));
 select * into parcel from corporate_private.direct_shipments where id=parcel_id for update;
 if op='open' then
  if sale is null or sale not in ('Tech & Guard','Makro','Takealot','Amazon')
   or coalesce(length(ref),0) not between 1 and 120 or coalesce(length(source),0) not between 1 and 120
   or coalesce(length(parcel_ref_text),0) not between 1 and 120 or jsonb_typeof(items) is distinct from 'array'
  then raise exception 'invalid_parcel'; end if;
  if jsonb_array_length(items) not between 1 and 100 or
   (select count(distinct x->>'sku') from jsonb_array_elements(items) x)<>jsonb_array_length(items)
   or exists(select from jsonb_array_elements(items) x where coalesce(x->>'quantity','') !~ '^[1-9][0-9]{0,5}$'
    or not exists(select from public.corporate_products p where p.sku=x->>'sku'))
  then raise exception 'invalid_parcel'; end if;
  if parcel.id is not null then
   if (parcel.channel,parcel.order_ref,parcel.supplier,parcel.parcel_ref,parcel.lines,parcel.created_by)
    is not distinct from (sale,ref,source,parcel_ref_text,items,auth.uid()) then return parcel_id; end if;
   raise exception 'request_changed';
  end if;
  insert into corporate_private.direct_shipments(id,channel,order_ref,supplier,parcel_ref,lines,created_by,updated_by)
  values(parcel_id,sale,ref,source,parcel_ref_text,items,auth.uid(),auth.uid()) on conflict do nothing;
  if not found then raise exception 'duplicate_parcel'; end if;
 elsif op='Dispatched' then
  if coalesce(length(courier),0) not between 1 and 120 or coalesce(length(tracking_ref),0) not between 1 and 120 then raise exception 'invalid_parcel'; end if;
  if parcel.status in ('Dispatched','Delivered') and parcel.carrier=courier and parcel.tracking=tracking_ref then return parcel_id; end if;
  if parcel.status is distinct from 'Awaiting dispatch' then raise exception 'parcel_changed'; end if;
  update corporate_private.direct_shipments set status=op,carrier=courier,tracking=tracking_ref,updated_by=auth.uid(),updated_at=now() where id=parcel_id;
 elsif op in ('Delivered','Cancelled') then
  if parcel.status=op then return parcel_id; end if;
  if parcel.status is distinct from (case op when 'Delivered' then 'Dispatched' else 'Awaiting dispatch' end)
  then raise exception 'parcel_changed'; end if;
  update corporate_private.direct_shipments set status=op,updated_by=auth.uid(),updated_at=now() where id=parcel_id;
 else raise exception 'invalid_parcel';
 end if;
 return parcel_id;
end;$$;

create function corporate_private.direct_shipment_list(page_offset integer, order_reference text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not corporate_private.is_admin() or auth.uid() is null then raise exception 'Store administrator required'; end if;
 if page_offset is null or page_offset<0 then raise exception 'invalid_parcel'; end if;
 return coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at desc,s.id) from (
  select id,channel,order_ref,supplier,parcel_ref,lines,status,carrier,tracking,created_at from corporate_private.direct_shipments
  where nullif(trim(order_reference),'') is null or lower(order_ref)=lower(trim(order_reference))
  order by created_at desc,id limit 25 offset page_offset) s),'[]');
end;$$;
create function public.corporate_direct_shipment_save(parcel_id uuid,details jsonb) returns uuid language sql security invoker set search_path='' as $$select corporate_private.direct_shipment_save(parcel_id,details)$$;
create function public.corporate_direct_shipment_list(page_offset integer,order_reference text) returns jsonb language sql security invoker set search_path='' as $$select corporate_private.direct_shipment_list(page_offset,order_reference)$$;
revoke all on function public.corporate_direct_shipment_save(uuid,jsonb),corporate_private.direct_shipment_save(uuid,jsonb),public.corporate_direct_shipment_list(integer,text),corporate_private.direct_shipment_list(integer,text) from public,anon;
grant execute on function public.corporate_direct_shipment_save(uuid,jsonb),corporate_private.direct_shipment_save(uuid,jsonb),public.corporate_direct_shipment_list(integer,text),corporate_private.direct_shipment_list(integer,text) to authenticated;
