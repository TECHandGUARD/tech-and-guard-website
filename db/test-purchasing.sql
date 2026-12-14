begin;
insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data) values(gen_random_uuid(),'po-fixture@example.invalid',now(),'{}','{}');
insert into corporate_private.staff_grants(email,staff_role) values('po-fixture@example.invalid','staff');
insert into public.corporate_products(sku,title,price_cents,stock) values('__po_m','Pilot M',100,5),('__po_l','Pilot L',100,0);
select set_config('request.jwt.claim.sub',(select id::text from auth.users where email='po-fixture@example.invalid'),true);
set local role authenticated;
do $$
declare
 po uuid:=gen_random_uuid(); receipt uuid:=gen_random_uuid(); order_cmd jsonb:='{"action":"open","reference":"PO-009","supplier":"Syntech","lines":[{"sku":"__po_m","quantity":10},{"sku":"__po_l","quantity":5}]}';
 cmd jsonb:=jsonb_build_object('action','receive','delivery_note','DN-1','quantity',4,'sku','__po_m','order_id',po); summary jsonb;
begin
 perform public.corporate_purchase_action(po,order_cmd);
 perform public.corporate_purchase_action(po,order_cmd);
 if public.corporate_stock_workspace()->'balances' @> '[{"sku":"__po_m"}]' then raise exception 'Order inflated stock';end if;
 perform public.corporate_purchase_action(receipt,cmd);
 perform public.corporate_purchase_action(receipt,cmd);
 begin perform public.corporate_purchase_action(gen_random_uuid(),cmd);raise exception 'Duplicate delivery accepted';exception when others then if sqlerrm<>'purchase_delivery_used' then raise;end if;end;
 begin perform public.corporate_purchase_action(gen_random_uuid(),cmd||'{"quantity":7,"delivery_note":"DN-2"}');raise exception 'Excess received';exception when others then if sqlerrm<>'purchase_excess' then raise;end if;end;
 select x into summary from jsonb_array_elements(public.corporate_purchase_list()) x where x->>'id'=po::text;
 if summary is null or not(summary->'lines' @> '[{"sku":"__po_m","ordered":10,"received":4}]') then raise exception 'Incorrect outstanding lines';end if;
 perform public.corporate_purchase_action(gen_random_uuid(),jsonb_build_object('action','close','order_id',po));
 begin perform public.corporate_purchase_action(gen_random_uuid(),cmd||'{"delivery_note":"DN-2"}');raise exception 'Received closed order';exception when others then if sqlerrm<>'purchase_closed' then raise;end if;end;
 if not(public.corporate_stock_workspace()->'balances' @> '[{"sku":"__po_m","on_hand":4}]') or (select stock from public.corporate_products where sku='__po_m')<>5 then raise exception 'Wrong location balance';end if;
end;$$;
reset role;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
set local role authenticated;
do $$begin
 begin perform public.corporate_purchase_list();raise exception 'Customer read';exception when others then if sqlerrm<>'Store administrator required' then raise;end if;end;
 begin perform public.corporate_purchase_action(gen_random_uuid(),'{}');raise exception 'Customer write';exception when others then if sqlerrm<>'Store administrator required' then raise;end if;end;
end;$$;
rollback;
