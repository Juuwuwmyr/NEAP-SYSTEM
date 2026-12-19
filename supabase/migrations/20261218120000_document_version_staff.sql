-- Document verification refinement (2026-12-18)
--
-- 1. Staff need to update a version's verification state (verified,
--    for_correction, rejected, superseded). RLS previously allowed staff to
--    read document_versions but not update them, so status updates from
--    recordDocumentDecision silently affected zero rows.
--
-- 2. Whenever a student uploads a newer version, older submissions are marked
--    'superseded' so the active version stays easy to identify. Previous
--    versions are never overwritten or deleted.

drop policy if exists document_versions_staff_update on public.document_versions;
create policy document_versions_staff_update on public.document_versions
    for update to authenticated
    using (public.is_staff())
    with check (public.is_staff());

create or replace function public.mark_previous_document_versions_superseded()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    update public.document_versions
       set version_status = 'superseded'
     where document_id = new.document_id
       and version_number < new.version_number
       and version_status <> 'superseded';
    return new;
end;
$$;

drop trigger if exists mark_previous_document_versions_superseded on public.document_versions;
create trigger mark_previous_document_versions_superseded
    after insert on public.document_versions
    for each row execute function public.mark_previous_document_versions_superseded();
