-- =============================================================================
-- E-NEAP · Phase 3 · M10 — Service obligation RPCs + report views/RPCs (P2)
--
-- Purpose:
--   * service_activities.period_id (additive, nullable) + idempotent backfill
--     from activity_date when the date falls inside exactly one period window
--   * Service RPCs (§4.3 D): upsert_service_activity,
--     assign_service_participants, record_service_participation
--   * Report view v_report_applications (security_invoker = true)
--   * Aggregate report RPCs (§9.3): report_applications,
--     report_program_overview, report_document_verification,
--     report_beneficiaries, report_releases, report_service,
--     report_staff_performance
--   * Entity timeline RPC (§8 / §9.3): get_entity_timeline
--   * RLS is unchanged for existing tables (service_* keep their existing
--     policies); grants for the view + RPCs are added at the end.
--
-- Pre-checks (read-only):
--   * M1, M3, M4, M5 and M9 must be applied first (beneficiaries,
--     application_decisions, application_waitlist, program_periods, etc.).
--   * Existing SPA / Laravel reads on service_activities and
--     service_participations are unaffected: only one nullable column is added.
--
-- Notes:
--   * All report RPCs are SECURITY DEFINER, re-check capability
--     `report.view` explicitly, read only real tables, and return counts as
--     bigint. The view uses security_invoker so existing is_staff() RLS
--     applies when the SPA reads it directly.
--   * report_applications excludes archived rows and `draft` applications
--     (unsubmitted forms are not official report rows).
--   * report_releases excludes archived releases; `allocated` counts
--     non-cancelled allocations (draft + open + closed).
--   * Notifications use neap_notify() (M5 shim); they no-op until M8.
--
-- Idempotent: add column if not exists, create or replace view/function,
--   guarded backfill, deterministic grants/revokes. Safe to re-run.
--
-- Rollback (only if the feature must be withdrawn; never after data exists
--   without a backup):
--   drop function if exists public.get_entity_timeline(text, bigint, integer, timestamptz, bigint);
--   drop function if exists public.report_staff_performance(bigint, timestamptz, timestamptz);
--   drop function if exists public.report_service(bigint);
--   drop function if exists public.report_releases(bigint);
--   drop function if exists public.report_beneficiaries(bigint, text);
--   drop function if exists public.report_document_verification(bigint);
--   drop function if exists public.report_program_overview(bigint);
--   drop function if exists public.report_applications(bigint, text);
--   drop view if exists public.v_report_applications;
--   drop function if exists public.record_service_participation(bigint, text, text);
--   drop function if exists public.assign_service_participants(bigint, uuid[], bigint[]);
--   drop function if exists public.upsert_service_activity(bigint, text, text, text, date, text, text, bigint);
--   alter table public.service_activities drop column if exists period_id;
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. service_activities.period_id + backfill (§3.4)
-- -----------------------------------------------------------------------------
alter table public.service_activities
    add column if not exists period_id bigint references public.program_periods (id) on delete set null;

update public.service_activities sa
   set period_id = (
       select p.id
         from public.program_periods p
        where (p.opens_at is null
               or sa.activity_date >= (p.opens_at at time zone 'Asia/Manila')::date)
          and (p.closes_at is null
               or sa.activity_date <= (p.closes_at at time zone 'Asia/Manila')::date)
   )
 where sa.period_id is null
   and sa.activity_date is not null
   and (
       select count(*)
         from public.program_periods p
        where (p.opens_at is null
               or sa.activity_date >= (p.opens_at at time zone 'Asia/Manila')::date)
          and (p.closes_at is null
               or sa.activity_date <= (p.closes_at at time zone 'Asia/Manila')::date)
   ) = 1;

-- -----------------------------------------------------------------------------
-- 2. Service obligation RPCs (§4.3 D)
-- -----------------------------------------------------------------------------

-- upsert_service_activity
-- Note: p_activity_id has a default, so the parameters that follow it also
-- carry defaults (validated non-blank inside) to keep the function signature
-- valid PostgreSQL.
create or replace function public.upsert_service_activity(
    p_activity_id     bigint default null,
    p_title           text default null,
    p_description     text default null,
    p_location        text default null,
    p_activity_date   date default null,
    p_obligation_type text default null,
    p_status          text default 'planned',
    p_period_id       bigint default null
) returns public.service_activities
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor      uuid := auth.uid();
    v_title      text := nullif(btrim(coalesce(p_title, '')), '');
    v_description text := nullif(btrim(coalesce(p_description, '')), '');
    v_location   text := nullif(btrim(coalesce(p_location, '')), '');
    v_obligation text := nullif(btrim(coalesce(p_obligation_type, '')), '');
    v_status     text := nullif(lower(btrim(coalesce(p_status, ''))), '');
    v_period     public.program_periods;
    v_act        public.service_activities;
    v_old_status text;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to manage service activities.', 'service_activity');
    end if;

    if not public.has_capability('service.manage') then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot manage service activities.', 'service_activity');
    end if;

    if v_title is null then
        perform public.neap_raise('VALIDATION', 'Activity title is required.', 'service_activity', null, 'p_title');
    end if;

    if v_status is null then
        v_status := 'planned';
    end if;

    if v_status not in ('planned', 'ongoing', 'completed', 'cancelled') then
        perform public.neap_raise(
            'VALIDATION', 'Status must be planned, ongoing, completed or cancelled.',
            'service_activity', null, 'p_status'
        );
    end if;

    if p_period_id is not null then
        select * into v_period from public.program_periods p where p.id = p_period_id;
        if not found then
            perform public.neap_raise('NOT_FOUND', 'Program period not found.', 'service_activity', null, 'p_period_id');
        end if;
        if v_period.status = 'archived' then
            perform public.neap_raise(
                'INVALID_STATE', 'Archived periods are read-only.',
                'service_activity', v_period.status, 'p_period_id'
            );
        end if;
    end if;

    if p_activity_id is null then
        insert into public.service_activities (
            title, description, location, activity_date, obligation_type,
            status, created_by, period_id
        ) values (
            v_title, v_description, v_location, p_activity_date, v_obligation,
            v_status::public.service_activity_status, v_actor, p_period_id
        )
        returning * into v_act;
    else
        select * into v_act
          from public.service_activities sa
         where sa.id = p_activity_id
           for update;
        if not found then
            perform public.neap_raise('NOT_FOUND', 'Service activity not found.', 'service_activity', null, 'p_activity_id');
        end if;

        if v_act.is_archived then
            perform public.neap_raise(
                'INVALID_STATE', 'Archived service activities are read-only.',
                'service_activity', v_act.status::text, 'p_activity_id'
            );
        end if;

        v_old_status := v_act.status::text;
        if v_old_status <> v_status then
            if not (
                (v_old_status = 'planned' and v_status in ('ongoing', 'completed', 'cancelled'))
                or (v_old_status = 'ongoing' and v_status in ('completed', 'cancelled'))
            ) then
                perform public.neap_raise(
                    'INVALID_STATE',
                    'Allowed moves: planned -> ongoing|completed|cancelled, ongoing -> completed|cancelled; completed and cancelled are terminal.',
                    'service_activity', v_old_status, 'p_status'
                );
            end if;
        end if;

        update public.service_activities
           set title           = v_title,
               description     = v_description,
               location        = v_location,
               activity_date   = p_activity_date,
               obligation_type = v_obligation,
               status          = v_status::public.service_activity_status,
               period_id       = coalesce(p_period_id, v_act.period_id)
         where id = v_act.id
        returning * into v_act;
    end if;

    perform public.log_activity(
        'service.activity_saved', 'service',
        'Service activity #' || v_act.id::text || ' saved: ' || v_act.title
            || ' (' || v_act.status::text || ').',
        'service_activity', v_act.id,
        jsonb_build_object(
            'service_activity_id', v_act.id,
            'title', v_act.title,
            'status', v_act.status::text,
            'period_id', v_act.period_id,
            'activity_date', v_act.activity_date
        )
    );

    return v_act;
end;
$$;

-- assign_service_participants
create or replace function public.assign_service_participants(
    p_activity_id     bigint,
    p_user_ids        uuid[],
    p_application_ids bigint[] default null
) returns setof public.service_participations
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor       uuid := auth.uid();
    v_act         public.service_activities;
    v_config      jsonb;
    v_require_ben boolean := false;
    v_count       integer := 0;
    v_added       integer := 0;
    v_skipped     integer := 0;
    v_added_ids   uuid[] := array[]::uuid[];
    v_uid         uuid;
    v_idx         integer;
    v_profile     public.profiles;
    v_linked_app  bigint;
    v_check_app   bigint;
    v_existing_id bigint;
    v_row         public.service_participations;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to assign participants.', 'service_activity');
    end if;

    if not public.has_capability('service.manage') then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot assign service participants.', 'service_activity');
    end if;

    select * into v_act
      from public.service_activities sa
     where sa.id = p_activity_id
       for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Service activity not found.', 'service_activity', null, 'p_activity_id');
    end if;

    if v_act.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'Archived service activities are read-only.',
            'service_activity', v_act.status::text, 'p_activity_id'
        );
    end if;

    if v_act.status::text not in ('planned', 'ongoing') then
        perform public.neap_raise(
            'INVALID_STATE', 'Participants can only be assigned while the activity is planned or ongoing.',
            'service_activity', v_act.status::text, 'p_activity_id'
        );
    end if;

    v_count := coalesce(array_length(p_user_ids, 1), 0);
    if v_count = 0 then
        perform public.neap_raise('VALIDATION', 'At least one student is required.', 'service_activity', null, 'p_user_ids');
    end if;

    if v_act.period_id is not null then
        select p.config into v_config
          from public.program_periods p
         where p.id = v_act.period_id;
        v_require_ben := public.neap_config_flag(v_config, 'service_require_approved_beneficiary', false);
    end if;

    for v_uid, v_idx in
        select u.uid, u.ord::int
          from unnest(p_user_ids) with ordinality as u(uid, ord)
    loop
        if v_uid is null then
            perform public.neap_raise(
                'VALIDATION', 'Student ids cannot contain null.',
                'service_activity', null, 'p_user_ids'
            );
        end if;

        select * into v_profile from public.profiles p where p.id = v_uid;
        if not found then
            perform public.neap_raise(
                'NOT_FOUND', 'Selected student profile was not found.',
                'service_activity', null, 'p_user_ids', null,
                jsonb_build_object('user_id', v_uid)
            );
        end if;

        if v_profile.role <> 'student' or not v_profile.is_active or v_profile.is_archived then
            perform public.neap_raise(
                'VALIDATION', 'Only active, non-archived students can be assigned.',
                'service_activity', null, 'p_user_ids', null,
                jsonb_build_object('user_id', v_uid)
            );
        end if;

        if v_require_ben and not exists (
            select 1
              from public.beneficiaries b
             where b.user_id = v_uid
               and b.status = 'active'
               and (v_act.period_id is null or b.period_id = v_act.period_id)
        ) then
            perform public.neap_raise(
                'PREREQUISITE', 'This student does not have an active beneficiary record for the period.',
                'service_activity', null, 'p_user_ids', 'BENEFICIARY_REQUIRED',
                jsonb_build_object('user_id', v_uid)
            );
        end if;

        select sp.id into v_existing_id
          from public.service_participations sp
         where sp.service_activity_id = v_act.id
           and sp.user_id = v_uid
         limit 1;
        if v_existing_id is not null then
            v_skipped := v_skipped + 1;
            continue;
        end if;

        v_linked_app := null;
        if p_application_ids is not null
           and coalesce(array_length(p_application_ids, 1), 0) >= v_idx then
            v_linked_app := p_application_ids[v_idx];
        end if;

        if v_linked_app is not null then
            select a.id into v_check_app
              from public.applications a
             where a.id = v_linked_app
               and a.user_id = v_uid;
            if v_check_app is null then
                perform public.neap_raise(
                    'VALIDATION', 'Application does not belong to the selected student.',
                    'service_activity', null, 'p_application_ids', null,
                    jsonb_build_object('application_id', v_linked_app, 'user_id', v_uid)
                );
            end if;
        else
            select a.id into v_linked_app
              from public.applications a
             where a.user_id = v_uid
               and a.status = 'approved'
             order by (a.period_id is not distinct from v_act.period_id) desc,
                      a.created_at desc,
                      a.id desc
             limit 1;
        end if;

        insert into public.service_participations (
            service_activity_id, user_id, application_id, status
        ) values (
            v_act.id, v_uid, v_linked_app, 'assigned'::public.participation_status
        )
        returning * into v_row;

        v_added := v_added + 1;
        v_added_ids := array_append(v_added_ids, v_uid);

        perform public.neap_notify(
            v_uid,
            'service.assigned',
            'New service obligation assigned',
            'You have been assigned to "' || v_act.title || '"'
                || coalesce(' on ' || v_act.activity_date::text, '') || '.',
            '/student/obligations',
            'service_activity', v_act.id,
            jsonb_build_object(
                'participation_id', v_row.id,
                'service_activity_id', v_act.id,
                'activity_date', v_act.activity_date
            ),
            'participation:' || v_row.id::text || ':assigned'
        );

        return next v_row;
    end loop;

    if v_added > 0 then
        perform public.log_activity(
            'service.participants_assigned', 'service',
            'Assigned ' || v_added::text || ' participant(s) to service activity #'
                || v_act.id::text || ' (' || v_skipped::text || ' skipped).',
            'service_activity', v_act.id,
            jsonb_build_object(
                'service_activity_id', v_act.id,
                'added', v_added,
                'skipped', v_skipped,
                'user_ids', to_jsonb(v_added_ids)
            )
        );
    end if;

    return;
end;
$$;

-- record_service_participation
create or replace function public.record_service_participation(
    p_participation_id bigint,
    p_status           text,
    p_remarks          text default null
) returns public.service_participations
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor      uuid := auth.uid();
    v_status     text := nullif(lower(btrim(coalesce(p_status, ''))), '');
    v_remarks    text := nullif(btrim(coalesce(p_remarks, '')), '');
    v_row        public.service_participations;
    v_old_status text;
    v_act_title  text;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to record participation.', 'service_participation');
    end if;

    if not public.has_capability('service.manage') then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot record service participation.', 'service_participation');
    end if;

    if v_status is null or v_status not in ('assigned', 'attended', 'completed', 'absent') then
        perform public.neap_raise(
            'VALIDATION', 'Status must be assigned, attended, completed or absent.',
            'service_participation', null, 'p_status'
        );
    end if;

    select * into v_row
      from public.service_participations sp
     where sp.id = p_participation_id
       for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Service participation not found.', 'service_participation', null, 'p_participation_id');
    end if;

    v_old_status := v_row.status::text;
    if v_old_status <> v_status then
        if not (
            (v_old_status = 'assigned' and v_status in ('attended', 'absent'))
            or (v_old_status = 'attended' and v_status in ('completed', 'absent'))
        ) then
            perform public.neap_raise(
                'INVALID_STATE',
                'Allowed moves: assigned -> attended|absent, attended -> completed|absent; completed and absent are terminal.',
                'service_participation', v_old_status, 'p_status'
            );
        end if;
    end if;

    if v_status = 'absent'
       and v_remarks is null
       and nullif(btrim(coalesce(v_row.remarks, '')), '') is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED', 'Remarks are required when marking a participation absent.',
            'service_participation', v_old_status, 'p_remarks'
        );
    end if;

    update public.service_participations
       set status      = v_status::public.participation_status,
           remarks     = coalesce(v_remarks, v_row.remarks),
           verified_by = case
                             when v_status = 'completed' then coalesce(v_row.verified_by, v_actor)
                             else v_row.verified_by
                         end,
           verified_at = case
                             when v_status = 'completed' then coalesce(v_row.verified_at, now())
                             else v_row.verified_at
                         end
     where id = v_row.id
    returning * into v_row;

    select sa.title into v_act_title
      from public.service_activities sa
     where sa.id = v_row.service_activity_id;

    perform public.log_activity(
        'service.participation_updated', 'service',
        'Participation #' || v_row.id::text || ' marked ' || v_row.status::text
            || ' for service activity #' || v_row.service_activity_id::text || '.',
        'service_participation', v_row.id,
        jsonb_build_object(
            'participation_id', v_row.id,
            'service_activity_id', v_row.service_activity_id,
            'user_id', v_row.user_id,
            'previous_status', v_old_status,
            'status', v_row.status::text
        )
    );

    perform public.neap_notify(
        v_row.user_id,
        'service.participation_recorded',
        'Service obligation updated',
        'Your participation in "' || coalesce(v_act_title, 'a service activity')
            || '" is now ' || v_row.status::text || '.',
        '/student/obligations',
        'service_participation', v_row.id,
        jsonb_build_object(
            'participation_id', v_row.id,
            'service_activity_id', v_row.service_activity_id,
            'status', v_row.status::text
        ),
        'participation:' || v_row.id::text || ':' || v_row.status::text
    );

    return v_row;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Report view (§9.3)
-- -----------------------------------------------------------------------------
create or replace view public.v_report_applications
with (security_invoker = true) as
select
    a.id,
    a.reference_no,
    a.period_id,
    p.academic_year,
    p.semester,
    a.user_id,
    a.status,
    a.eligibility,
    coalesce(
        nullif(a.applicant_snapshot -> 'applicant' ->> 'barangay', ''),
        ap.barangay
    ) as barangay,
    coalesce(
        nullif(a.applicant_snapshot -> 'applicant' ->> 'municipality', ''),
        ap.municipality
    ) as municipality,
    coalesce(
        nullif(a.applicant_snapshot -> 'education' ->> 'year_level', ''),
        eb.year_level
    ) as year_level,
    coalesce(
        nullif(a.applicant_snapshot -> 'education' ->> 'school_type', ''),
        eb.school_type::text
    ) as school_type,
    a.submitted_at,
    a.reviewed_at,
    coalesce(ld.decided_by, a.reviewed_by) as decided_by,
    coalesce(ld.remarks, a.remarks) as decision_remarks,
    a.is_archived
from public.applications a
left join public.program_periods p on p.id = a.period_id
left join public.applicant_profiles ap on ap.user_id = a.user_id
left join public.educational_backgrounds eb on eb.user_id = a.user_id
left join lateral (
    select d.decided_by, d.remarks
      from public.application_decisions d
     where d.application_id = a.id
     order by d.created_at desc, d.id desc
     limit 1
) ld on true;

-- -----------------------------------------------------------------------------
-- 4. Report RPCs (§9.3)
-- -----------------------------------------------------------------------------

-- report_applications
create or replace function public.report_applications(
    p_period_id bigint default null,
    p_group_by  text default 'status'
) returns table (
    group_key text,
    status    text,
    total     bigint
)
language plpgsql
security definer
set search_path = public
as $$
declare
    v_group text := nullif(lower(btrim(coalesce(p_group_by, ''))), '');
begin
    if auth.uid() is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to view reports.', 'report');
    end if;

    if not public.has_capability('report.view') then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot view reports.', 'report');
    end if;

    if v_group is null then
        v_group := 'status';
    end if;

    if v_group not in ('status', 'barangay', 'year_level', 'school_type', 'status_barangay', 'month') then
        perform public.neap_raise(
            'VALIDATION', 'group_by must be status, barangay, year_level, school_type, status_barangay or month.',
            'report', null, 'p_group_by'
        );
    end if;

    return query
    select
        case v_group
            when 'status' then va.status::text
            when 'barangay' then coalesce(nullif(va.barangay, ''), 'Unspecified')
            when 'year_level' then coalesce(nullif(va.year_level, ''), 'Unspecified')
            when 'school_type' then coalesce(nullif(va.school_type, ''), 'Unspecified')
            when 'status_barangay' then va.status::text || '|' || coalesce(nullif(va.barangay, ''), 'Unspecified')
            when 'month' then coalesce(to_char(va.submitted_at, 'YYYY-MM'), 'unknown')
            else va.status::text
        end as group_key,
        va.status::text as status,
        count(*)::bigint as total
    from public.v_report_applications va
    where not va.is_archived
      and va.status <> 'draft'
      and (p_period_id is null or va.period_id = p_period_id)
    group by 1, 2
    order by 1, 2;
end;
$$;

-- report_program_overview
create or replace function public.report_program_overview(p_period_id bigint default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_result jsonb;
begin
    if auth.uid() is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to view reports.', 'report');
    end if;

    if not public.has_capability('report.view') then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot view reports.', 'report');
    end if;

    select jsonb_build_object(
        'period_id', p_period_id,
        'applications', coalesce((
            select jsonb_object_agg(s.status, s.total)
              from (
                  select a.status::text as status, count(*)::bigint as total
                    from public.applications a
                   where not a.is_archived
                     and a.status <> 'draft'
                     and (p_period_id is null or a.period_id = p_period_id)
                   group by a.status::text
              ) s
        ), '{}'::jsonb),
        'approved', (
            select count(*)::bigint
              from public.applications a
             where a.status = 'approved'
               and not a.is_archived
               and (p_period_id is null or a.period_id = p_period_id)
        ),
        'rejected', (
            select count(*)::bigint
              from public.applications a
             where a.status = 'rejected'
               and not a.is_archived
               and (p_period_id is null or a.period_id = p_period_id)
        ),
        'waitlisted', jsonb_build_object(
            'waiting', (
                select count(*)::bigint
                  from public.application_waitlist w
                 where w.status = 'waiting'
                   and (p_period_id is null or w.period_id = p_period_id)
            ),
            'promoted', (
                select count(*)::bigint
                  from public.application_waitlist w
                 where w.status = 'promoted'
                   and (p_period_id is null or w.period_id = p_period_id)
            ),
            'closed', (
                select count(*)::bigint
                  from public.application_waitlist w
                 where w.status = 'closed'
                   and (p_period_id is null or w.period_id = p_period_id)
            )
        ),
        'beneficiaries_active', (
            select count(*)::bigint
              from public.beneficiaries b
             where b.status = 'active'
               and (p_period_id is null or b.period_id = p_period_id)
        ),
        'amounts', jsonb_build_object(
            'allocated', (
                select coalesce(sum(ga.total_amount), 0)
                  from public.grant_allocations ga
                 where ga.status <> 'cancelled'
                   and (p_period_id is null or ga.period_id = p_period_id)
            ),
            'scheduled', (
                select coalesce(sum(r.amount), 0)
                  from public.scholarship_releases r
                 where r.status = 'scheduled'
                   and not r.is_archived
                   and (p_period_id is null or r.period_id = p_period_id)
            ),
            'released', (
                select coalesce(sum(r.amount), 0)
                  from public.scholarship_releases r
                 where r.status = 'released'
                   and not r.is_archived
                   and (p_period_id is null or r.period_id = p_period_id)
            ),
            'claimed', (
                select coalesce(sum(r.amount), 0)
                  from public.scholarship_releases r
                 where r.status = 'claimed'
                   and not r.is_archived
                   and (p_period_id is null or r.period_id = p_period_id)
            ),
            'cancelled', (
                select coalesce(sum(r.amount), 0)
                  from public.scholarship_releases r
                 where r.status = 'cancelled'
                   and not r.is_archived
                   and (p_period_id is null or r.period_id = p_period_id)
            )
        ),
        'documents', jsonb_build_object(
            'awaiting_verification', (
                select count(*)::bigint
                  from public.application_documents d
                  join public.applications a on a.id = d.application_id
                 where d.document_status in ('submitted', 'under_verification')
                   and not a.is_archived
                   and (p_period_id is null or a.period_id = p_period_id)
            ),
            'for_correction', (
                select count(*)::bigint
                  from public.application_documents d
                  join public.applications a on a.id = d.application_id
                 where d.document_status = 'for_correction'
                   and not a.is_archived
                   and (p_period_id is null or a.period_id = p_period_id)
            ),
            'rejected', (
                select count(*)::bigint
                  from public.application_documents d
                  join public.applications a on a.id = d.application_id
                 where d.document_status = 'rejected'
                   and not a.is_archived
                   and (p_period_id is null or a.period_id = p_period_id)
            ),
            'verified', (
                select count(*)::bigint
                  from public.application_documents d
                  join public.applications a on a.id = d.application_id
                 where d.document_status = 'verified'
                   and not a.is_archived
                   and (p_period_id is null or a.period_id = p_period_id)
            )
        ),
        'open_requests', (
            select count(*)::bigint
              from public.document_requests dr
              join public.applications a on a.id = dr.application_id
             where dr.status = 'requested'
               and not a.is_archived
               and (p_period_id is null or a.period_id = p_period_id)
        ),
        'service', jsonb_build_object(
            'activities', (
                select count(*)::bigint
                  from public.service_activities sa
                 where not sa.is_archived
                   and (p_period_id is null or sa.period_id = p_period_id)
            ),
            'completed_participations', (
                select count(*)::bigint
                  from public.service_participations sp
                  join public.service_activities sa on sa.id = sp.service_activity_id
                 where sp.status = 'completed'
                   and not sa.is_archived
                   and (p_period_id is null or sa.period_id = p_period_id)
            )
        ),
        'levels', coalesce((
            select jsonb_agg(
                jsonb_build_object(
                    'grant_level_id', gl.id,
                    'code', gl.code,
                    'label', gl.label,
                    'level', gp.level,
                    'amount', gl.amount,
                    'slots', gl.slots,
                    'beneficiaries', (
                        select count(*)::bigint
                          from public.beneficiaries b
                         where b.period_id = gp.period_id
                           and b.level = gp.level
                           and b.status = 'active'
                    ),
                    'remaining_slots', case
                        when gl.slots is null then null
                        else greatest(gl.slots - (
                            select count(*)::int
                              from public.beneficiaries b
                             where b.period_id = gp.period_id
                               and b.level = gp.level
                               and b.status = 'active'
                        ), 0)
                    end
                )
                order by gp.level, gl.sort_order, gl.id
            )
              from public.grant_levels gl
              join public.grant_programs gp on gp.id = gl.program_id
             where gp.is_active
               and gl.is_active
               and (p_period_id is null or gp.period_id = p_period_id)
        ), '[]'::jsonb)
    ) into v_result;

    return v_result;
end;
$$;

-- report_document_verification
create or replace function public.report_document_verification(p_period_id bigint default null)
returns table (
    document_type         text,
    document_status       text,
    total                 bigint,
    avg_hours_to_decision numeric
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
    select d.document_type::text as document_type,
           d.document_status::text as document_status,
           count(*)::bigint as total,
           round(avg(
               case
                   when lv.verification_date is not null then
                       extract(epoch from (lv.verification_date - coalesce(d.submitted_at, d.created_at))) / 3600.0
               end
           )::numeric, 2) as avg_hours_to_decision
      from public.application_documents d
      join public.applications a on a.id = d.application_id
      left join lateral (
          select v.verification_date
            from public.document_verifications v
           where v.document_id = d.id
           order by v.verification_date desc, v.id desc
           limit 1
      ) lv on true
     where not a.is_archived
       and (p_period_id is null or a.period_id = p_period_id)
     group by d.document_type::text, d.document_status::text
     order by 1, 2;
end;
$$;

-- report_beneficiaries
create or replace function public.report_beneficiaries(
    p_period_id bigint default null,
    p_status    text default null
) returns table (
    period_id     bigint,
    academic_year text,
    semester      text,
    level         text,
    status        text,
    total         bigint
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
    select b.period_id as period_id,
           p.academic_year as academic_year,
           p.semester as semester,
           b.level as level,
           b.status as status,
           count(*)::bigint as total
      from public.beneficiaries b
      left join public.program_periods p on p.id = b.period_id
     where (p_period_id is null or b.period_id = p_period_id)
       and (v_status is null or b.status = v_status)
     group by b.period_id, p.academic_year, p.semester, b.level, b.status
     order by 1 asc nulls last, 2 asc nulls last, 3 asc nulls last, 4 asc nulls first, 5 asc;
end;
$$;

-- report_releases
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
        select grant_level_id from rel
        union
        select grant_level_id from alloc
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

-- report_service
create or replace function public.report_service(p_period_id bigint default null)
returns table (
    service_activity_id bigint,
    title               text,
    activity_date       date,
    status              text,
    assigned            bigint,
    attended            bigint,
    completed           bigint,
    absent              bigint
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
    select sa.id as service_activity_id,
           sa.title as title,
           sa.activity_date as activity_date,
           sa.status::text as status,
           count(*) filter (where sp.status = 'assigned')::bigint as assigned,
           count(*) filter (where sp.status = 'attended')::bigint as attended,
           count(*) filter (where sp.status = 'completed')::bigint as completed,
           count(*) filter (where sp.status = 'absent')::bigint as absent
      from public.service_activities sa
      left join public.service_participations sp on sp.service_activity_id = sa.id
     where not sa.is_archived
       and (p_period_id is null or sa.period_id = p_period_id)
     group by sa.id, sa.title, sa.activity_date, sa.status
     order by sa.activity_date desc nulls last, sa.id desc;
end;
$$;

-- report_staff_performance
create or replace function public.report_staff_performance(
    p_period_id bigint default null,
    p_from      timestamptz default null,
    p_to        timestamptz default null
) returns table (
    actor_id          uuid,
    full_name         text,
    accepted          bigint,
    evaluations       bigint,
    endorsements      bigint,
    decisions         bigint,
    documents_decided bigint,
    releases_recorded bigint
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
    with events as (
        select h.changed_by as actor_id, 'accepted'::text as kind, h.created_at as occurred_at
          from public.application_status_history h
          join public.applications a on a.id = h.application_id
         where h.changed_by is not null
           and h.from_status = 'submitted'
           and h.to_status = 'under_review'
           and (p_period_id is null or a.period_id = p_period_id)
           and (p_from is null or h.created_at >= p_from)
           and (p_to is null or h.created_at <= p_to)
        union all
        select e.evaluator_id, 'evaluations', e.created_at
          from public.application_evaluations e
          join public.applications a on a.id = e.application_id
         where e.evaluator_id is not null
           and (p_period_id is null or a.period_id = p_period_id)
           and (p_from is null or e.created_at >= p_from)
           and (p_to is null or e.created_at <= p_to)
        union all
        select en.endorsed_by, 'endorsements', en.created_at
          from public.application_endorsements en
          join public.applications a on a.id = en.application_id
         where en.endorsed_by is not null
           and (p_period_id is null or a.period_id = p_period_id)
           and (p_from is null or en.created_at >= p_from)
           and (p_to is null or en.created_at <= p_to)
        union all
        select d.decided_by, 'decisions', d.created_at
          from public.application_decisions d
          join public.applications a on a.id = d.application_id
         where d.decided_by is not null
           and (p_period_id is null or a.period_id = p_period_id)
           and (p_from is null or d.created_at >= p_from)
           and (p_to is null or d.created_at <= p_to)
        union all
        select v.verified_by, 'documents_decided', v.verification_date
          from public.document_verifications v
          join public.application_documents doc on doc.id = v.document_id
          join public.applications a on a.id = doc.application_id
         where v.verified_by is not null
           and (p_period_id is null or a.period_id = p_period_id)
           and (p_from is null or v.verification_date >= p_from)
           and (p_to is null or v.verification_date <= p_to)
        union all
        select r.recorded_by, 'releases_recorded', r.created_at
          from public.scholarship_releases r
         where r.recorded_by is not null
           and (p_period_id is null or r.period_id = p_period_id)
           and (p_from is null or r.created_at >= p_from)
           and (p_to is null or r.created_at <= p_to)
    )
    select ev.actor_id as actor_id,
           coalesce(pr.full_name, pr.email, ev.actor_id::text) as full_name,
           count(*) filter (where ev.kind = 'accepted')::bigint as accepted,
           count(*) filter (where ev.kind = 'evaluations')::bigint as evaluations,
           count(*) filter (where ev.kind = 'endorsements')::bigint as endorsements,
           count(*) filter (where ev.kind = 'decisions')::bigint as decisions,
           count(*) filter (where ev.kind = 'documents_decided')::bigint as documents_decided,
           count(*) filter (where ev.kind = 'releases_recorded')::bigint as releases_recorded
      from events ev
      left join public.profiles pr on pr.id = ev.actor_id
     group by ev.actor_id, pr.full_name, pr.email
     order by 6 desc, 4 desc, 2 asc;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Entity timeline (§8 / §9.3)
-- -----------------------------------------------------------------------------
create or replace function public.get_entity_timeline(
    p_entity_type text,
    p_entity_id   bigint,
    p_limit       int default 50,
    p_after       timestamptz default null,
    p_after_id    bigint default null
) returns table (
    occurred_at timestamptz,
    kind        text,
    actor_id    uuid,
    actor_name  text,
    capability  text,
    summary     text,
    remarks     text,
    ref_table   text,
    ref_id      bigint
)
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor  uuid := auth.uid();
    v_type   text := nullif(lower(btrim(coalesce(p_entity_type, ''))), '');
    v_limit  integer;
    v_found  bigint;
    v_owner  uuid;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to view a timeline.', 'timeline');
    end if;

    if v_type is null or v_type not in ('application', 'document', 'beneficiary', 'service_activity') then
        perform public.neap_raise(
            'VALIDATION', 'Entity type must be application, document, beneficiary or service_activity.',
            'timeline', null, 'p_entity_type'
        );
    end if;

    v_limit := greatest(1, least(coalesce(p_limit, 50), 200));

    -- -------------------------------------------------------------------------
    -- application timeline
    -- -------------------------------------------------------------------------
    if v_type = 'application' then
        select a.id, a.user_id into v_found, v_owner
          from public.applications a
         where a.id = p_entity_id;
        if v_found is null then
            perform public.neap_raise('NOT_FOUND', 'Application not found.', 'timeline', null, 'p_entity_id');
        end if;
        if v_owner is distinct from v_actor
           and not public.is_staff()
           and not public.has_capability('audit.view') then
            perform public.neap_raise('FORBIDDEN', 'You cannot view this application timeline.', 'timeline');
        end if;

        return query
        with events as (
            select h.created_at as occurred_at,
                   'status_change'::text as kind,
                   h.changed_by as actor_id,
                   null::text as actor_name,
                   h.changed_by_capability as capability,
                   ('Status: ' || coalesce(h.from_status::text, 'none')
                       || ' -> ' || h.to_status::text)::text as summary,
                   h.remarks as remarks,
                   'application_status_history'::text as ref_table,
                   h.id as ref_id
              from public.application_status_history h
             where h.application_id = p_entity_id
            union all
            select e.created_at, 'evaluation', e.evaluator_id, null::text, 'application.review',
                   'Evaluation: ' || e.eligibility::text || ' / ' || e.recommendation,
                   e.findings, 'application_evaluations', e.id
              from public.application_evaluations e
             where e.application_id = p_entity_id
            union all
            select en.created_at, 'endorsement', en.endorsed_by, null::text, 'application.endorse',
                   'Endorsed for decision',
                   en.remarks, 'application_endorsements', en.id
              from public.application_endorsements en
             where en.application_id = p_entity_id
            union all
            select d.created_at, 'decision', d.decided_by, null::text, 'application.decide',
                   'Decision: ' || d.decision
                       || case when d.waitlist_rank is not null
                               then ' (rank ' || d.waitlist_rank::text || ')'
                               else '' end,
                   d.remarks, 'application_decisions', d.id
              from public.application_decisions d
             where d.application_id = p_entity_id
            union all
            select w.listed_at, 'waitlist_listed', null::uuid, null::text, 'application.decide',
                   'Waitlisted at rank ' || w.rank::text,
                   null::text, 'application_waitlist', w.id
              from public.application_waitlist w
             where w.application_id = p_entity_id
            union all
            select w.resolved_at, 'waitlist_resolved', w.resolved_by, null::text, 'application.decide',
                   'Waitlist ' || w.status
                       || coalesce(' (' || w.resolution_reason || ')', ''),
                   w.resolution_reason, 'application_waitlist', w.id
              from public.application_waitlist w
             where w.application_id = p_entity_id
               and w.resolved_at is not null
            union all
            select coalesce(b.approved_at, b.created_at), 'beneficiary', b.created_by,
                   null::text, 'beneficiary.manage',
                   'Beneficiary #' || b.id::text || ' (' || b.status || ')',
                   b.remarks, 'beneficiaries', b.id
              from public.beneficiaries b
             where b.application_id = p_entity_id
            union all
            select r.created_at, 'release', r.recorded_by, null::text, 'release.manage',
                   'Grant release ' || r.status::text || ' (' || r.amount::text || ')',
                   r.notes, 'scholarship_releases', r.id
              from public.scholarship_releases r
             where r.application_id = p_entity_id
            union all
            select al.created_at, 'activity', al.user_id, al.user_name, al.category,
                   al.description, null::text, 'activity_logs', al.id
              from public.activity_logs al
             where al.subject_type = 'application'
               and al.subject_id = p_entity_id
        )
        select ev.occurred_at,
               ev.kind,
               ev.actor_id,
               coalesce(pr.full_name, ev.actor_name) as actor_name,
               ev.capability,
               ev.summary,
               ev.remarks,
               ev.ref_table,
               ev.ref_id
          from events ev
          left join public.profiles pr on pr.id = ev.actor_id
         where p_after is null
            or ev.occurred_at < p_after
            or (ev.occurred_at = p_after
                and (p_after_id is null or ev.ref_id < p_after_id))
         order by ev.occurred_at desc, ev.ref_id desc
         limit v_limit;
        return;
    end if;

    -- -------------------------------------------------------------------------
    -- document timeline
    -- -------------------------------------------------------------------------
    if v_type = 'document' then
        select d.id, a.user_id into v_found, v_owner
          from public.application_documents d
          join public.applications a on a.id = d.application_id
         where d.id = p_entity_id;
        if v_found is null then
            perform public.neap_raise('NOT_FOUND', 'Document not found.', 'timeline', null, 'p_entity_id');
        end if;
        if v_owner is distinct from v_actor
           and not public.is_staff()
           and not public.has_capability('audit.view') then
            perform public.neap_raise('FORBIDDEN', 'You cannot view this document timeline.', 'timeline');
        end if;

        return query
        with events as (
            select h.created_at as occurred_at,
                   'status_change'::text as kind,
                   h.changed_by as actor_id,
                   null::text as actor_name,
                   h.changed_by_capability as capability,
                   ('Status: ' || coalesce(h.from_status::text, 'none')
                       || ' -> ' || h.to_status::text)::text as summary,
                   h.remarks as remarks,
                   'document_status_history'::text as ref_table,
                   h.id as ref_id
              from public.document_status_history h
             where h.document_id = p_entity_id
            union all
            select v.verification_date, 'verification', v.verified_by, null::text, 'document.verify',
                   'Verification: ' || v.verification_status::text,
                   v.verification_remarks, 'document_verifications', v.id
              from public.document_verifications v
             where v.document_id = p_entity_id
            union all
            select coalesce(dv.uploaded_at, dv.created_at), 'version', dv.uploaded_by,
                   null::text, 'owner',
                   'Version ' || dv.version_number::text || ' (' || dv.version_status::text || ')',
                   null::text, 'document_versions', dv.id
              from public.document_versions dv
             where dv.document_id = p_entity_id
            union all
            select al.created_at, 'activity', al.user_id, al.user_name, al.category,
                   al.description, null::text, 'activity_logs', al.id
              from public.activity_logs al
             where al.subject_type = 'document'
               and al.subject_id = p_entity_id
        )
        select ev.occurred_at,
               ev.kind,
               ev.actor_id,
               coalesce(pr.full_name, ev.actor_name) as actor_name,
               ev.capability,
               ev.summary,
               ev.remarks,
               ev.ref_table,
               ev.ref_id
          from events ev
          left join public.profiles pr on pr.id = ev.actor_id
         where p_after is null
            or ev.occurred_at < p_after
            or (ev.occurred_at = p_after
                and (p_after_id is null or ev.ref_id < p_after_id))
         order by ev.occurred_at desc, ev.ref_id desc
         limit v_limit;
        return;
    end if;

    -- -------------------------------------------------------------------------
    -- beneficiary timeline
    -- -------------------------------------------------------------------------
    if v_type = 'beneficiary' then
        select b.id, b.user_id into v_found, v_owner
          from public.beneficiaries b
         where b.id = p_entity_id;
        if v_found is null then
            perform public.neap_raise('NOT_FOUND', 'Beneficiary not found.', 'timeline', null, 'p_entity_id');
        end if;
        if v_owner is distinct from v_actor
           and not public.is_staff()
           and not public.has_capability('audit.view')
           and not public.has_capability('beneficiary.manage') then
            perform public.neap_raise('FORBIDDEN', 'You cannot view this beneficiary timeline.', 'timeline');
        end if;

        return query
        with events as (
            select coalesce(b.approved_at, b.created_at) as occurred_at,
                   'beneficiary'::text as kind,
                   b.created_by as actor_id,
                   null::text as actor_name,
                   'beneficiary.manage'::text as capability,
                   ('Beneficiary #' || b.id::text || ' (' || b.status || ')')::text as summary,
                   b.remarks as remarks,
                   'beneficiaries'::text as ref_table,
                   b.id as ref_id
              from public.beneficiaries b
             where b.id = p_entity_id
            union all
            select r.created_at, 'release', r.recorded_by, null::text, 'release.manage',
                   'Grant release ' || r.status::text || ' (' || r.amount::text || ')',
                   coalesce(r.cancel_reason, r.notes), 'scholarship_releases', r.id
              from public.scholarship_releases r
             where r.beneficiary_id = p_entity_id
            union all
            select al.created_at, 'activity', al.user_id, al.user_name, al.category,
                   al.description, null::text, 'activity_logs', al.id
              from public.activity_logs al
             where al.subject_type = 'beneficiary'
               and al.subject_id = p_entity_id
        )
        select ev.occurred_at,
               ev.kind,
               ev.actor_id,
               coalesce(pr.full_name, ev.actor_name) as actor_name,
               ev.capability,
               ev.summary,
               ev.remarks,
               ev.ref_table,
               ev.ref_id
          from events ev
          left join public.profiles pr on pr.id = ev.actor_id
         where p_after is null
            or ev.occurred_at < p_after
            or (ev.occurred_at = p_after
                and (p_after_id is null or ev.ref_id < p_after_id))
         order by ev.occurred_at desc, ev.ref_id desc
         limit v_limit;
        return;
    end if;

    -- -------------------------------------------------------------------------
    -- service_activity timeline (service activities are readable by all
    -- signed-in users through the existing policy)
    -- -------------------------------------------------------------------------
    select sa.id, sa.created_by into v_found, v_owner
      from public.service_activities sa
     where sa.id = p_entity_id;
    if v_found is null then
        perform public.neap_raise('NOT_FOUND', 'Service activity not found.', 'timeline', null, 'p_entity_id');
    end if;

    return query
    with events as (
        select coalesce(sa.created_at, now()) as occurred_at,
               'service_activity'::text as kind,
               sa.created_by as actor_id,
               null::text as actor_name,
               'service.manage'::text as capability,
               ('Activity "' || sa.title || '" (' || sa.status::text || ')')::text as summary,
               null::text as remarks,
               'service_activities'::text as ref_table,
               sa.id as ref_id
          from public.service_activities sa
         where sa.id = p_entity_id
        union all
        select coalesce(sp.verified_at, sp.updated_at, sp.created_at), 'participation',
               sp.verified_by, null::text, 'service.manage',
               'Participation for ' || coalesce(stu.full_name, sp.user_id::text)
                   || ': ' || sp.status::text,
               sp.remarks, 'service_participations', sp.id
          from public.service_participations sp
          left join public.profiles stu on stu.id = sp.user_id
         where sp.service_activity_id = p_entity_id
        union all
        select al.created_at, 'activity', al.user_id, al.user_name, al.category,
               al.description, null::text, 'activity_logs', al.id
          from public.activity_logs al
         where al.subject_type = 'service_activity'
           and al.subject_id = p_entity_id
    )
    select ev.occurred_at,
           ev.kind,
           ev.actor_id,
           coalesce(pr.full_name, ev.actor_name) as actor_name,
           ev.capability,
           ev.summary,
           ev.remarks,
           ev.ref_table,
           ev.ref_id
      from events ev
      left join public.profiles pr on pr.id = ev.actor_id
     where p_after is null
        or ev.occurred_at < p_after
        or (ev.occurred_at = p_after
            and (p_after_id is null or ev.ref_id < p_after_id))
     order by ev.occurred_at desc, ev.ref_id desc
     limit v_limit;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Grants
-- -----------------------------------------------------------------------------
grant select on public.v_report_applications to authenticated;
revoke all on public.v_report_applications from anon;
grant usage, select on all sequences in schema public to authenticated;

revoke all on function public.upsert_service_activity(bigint, text, text, text, date, text, text, bigint) from public, anon;
grant execute on function public.upsert_service_activity(bigint, text, text, text, date, text, text, bigint) to authenticated;

revoke all on function public.assign_service_participants(bigint, uuid[], bigint[]) from public, anon;
grant execute on function public.assign_service_participants(bigint, uuid[], bigint[]) to authenticated;

revoke all on function public.record_service_participation(bigint, text, text) from public, anon;
grant execute on function public.record_service_participation(bigint, text, text) to authenticated;

revoke all on function public.report_applications(bigint, text) from public, anon;
grant execute on function public.report_applications(bigint, text) to authenticated;

revoke all on function public.report_program_overview(bigint) from public, anon;
grant execute on function public.report_program_overview(bigint) to authenticated;

revoke all on function public.report_document_verification(bigint) from public, anon;
grant execute on function public.report_document_verification(bigint) to authenticated;

revoke all on function public.report_beneficiaries(bigint, text) from public, anon;
grant execute on function public.report_beneficiaries(bigint, text) to authenticated;

revoke all on function public.report_releases(bigint) from public, anon;
grant execute on function public.report_releases(bigint) to authenticated;

revoke all on function public.report_service(bigint) from public, anon;
grant execute on function public.report_service(bigint) to authenticated;

revoke all on function public.report_staff_performance(bigint, timestamptz, timestamptz) from public, anon;
grant execute on function public.report_staff_performance(bigint, timestamptz, timestamptz) to authenticated;

revoke all on function public.get_entity_timeline(text, bigint, integer, timestamptz, bigint) from public, anon;
grant execute on function public.get_entity_timeline(text, bigint, integer, timestamptz, bigint) to authenticated;

-- =============================================================================
-- End of migration 20261219180000_phase3_service_reports.sql
-- =============================================================================
