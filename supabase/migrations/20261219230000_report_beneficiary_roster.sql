-- Report: named roster of students entitled to scholarship benefits.
-- Complements report_beneficiaries (aggregate counts) with one row per
-- beneficiary: student name, Student ID / LRN, application reference, level,
-- period and standing. Gated by the same report.view capability as every
-- other report RPC. All columns are table-qualified so no RETURNS TABLE
-- output parameter can collide with a column reference.

create or replace function public.report_beneficiary_roster(
    p_period_id bigint default null,
    p_status    text default null
) returns table (
    beneficiary_id bigint,
    full_name      text,
    student_id_no  text,
    reference_no   text,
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
           b.level as level,
           coalesce(pp.academic_year, b.school_year) as academic_year,
           coalesce(pp.semester, b.semester) as semester,
           b.status as status,
           b.approved_at as approved_at,
           b.remarks as remarks
      from public.beneficiaries b
      left join public.profiles pr on pr.id = b.user_id
      left join public.applications a on a.id = b.application_id
      left join public.program_periods pp on pp.id = b.period_id
     where (p_period_id is null or b.period_id = p_period_id)
       and (v_status is null or b.status = v_status)
     order by pp.academic_year desc nulls last,
              pp.semester asc nulls last,
              pr.full_name asc nulls last,
              b.id asc;
end;
$$;

grant execute on function public.report_beneficiary_roster(bigint, text) to authenticated;
