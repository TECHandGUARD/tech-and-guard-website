create function corporate_private.import_direct_shipments(parcels jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 item jsonb;
 prior_lines jsonb;
 added integer:=0;
 existing integer:=0;
begin
 if auth.uid() is null or not corporate_private.is_admin() then raise exception 'Store administrator required'; end if;
 if jsonb_typeof(parcels) is distinct from 'array' then raise exception 'invalid_parcel_batch'; end if;
 if jsonb_array_length(parcels) not between 1 and 50 or octet_length(parcels::text)>524288 then raise exception 'invalid_parcel_batch'; end if;
 -- Serialise bulk imports so two staff importing the same file get consistent totals.
 perform pg_advisory_xact_lock(217948,35);
 for item in select value from jsonb_array_elements(parcels) loop
  if jsonb_typeof(item->'lines') is distinct from 'array' then raise exception 'invalid_parcel'; end if;
  select s.lines into prior_lines from corporate_private.direct_shipments s
   where s.channel=item->>'channel' and lower(s.order_ref)=lower(trim(item->>'order_ref'))
    and lower(s.supplier)=lower(trim(item->>'supplier')) and lower(s.parcel_ref)=lower(trim(item->>'parcel_ref'));
  if found then
   if jsonb_array_length(prior_lines)<>jsonb_array_length(item->'lines') or not (prior_lines @> (item->'lines') and prior_lines <@ (item->'lines'))
    then raise exception 'parcel_import_conflict'; end if;
   existing:=existing+1;
  else
   perform corporate_private.direct_shipment_save(gen_random_uuid(),item||jsonb_build_object('action','open'));
   added:=added+1;
  end if;
 end loop;
 return jsonb_build_object('added',added,'existing',existing);
end;$$;
create function public.corporate_import_direct_shipments(parcels jsonb) returns jsonb language sql security invoker set search_path='' as $$select corporate_private.import_direct_shipments(parcels)$$;
revoke all on function corporate_private.import_direct_shipments(jsonb),public.corporate_import_direct_shipments(jsonb) from public,anon;
grant execute on function corporate_private.import_direct_shipments(jsonb),public.corporate_import_direct_shipments(jsonb) to authenticated;
