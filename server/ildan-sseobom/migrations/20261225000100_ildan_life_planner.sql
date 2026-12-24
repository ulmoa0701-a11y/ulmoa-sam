-- Optional practice-only planner. No records or account assignments are seeded.
create table if not exists public.ildan_life_planner_settings (
 student_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false,
 assigned_by uuid references auth.users(id) on delete set null,
 template_nonce text not null,
 template_ciphertext text not null,
 revision integer not null default 1 check(revision > 0),
 updated_at timestamptz not null default now()
);
create table if not exists public.ildan_life_planner_days (
 student_id uuid not null references auth.users(id) on delete cascade,
 day date not null,
 private_nonce text not null,
 private_ciphertext text not null,
 shared_with uuid references auth.users(id) on delete set null,
 revision integer not null default 1 check(revision > 0),
 updated_at timestamptz not null default now(),
 primary key(student_id,day)
);
alter table public.ildan_life_planner_settings enable row level security;
alter table public.ildan_life_planner_days enable row level security;
revoke all on public.ildan_life_planner_settings,public.ildan_life_planner_days from public,anon,authenticated;
grant select,insert,update,delete on public.ildan_life_planner_settings,public.ildan_life_planner_days to service_role;
create index if not exists ildan_life_planner_shared_idx on public.ildan_life_planner_days(shared_with,student_id,day) where shared_with is not null;
