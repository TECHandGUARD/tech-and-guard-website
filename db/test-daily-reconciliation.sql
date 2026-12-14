begin;
insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data) values(gen_random_uuid(),'closing-fixture@example.invalid',now(),'{}','{}');
insert into corporate_private.staff_grants(email,staff_role) values('closing-fixture@example.invalid','staff');
select set_config('request.jwt.claim.sub',(select id::text from auth.users where email='closing-fixture@example.invalid'),true);
select set_config('request.jwt.claim.role','service_role',true);
insert into public.corporate_products(sku,title,price_cents,stock,published) values('__close','Blue mug',5000,10,true);
do $$
declare
 cmd jsonb:='{"action":"till_sale","reference":"CLOSE-001","receipt_cents":5000,"lines":[{"sku":"__close","quantity":1}]}';
 receipt uuid:=gen_random_uuid(); paid uuid; cancelled uuid; report jsonb; args jsonb:='[{"sku":"__close","quantity":2}]';
begin
 perform public.corporate_stock_operation(receipt,cmd);
 perform public.corporate_stock_operation(receipt,cmd);
 begin perform public.corporate_stock_operation(gen_random_uuid(),cmd||'{"reference":" close-001 "}');raise exception 'duplicate accepted';
 exception when others then if sqlerrm<>'receipt_already_recorded' then raise;end if;end;
 paid:=(public.corporate_create_shop_order(gen_random_uuid(),repeat('a',64),repeat('b',64),'Fixture','test@example.invalid','0000000000','collection','{}',0,'fixture',args)->>'id')::uuid;
 perform public.corporate_confirm_shop_payment(paid,'test-payment',10000);
 perform public.corporate_confirm_shop_payment(paid,'test-payment',10000);
 cancelled:=(public.corporate_create_shop_order(gen_random_uuid(),repeat('c',64),repeat('d',64),'Fixture','test@example.invalid','0000000000','collection','{}',0,'fixture',args)->>'id')::uuid;
 perform public.corporate_fail_shop_payment(cancelled,'cancel-fixture','cancelled');
 if (public.corporate_stock_workspace()->'holds') ? '__close' then raise exception 'cancelled payment retained stock';end if;
 if (select stock from public.corporate_products where sku='__close')<>7 then raise exception 'wrong remaining stock';end if;
 report:=public.corporate_daily_reconciliation((now() at time zone 'Africa/Johannesburg')::date);
 if not (report->'till' @> '[{"reference":"CLOSE-001","cents":5000}]' and report->'payments' @> '[{"reference":"test-payment","kind":"payment_confirmed","cents":10000}]') then raise exception 'receipt or payment missing';end if;
 perform public.corporate_update_shop_fulfilment(paid,'refunded',(select updated_at from public.corporate_shop_orders where id=paid));
 if not (public.corporate_daily_reconciliation((now() at time zone 'Africa/Johannesburg')::date)->'refunds' @> '[{"reference":"test-payment","cents":10000}]') then raise exception 'refund missing';end if;
 insert into corporate_private.shop_payment_events(order_id,provider_payment_id,event_type,details,created_at)
 values(paid,'boundary','payment_confirmed','{"amount_cents":10000}','2020-05-01 22:00:00Z');
 if not (public.corporate_daily_reconciliation('2020-05-02')->'payments' @> '[{"reference":"boundary"}]') or
 public.corporate_daily_reconciliation('2020-05-01')->'payments' @> '[{"reference":"boundary"}]' then raise exception 'wrong trading date';end if;
end;$$;
rollback;
