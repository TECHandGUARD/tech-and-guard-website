begin;
insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values(gen_random_uuid(),'parcel-import@example.invalid',now(),'{}','{}');
insert into corporate_private.staff_grants(email,staff_role) values('parcel-import@example.invalid','staff');
insert into public.corporate_products(sku,title,price_cents,stock) values('__parcel_import','Import fixture',100,7);
select set_config('request.jwt.claim.sub',(select id::text from auth.users where email='parcel-import@example.invalid'),true);
set local role authenticated;
do $$
declare
 parcel jsonb:='{"channel":"Amazon","order_ref":"__fixture","supplier":"Syntech","parcel_ref":"P1","lines":[{"sku":"__parcel_import","quantity":2}]}';
begin
 if public.corporate_import_direct_shipments(jsonb_build_array(parcel))<>'{"added":1,"existing":0}'::jsonb then raise exception 'Expected new parcel'; end if;
 if public.corporate_import_direct_shipments(jsonb_build_array(parcel))<>'{"added":0,"existing":1}'::jsonb then raise exception 'Duplicate import'; end if;
 begin
  perform public.corporate_import_direct_shipments(jsonb_build_array(parcel||'{"channel":"Makro"}',parcel||'{"lines":[]}'));
  raise exception 'Conflicting parcel accepted';
 exception when others then if sqlerrm<>'parcel_import_conflict' then raise; end if; end;
 if jsonb_array_length(public.corporate_direct_shipment_list(0,'__fixture'))<>1 then raise exception 'Partial batch saved'; end if;
 if (select stock from public.corporate_products where sku='__parcel_import')<>7 then raise exception 'Stock changed'; end if;
end;$$;
rollback;
