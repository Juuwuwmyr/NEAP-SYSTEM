-- Beneficiary report: roster grouped by school + level fallback.
--
-- 1. report_beneficiary_roster now returns school_name (from the submitted
--    application snapshot, falling back to the scholar's current education
--    profile) so the Beneficiary Report can group scholars by school, e.g.
--    Colegio de Naujan, etc.
-- 2. beneficiaries.level was stored as NULL by the original backfill (and by
--    registrations where staff left the grant level blank), which is why the
--    Level column printed as "—". The roster now derives a fallback level
--    (grade 11/12 -> shs, otherwise college), existing NULL rows are
--    backfilled, and a BEFORE INSERT trigger fills the level for new rows.
--
-- Run manually in the Supabase SQL Editor.

-- -----------------------------------------------------------------------------
-- 1. Backfill beneficiaries.level for existing NULL rows.
-- -----------------------------------------------------------------------------
update public.beneficiaries b
   set level = case
       when lower(coalesce(
           nullif(a.applicant_snapshot -> 'education' ->> 'year_level', ''),
           eb.year_level,
           ''
       )) ~ '(grade[[:space:]]*(11|12)|senior[[:space:]]+high)' then 'shs'
       else 'college'
   end
  from public.applications a
  left join public.educational_backgrounds eb on eb.user_id = a.user_id
 where a.id = b.application_id
   and nullif(btrim(coalesce(b.level, '')), '') is null;

-- -----------------------------------------------------------------------------
-- 2. Default beneficiaries.level on insert when the caller left it blank.
-- -----------------------------------------------------------------------------
create or replace function public.beneficiaries_fill_level()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_year text;
begin
    if nullif(btrim(coalesce(new.level, '')), '') is not null then
        return new;
    end if;

    select coalesce(
               nullif(a.applicant_snapshot -> 'education' ->> 'year_level', ''),
               eb.year_level,
               ''
           )
      into v_year
      from public.applications a
      left join public.educational_backgrounds eb on eb.user_id = a.user_id
     where a.id = new.application_id;

    new.level := case
        when lower(coalesce(v_year, '')) ~ '(grade[[:space:]]*(11|12)|senior[[:space:]]+high)' then 'shs'
        else 'college'
    end;
    return new;
end;
$$;

revoke all on function public.beneficiaries_fill_level() from public, anon, authenticated;

drop trigger if exists beneficiaries_fill_level on public.beneficiaries;
create trigger beneficiaries_fill_level
    before insert on public.beneficiaries
    for each row
    execute function public.beneficiaries_fill_level();

-- -----------------------------------------------------------------------------
-- 3. Roster RPC: add school_name, derive level fallback, order by school.
--    Return type changes, so the old signature is dropped first.
-- -----------------------------------------------------------------------------
drop function if exists public.report_beneficiary_roster(bigint, text);

create or replace function public.report_beneficiary_roster(
    p_period_id bigint default null,
    p_status    text default null
) returns table (
    beneficiary_id bigint,
    full_name      text,
    student_id_no  text,
    reference_no   text,
    school_name    text,
    level          text,
    academic_year  text,
    semester       text,
    status         text,
    approved_at    timestamptz,
    remarks        text
)
language plpgsql
security definer
set search_path = public
as $$
declare
    v_status text := nullif(btrim(coalesce(p_status, '')), '');
begin
    if auth.uid() is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to view reports.', 'report');
    end if;

    if not public.has_capability('report.view') then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot view reports.', 'report');
    end if;

    return query
    select b.id as beneficiary_id,
           coalesce(pr.full_name, pr.email, 'Unknown scholar') as full_name,
           pr.student_id_no as student_id_no,
           a.reference_no as reference_no,
           coalesce(
               nullif(btrim(a.applicant_snapshot -> 'education' ->> 'school_name'), ''),
               nullif(btrim(eb.school_name), '')
           ) as school_name,
           case
               when nullif(btrim(coalesce(b.level, '')), '') is not null then b.level
               when lower(coalesce(
                   nullif(a.applicant_snapshot -> 'education' ->> 'year_level', ''),
                   eb.year_level,
                   ''
               )) ~ '(grade[[:space:]]*(11|12)|senior[[:space:]]+high)' then 'shs'
               else 'college'
           end as level,
           coalesce(pp.academic_year, b.school_year) as academic_year,
           coalesce(pp.semester, b.semester) as semester,
           b.status as status,
           b.approved_at as approved_at,
           b.remarks as remarks
      from public.beneficiaries b
      left join public.profiles pr on pr.id = b.user_id
      left join public.applications a on a.id = b.application_id
      left join public.educational_backgrounds eb on eb.user_id = b.user_id
      left join public.program_periods pp on pp.id = b.period_id
     where (p_period_id is null or b.period_id = p_period_id)
       and (v_status is null or b.status = v_status)
     order by coalesce(
                  nullif(btrim(a.applicant_snapshot -> 'education' ->> 'school_name'), ''),
                  nullif(btrim(eb.school_name), '')
              ) asc nulls last,
              coalesce(pr.full_name, pr.email) asc nulls last,
              b.id asc;
end;
$$;

revoke all on function public.report_beneficiary_roster(bigint, text) from public, anon;
grant execute on function public.report_beneficiary_roster(bigint, text) to authenticated;
