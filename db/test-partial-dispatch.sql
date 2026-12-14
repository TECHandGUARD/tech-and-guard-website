begin;
insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values(gen_random_uuid(),'dispatch-fixture@example.invalid',now(),'{}','{}');
insert into corporate_private.staff_grants(email,staff_role) values('dispatch-fixture@example.invalid','staff');
select set_config('request.jwt.claim.sub',(select id::text from auth.users where email='dispatch-fixture@example.invalid'),true);
insert into public.corporate_products(sku,title,price_cents,stock) values('__partial_m','Medium',1000,0),('__partial_l','Large',1000,0);
set local role authenticated;
do $$
declare
 cmd jsonb:='{"action":"receive","reference":"SCI-042","lines":[{"sku":"__partial_m","quantity":24},{"sku":"__partial_l","quantity":16}]}';
 reservation uuid; dispatch jsonb; retry_id uuid:=gen_random_uuid(); summary jsonb; balances jsonb;
begin
 perform public.corporate_stock_operation(gen_random_uuid(),cmd);
 reservation:=public.corporate_stock_operation(gen_random_uuid(),cmd||'{"action":"reserve","department":"Science"}');
 dispatch:=jsonb_build_object('action','dispatch','reservation',reservation,'lines','[{"sku":"__partial_m","quantity":20},{"sku":"__partial_l","quantity":12}]'::jsonb);
 perform public.corporate_stock_operation(retry_id,dispatch);
 perform public.corporate_stock_operation(retry_id,dispatch);
 select r into summary from jsonb_array_elements(public.corporate_stock_workspace()->'history') r where r->>'id'=reservation::text;
 if summary is null or summary->>'closed'<>'false' or summary->'remaining' <> '[{"sku":"__partial_m","quantity":4},{"sku":"__partial_l","quantity":4}]' then raise exception 'Wrong outstanding lines';end if;
 begin
  perform public.corporate_stock_operation(gen_random_uuid(),dispatch||'{"lines":[{"sku":"__partial_l","quantity":1},{"sku":"__partial_m","quantity":5}]}');
  raise exception 'Accepted excess dispatch';
 exception when others then if sqlerrm<>'order_quantity_exceeded' then raise;end if;end;
 perform public.corporate_stock_operation(gen_random_uuid(),dispatch||'{"lines":[{"sku":"__partial_l","quantity":2}]}');
 perform public.corporate_stock_operation(gen_random_uuid(),jsonb_build_object('action','cancel','reservation',reservation));
 balances:=public.corporate_stock_workspace()->'balances';
 if not(balances @> '[{"sku":"__partial_l","on_hand":2,"allocated":0},{"sku":"__partial_m","on_hand":4,"allocated":0}]') then raise exception 'Wrong released balances';end if;
 select r into summary from jsonb_array_elements(public.corporate_stock_workspace()->'history') r where r->>'id'=reservation::text;
 if summary is null or summary->>'closed'<>'true' then raise exception 'Order still open';end if;
 begin perform public.corporate_stock_operation(gen_random_uuid(),dispatch);raise exception 'Dispatched closed order';
 exception when others then if sqlerrm<>'stock_order_closed' then raise;end if;end;
end;$$;
rollback;
