create policy feedback_access_tokens_service_role_all on public.feedback_access_tokens
  for all to service_role using (true) with check (true);
create policy feedback_content_history_service_role_all on public.feedback_content_history
  for all to service_role using (true) with check (true);
create policy feedback_status_history_service_role_all on public.feedback_status_history
  for all to service_role using (true) with check (true);
create policy feedback_responses_service_role_all on public.feedback_responses
  for all to service_role using (true) with check (true);
create policy feedback_change_requests_service_role_all on public.feedback_change_requests
  for all to service_role using (true) with check (true);
create policy feedback_events_service_role_all on public.feedback_events
  for all to service_role using (true) with check (true);
create policy feedback_access_rate_limits_service_role_all on public.feedback_access_rate_limits
  for all to service_role using (true) with check (true);

create unique index if not exists feedback_one_pending_request_idx
  on public.feedback_change_requests(feedback_id)
  where status = 'Chờ xem xét';