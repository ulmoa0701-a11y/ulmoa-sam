-- Run only against an ephemeral CI PostgreSQL service. Never a shared Supabase database.
begin;
do $$
begin
 if current_database() <> 'planner_qa' then raise exception 'QA requires isolated planner_qa database'; end if;
end $$;
create schema auth;
create table auth.users(id uuid primary key);
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
\ir ../migrations/20261225000100_ildan_life_planner.sql
\ir ../migrations/20261225000100_ildan_life_planner.sql
do $$
declare tab regclass;
begin
 foreach tab in array array['public.ildan_life_planner_settings'::regclass,'public.ildan_life_planner_days'::regclass] loop
  if not (select relrowsecurity from pg_class where oid=tab) then raise exception 'RLS missing: %',tab; end if;
  if has_table_privilege('anon',tab,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated',tab,'SELECT,INSERT,UPDATE,DELETE') then raise exception 'Direct client access: %',tab; end if;
  if not has_table_privilege('service_role',tab,'SELECT') or not has_table_privilege('service_role',tab,'INSERT') or not has_table_privilege('service_role',tab,'UPDATE') or not has_table_privilege('service_role',tab,'DELETE') then raise exception 'Service access missing: %',tab; end if;
 end loop;
end $$;
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
set local role service_role;
insert into public.ildan_life_planner_settings(student_id,enabled,assigned_by,template_nonce,template_ciphertext)
 values ('00000000-0000-0000-0000-000000000001',true,'00000000-0000-0000-0000-000000000002','synthetic-nonce','synthetic-ciphertext');
insert into public.ildan_life_planner_days(student_id,day,private_nonce,private_ciphertext)
 values ('00000000-0000-0000-0000-000000000001','2026-12-25','synthetic-nonce','synthetic-ciphertext');
do $$
begin
 if (select count(*) from public.ildan_life_planner_days where shared_with is not null)<>0 then raise exception 'Default must be private'; end if;
 update public.ildan_life_planner_days set shared_with='00000000-0000-0000-0000-000000000002',revision=revision+1 where revision=1;
 if not found then raise exception 'First revision update failed'; end if;
 update public.ildan_life_planner_days set revision=revision+1 where revision=1;
 if found then raise exception 'Stale revision updated'; end if;
 update public.ildan_life_planner_days set shared_with=null where revision=2;
 if (select count(*) from public.ildan_life_planner_days where shared_with is not null)<>0 then raise exception 'Unshare failed'; end if;
end $$;
reset role;
delete from auth.users where id='00000000-0000-0000-0000-000000000001';
do $$
begin
 if exists(select 1 from public.ildan_life_planner_settings) or exists(select 1 from public.ildan_life_planner_days) then raise exception 'Orphan records after synthetic deletion'; end if;
end $$;
rollback;
