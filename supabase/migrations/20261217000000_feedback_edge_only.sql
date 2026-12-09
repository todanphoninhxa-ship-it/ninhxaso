-- NINH XA SO V1 - Force public feedback creation through the rate-limited Edge Function
-- Draft only. Apply in staging only after feedback-create and its RPC are deployed and tested.
begin;

drop policy if exists "Dan gui phan anh" on public.feedbacks;

-- Anonymous clients may no longer insert directly into feedbacks.
-- feedback-create uses the service role after input validation and atomic rate limiting.
-- Keep admin access governed by the separate fixed-UID RLS migration.

commit;
