-- Fix: report_releases failed with
--   column reference "grant_level_id" is ambiguous
-- The RETURNS TABLE(...) output parameter `grant_level_id` collides with the
-- unqualified column in the `keys` CTE. Qualify the CTE columns so resolution
-- is unambiguous. Logic, guards and output shape are unchanged.

create or replace function public.report_releases(p_period_id bigint default null)
returns table (
    grant_level_id   bigint,
    level            text,
    allocation_total numeric,
    scheduled        numeric,
    released         numeric,
    claimed          numeric,
    cancelled        numeric,
    remaining        numeric
)
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to view reports.', 'report');
    end if;

    if not public.has_capability('report.view') then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot view reports.', 'report');
    end if;

    return query
    with rel as (
        select r.grant_level_id as grant_level_id,
               coalesce(sum(case when r.status = 'scheduled' then r.amount else 0 end), 0)::numeric as scheduled,
               coalesce(sum(case when r.status = 'released' then r.amount else 0 end), 0)::numeric as released,
               coalesce(sum(case when r.status = 'claimed' then r.amount else 0 end), 0)::numeric as claimed,
               coalesce(sum(case when r.status = 'cancelled' then r.amount else 0 end), 0)::numeric as cancelled
          from public.scholarship_releases r
         where not r.is_archived
           and (p_period_id is null or r.period_id = p_period_id)
         group by r.grant_level_id
    ),
    alloc as (
        select ga.grant_level_id as grant_level_id,
               coalesce(sum(case when ga.status <> 'cancelled' then ga.total_amount else 0 end), 0)::numeric as allocation_total
          from public.grant_allocations ga
         where (p_period_id is null or ga.period_id = p_period_id)
         group by ga.grant_level_id
    ),
    keys as (
        select rel.grant_level_id as grant_level_id from rel
        union
        select alloc.grant_level_id as grant_level_id from alloc
    )
    select k.grant_level_id as grant_level_id,
           coalesce(gp.level, 'unassigned') as level,
           coalesce(al.allocation_total, 0)::numeric as allocation_total,
           coalesce(rl.scheduled, 0)::numeric as scheduled,
           coalesce(rl.released, 0)::numeric as released,
           coalesce(rl.claimed, 0)::numeric as claimed,
           coalesce(rl.cancelled, 0)::numeric as cancelled,
           (coalesce(al.allocation_total, 0)
            - coalesce(rl.scheduled, 0)
            - coalesce(rl.released, 0)
            - coalesce(rl.claimed, 0))::numeric as remaining
      from keys k
      left join rel rl on rl.grant_level_id is not distinct from k.grant_level_id
      left join alloc al on al.grant_level_id is not distinct from k.grant_level_id
      left join public.grant_levels gl on gl.id = k.grant_level_id
      left join public.grant_programs gp on gp.id = gl.program_id
     order by 2 asc, 1 asc nulls last;
end;
$$;

grant execute on function public.report_releases(bigint) to authenticated;
