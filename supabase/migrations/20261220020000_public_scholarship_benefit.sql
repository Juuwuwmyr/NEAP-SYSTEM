-- Public, read-only scholarship benefit lookup.
--
-- Award amounts live in grant_levels per program period. This function exposes
-- only the current period's safe display fields so the landing page and student
-- portal never need a second editable college_benefit setting. It returns null
-- when the current period has no active grant level; it never falls back to a
-- stale legacy amount.
--
-- Manual production step: run this file in the Supabase SQL Editor.

create or replace function public.get_scholarship_benefit(p_level text default 'college')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_level   text := lower(btrim(coalesce(p_level, 'college')));
    v_period  public.program_periods;
    v_program public.grant_programs;
    v_grant   public.grant_levels;
begin
    if v_level not in ('college', 'shs') then
        v_level := 'college';
    end if;

    select p.* into v_period
    from public.program_periods p
    where p.status in ('open', 'closed')
    order by (p.status = 'open') desc, p.academic_year desc,
             case p.semester
                 when '1st Semester' then 1
                 when '2nd Semester' then 2
                 when 'Summer' then 3
                 else 4
             end,
             p.id desc
    limit 1;

    if not found then
        return jsonb_build_object(
            'amount', null,
            'currency', 'PHP',
            'level', v_level,
            'source', 'grant',
            'configured', false
        );
    end if;

    select gp.* into v_program
    from public.grant_programs gp
    where gp.period_id = v_period.id
      and gp.level = v_level
      and gp.is_active
    order by gp.created_at, gp.id
    limit 1;

    if found then
        select gl.* into v_grant
        from public.grant_levels gl
        where gl.program_id = v_program.id
          and gl.is_active
        order by gl.sort_order, gl.id
        limit 1;
    end if;

    return jsonb_build_object(
        'amount', v_grant.amount,
        'currency', coalesce(nullif(btrim(v_grant.currency::text), ''), 'PHP'),
        'label', v_grant.label,
        'program_name', v_program.name,
        'academic_year', v_period.academic_year,
        'semester', v_period.semester,
        'period_id', v_period.id,
        'level', v_level,
        'source', 'grant',
        'configured', v_grant.id is not null
    );
end;
$$;

revoke all on function public.get_scholarship_benefit(text) from public;
revoke all on function public.get_scholarship_benefit(text) from anon;
grant execute on function public.get_scholarship_benefit(text) to anon, authenticated;
