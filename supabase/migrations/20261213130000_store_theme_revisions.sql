create table corporate_private.theme_revisions (
 revision integer primary key,
 headline text not null check (length(trim(headline)) between 1 and 90),
 palette text not null check (palette in ('classic','midnight')),
 published boolean not null,
 changed_by uuid not null,
 changed_at timestamptz not null default now()
);
revoke all on corporate_private.theme_revisions from public, anon, authenticated;
alter table corporate_private.theme_revisions enable row level security;

create function public.corporate_live_theme() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce((select jsonb_build_object('headline', headline, 'palette', palette)
 from corporate_private.theme_revisions where published order by revision desc limit 1), '{}'::jsonb)
$$;

create function public.corporate_theme_history() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if corporate_private.staff_role() is distinct from 'owner' then raise insufficient_privilege; end if;
 return (select coalesce(jsonb_agg(to_jsonb(r) order by revision desc),'[]'::jsonb)
 from (select revision, headline, palette, published from corporate_private.theme_revisions
 order by revision desc limit 50) r);
end $$;

create function public.corporate_save_theme(expected integer, title text, colour text, publish boolean)
returns integer language plpgsql security definer set search_path='' as $$
declare current_version integer;
begin
 if corporate_private.staff_role() is distinct from 'owner' then raise insufficient_privilege; end if;
 lock table corporate_private.theme_revisions in exclusive mode;
 select coalesce(max(revision),0) into current_version from corporate_private.theme_revisions;
 if expected is distinct from current_version then raise exception 'Another edit was saved. Reload the editor.'; end if;
 insert into corporate_private.theme_revisions (revision,headline,palette,published,changed_by)
 values (current_version+1,trim(title),colour,publish,auth.uid());
 return current_version+1;
end $$;

revoke all on function public.corporate_live_theme(), public.corporate_theme_history(), public.corporate_save_theme(integer,text,text,boolean) from public,anon,authenticated;
grant execute on function public.corporate_live_theme() to anon,authenticated;
grant execute on function public.corporate_theme_history(), public.corporate_save_theme(integer,text,text,boolean) to authenticated;
