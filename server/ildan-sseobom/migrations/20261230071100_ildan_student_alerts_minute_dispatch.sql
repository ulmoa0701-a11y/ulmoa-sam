-- Only call the isolated worker while at least one student explicitly opts in.
select cron.schedule('ildan-student-alerts-minute','* * * * *',$job$
select net.http_post(
 url:='https://miohovwmhmtcvkurjamm.supabase.co/functions/v1/ildan-student-alerts/dispatch',
 headers:=jsonb_build_object('content-type','application/json','x-ildan-push-dispatch',c.dispatch_token),
 body:='{}'::jsonb, timeout_milliseconds:=45000
)
from public.ildan_push_server_config c
where c.singleton=true and exists (
 select 1 from public.ildan_student_alert_settings s
 join public.ildan_student_reminder_preferences p using(student_id)
 where p.enabled and (s.schedule_enabled or s.feedback_enabled or s.update_enabled)
);
$job$);
