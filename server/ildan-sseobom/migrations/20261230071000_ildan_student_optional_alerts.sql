-- Isolated opt-in settings. Existing account, planner and record rows are untouched.
create table if not exists public.ildan_student_alert_settings (
 student_id uuid primary key references public.ildan_members(user_id) on delete cascade,
 schedule_enabled boolean not null default false,
 feedback_enabled boolean not null default false,
 update_enabled boolean not null default false,
 show_details boolean not null default false,
 rules_ciphertext text not null,
 rules_nonce text not null,
 feedback_since timestamptz not null default now(),
 last_release text not null,
 updated_at timestamptz not null default now()
);
create table if not exists public.ildan_student_alert_events (
 student_id uuid not null references public.ildan_members(user_id) on delete cascade,
 event_key text not null,
 kind text not null check (kind in ('schedule','feedback','update')),
 attempted_at timestamptz not null default now(),
 accepted_count smallint not null default 0,
 primary key(student_id,event_key)
);
create index if not exists ildan_student_alert_events_recent on public.ildan_student_alert_events(student_id,attempted_at desc);
alter table public.ildan_student_alert_settings enable row level security;
alter table public.ildan_student_alert_events enable row level security;
revoke all on public.ildan_student_alert_settings,public.ildan_student_alert_events from public,anon,authenticated;
grant select,insert,update,delete on public.ildan_student_alert_settings,public.ildan_student_alert_events to service_role;
