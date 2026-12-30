# Optional student notifications
- Device Web Push and the original daily reminder remain opt-in. Turning off the existing device master stops all additional notifications. Advanced switches default off. No student is opted in during deployment.
- Weekly reminders import the plan and sync imported activity times on subsequent plan saves; custom wording is retained for matching row IDs. Directly added alerts are independent. Turn off an imported alert to keep that choice across updates.
- Feedback notifications expose no feedback text, names or record content. The explicit detail setting can show a student's chosen activity and message on the lock screen; use non-sensitive wording.
- Notification claims are unique per student/event. Provider acceptance is not device receipt. Schedule delivery checks run every minute, with a five-minute eligibility window and a five-minute provider TTL. Audio preview is local speech synthesis only; automatic background spoken alerts are not supported.
- Deployment: apply both isolated migrations, deploy `student-alerts-index.ts` as `index.ts` with `student-alerts-core.mjs` in Edge Function `ildan-student-alerts` (internal role/JWT and dispatch auth), then publish frontend.
- On later frontend releases, bump the `app.js?v=YYYYMMDD-n` in index.html and the frontend releaseVersion together. The worker compares the published index version and will issue one notification per newer version for opted-in students.
- Do not run device tests on real students without consent. Use synthetic records and an explicitly authorized personal test device.
