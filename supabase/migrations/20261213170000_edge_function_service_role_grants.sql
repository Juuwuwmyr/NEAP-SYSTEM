-- Edge Functions use the service role key for reads that must bypass RLS
-- (duplicate-document detection across accounts, push fan-out). This project
-- only granted privileges to anon/authenticated, so service_role requests hit
-- "permission denied for table ... " (42501). The document-vision function
-- surfaced this as "The application could not be read for screening."
--
-- Run once in the Supabase SQL Editor. Additive and idempotent.

grant usage on schema public to service_role;

grant select on public.profiles to service_role;
grant select on public.applications to service_role;
grant select on public.application_documents to service_role;
grant select on public.document_versions to service_role;

-- Read by the push Edge Function.
grant select on public.announcements to service_role;
grant select on public.document_requests to service_role;
grant select, update on public.push_subscriptions to service_role;
