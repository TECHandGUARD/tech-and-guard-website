begin;
insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values(gen_random_uuid(),'warehouse-fixture@example.invalid',now(),'{}','{}');
insert into corporate_private.staff_grants(email,staff_role) values('warehouse-fixture@example.invalid','staff');
insert into public.corporate_products(sku,title,price_cents,stock) values('__ops_a','Medium',1000,4),('__ops_b','Large',1000,2);
with checkout as (
 insert into public.corporate_shop_orders(checkout_key,request_fingerprint,access_token_hash,ip_hash,customer_name,email,phone,fulfilment_method,fulfilment_cents,subtotal_cents,total_cents,terms_version,reservation_expires_at)
 values(gen_random_uuid(),'fixture',repeat('a',64),repeat('b',64),'Fixture','test@example.invalid','00000000','collection',0,1000,1000,'fixture',now()+interval '10 minutes') returning id)
insert into public.corporate_shop_order_items(order_id,sku,title,quantity,unit_price_cents) select id,'__ops_a','Medium',1,1000 from checkout;
select set_config('request.jwt.claim.sub',(select id::text from auth.users where email='warehouse-fixture@example.invalid'),true);
set local role authenticated;
do $$
declare
  lines jsonb:='[{"sku":"__ops_a","quantity":3},{"sku":"__ops_b","quantity":2}]';
  command jsonb:=jsonb_build_object('action','receive','reference','Delivery 7','lines',lines);
  k uuid:=gen_random_uuid(); reservation uuid; snapshot jsonb; row_a jsonb;
begin
  begin perform public.corporate_stock_operation(gen_random_uuid(),command||'{"action":"till_sale","lines":[{"sku":"__ops_a","quantity":4}]}');raise exception 'checkout hold consumed';exception when others then if sqlerrm<>'shop_short' then raise;end if;end;
  perform public.corporate_stock_operation(k,command);
  perform public.corporate_stock_operation(k,command);
  begin perform public.corporate_stock_operation(k,command||'{"reference":"Changed"}');raise exception 'retry changed';exception when others then if sqlerrm<>'request_changed' then raise;end if;end;
  reservation:=public.corporate_stock_operation(gen_random_uuid(),command||'{"action":"reserve","department":"Science"}');
  begin perform public.corporate_stock_operation(gen_random_uuid(),command||'{"action":"to_shop"}');raise exception 'reserved units transferred';exception when others then if sqlerrm<>'warehouse_short' then raise;end if;end;
  perform public.corporate_stock_operation(gen_random_uuid(),jsonb_build_object('action','cancel','reservation',reservation));
  reservation:=public.corporate_stock_operation(gen_random_uuid(),command||'{"action":"reserve","department":"Law"}');
  perform public.corporate_stock_operation(gen_random_uuid(),jsonb_build_object('action','dispatch','reservation',reservation));
  begin perform public.corporate_stock_operation(gen_random_uuid(),jsonb_build_object('action','cancel','reservation',reservation));raise exception 'dispatched twice';exception when others then if sqlerrm<>'stock_order_closed' then raise;end if;end;
  perform public.corporate_stock_operation(gen_random_uuid(),command||'{"action":"to_warehouse"}');
  begin perform public.corporate_stock_operation(gen_random_uuid(),command||'{"action":"to_shop","lines":[{"sku":"__ops_a","quantity":1},{"sku":"__ops_b","quantity":5}]}');raise exception 'partial transfer';exception when others then if sqlerrm<>'warehouse_short' then raise;end if;end;
  perform public.corporate_stock_operation(gen_random_uuid(),command||'{"action":"to_shop"}');
  perform public.corporate_stock_operation(gen_random_uuid(),command||'{"action":"till_sale"}');
  perform public.corporate_stock_operation(gen_random_uuid(),command||'{"action":"variant","family":"Hoodies","size":"M","lines":[{"sku":"__ops_a","quantity":1}]}');
  snapshot:=public.corporate_stock_workspace();
  select value into row_a from jsonb_array_elements(snapshot->'balances') where value->>'sku'='__ops_a';
  if row_a is null or row_a->>'on_hand'<>'0' or row_a->>'allocated'<>'0' or row_a->>'size'<>'M' then raise exception 'wrong warehouse balance';end if;
  if (select stock from public.corporate_products where sku='__ops_a')<>1 then raise exception 'wrong shop balance';end if;
end;$$;
reset role;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
set local role authenticated;
do $$begin
 begin perform public.corporate_stock_workspace();raise exception 'Buyer read accepted';exception when others then if sqlerrm<>'Store administrator required' then raise;end if;end;
 begin perform public.corporate_stock_operation(gen_random_uuid(),'{}');raise exception 'Buyer write accepted';exception when others then if sqlerrm<>'Store administrator required' then raise;end if;end;
end;$$;
reset role;
rollback;
