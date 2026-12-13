-- =============================================================================
-- E-NEAP · Supabase schema, security and seed data
-- Source: MySQL database `neap_system` (Laravel 13 + Inertia + React app)
-- Target: Supabase (PostgreSQL 15+, Supabase Auth, RLS, Storage)
--
-- Run this in the Supabase SQL Editor on a NEW project, or as a migration
-- with the Supabase CLI. Sections:
--   1. Enum types
--   2. profiles (replaces Laravel `users`) + auth triggers
--   3. Domain tables
--   4. Indexes
--   5. updated_at triggers
--   6. Row Level Security policies
--   7. Private `documents` Storage bucket + policies
--   8. Seed data (settings, announcements, existing sample application)
--
-- IMPORTANT
--   * Laravel's `users` table is replaced by Supabase Auth. Login accounts
--     live in auth.users; public.profiles mirrors name, role, Student ID/LRN
--     and is_active. Password hashes from MySQL are NOT migrated — create the
--     accounts in Authentication -> Users and set new passwords.
--   * Laravel infrastructure tables (sessions, cache, jobs, migrations,
--     password_reset_tokens) are intentionally NOT recreated.
--   * Document files stored in Laravel's private disk / Cloudflare R2 are not
--     part of a SQL dump. Re-upload them to the `documents` bucket.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Enum types
-- -----------------------------------------------------------------------------
do $$
begin
    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'user_role') then
        create type public.user_role as enum ('student', 'staff', 'admin');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'school_type') then
        create type public.school_type as enum ('public', 'private');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'application_type') then
        create type public.application_type as enum ('new', 'renewal');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'application_status') then
        create type public.application_status as enum ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'incomplete');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'eligibility_status') then
        create type public.eligibility_status as enum ('pending', 'eligible', 'ineligible');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'obligation_choice') then
        create type public.obligation_choice as enum ('school_cleanup', 'coastal_cleanup', 'tree_planting');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'document_type') then
        create type public.document_type as enum ('application_form', 'affidavit', 'birth_certificate', 'residency_cert', 'parent_id', 'enrollment_cert', 'good_moral', 'transcript', 'photo', 'others');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'submission_type') then
        create type public.submission_type as enum ('camera', 'upload', 'f2f');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'verification_state') then
        create type public.verification_state as enum ('pending', 'verified', 'invalid');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'document_status') then
        create type public.document_status as enum ('submitted', 'under_verification', 'verified', 'for_correction', 'rejected');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'camera_security_status') then
        create type public.camera_security_status as enum ('secure_capture', 'review_required', 'suspicious', 'camera_verification_unavailable');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'authenticity_assessment') then
        create type public.authenticity_assessment as enum ('no_significant_indicators', 'review_required', 'possible_manipulation', 'assessment_unavailable');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'image_quality_status') then
        create type public.image_quality_status as enum ('passed', 'review_required', 'failed', 'unavailable');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'duplicate_status') then
        create type public.duplicate_status as enum ('none', 'possible_duplicate', 'unavailable');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'manipulation_risk_level') then
        create type public.manipulation_risk_level as enum ('none', 'low', 'medium', 'high', 'unknown');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'ocr_status') then
        create type public.ocr_status as enum ('extracted', 'unavailable', 'failed', 'not_run');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'capture_session_status') then
        create type public.capture_session_status as enum ('started', 'submitted', 'expired', 'invalid');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'verification_decision') then
        create type public.verification_decision as enum ('verified', 'for_correction', 'rejected', 'investigation');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'document_version_status') then
        create type public.document_version_status as enum ('submitted', 'superseded', 'verified', 'for_correction', 'rejected');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'request_status') then
        create type public.request_status as enum ('requested', 'submitted', 'resolved');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'service_activity_status') then
        create type public.service_activity_status as enum ('planned', 'ongoing', 'completed', 'cancelled');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'participation_status') then
        create type public.participation_status as enum ('assigned', 'attended', 'completed', 'absent');
    end if;

    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where n.nspname = 'public' and t.typname = 'release_status') then
        create type public.release_status as enum ('scheduled', 'released', 'claimed', 'cancelled');
    end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. profiles + auth triggers
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
    id            uuid primary key references auth.users (id) on delete cascade,
    email         text not null unique,
    full_name     text not null,
    student_id_no text unique,
    role          public.user_role not null default 'student',
    is_active     boolean not null default true,
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now()
);

-- Role helpers are SECURITY DEFINER so they can read profiles without
-- recursing into the profiles RLS policy.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.is_active
          and p.role in ('staff', 'admin')
    );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.is_active
          and p.role = 'admin'
    );
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

-- Every new auth user becomes a student profile. Role is deliberately
-- hard-coded: it must never be taken from user-supplied sign-up metadata,
-- otherwise anyone could self-register as admin. Promote accounts with the
-- UPDATE statements in section 8 (run with the service role).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.profiles (id, email, full_name, student_id_no, role)
    values (
        new.id,
        new.email,
        coalesce(
            nullif(new.raw_user_meta_data ->> 'full_name', ''),
            nullif(new.raw_user_meta_data ->> 'name', ''),
            split_part(new.email, '@', 1)
        ),
        nullif(new.raw_user_meta_data ->> 'student_id_no', ''),
        'student'
    )
    on conflict (id) do nothing;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

-- Keep the mirrored email in sync when it changes in Supabase Auth.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    -- The guard trigger below would reject this email change because the
    -- acting JWT still belongs to the user; flag it as a trusted sync.
    perform set_config('neap.bypass_profile_guard', 'on', true);

    update public.profiles
       set email = new.email
     where id = new.id;

    perform set_config('neap.bypass_profile_guard', 'off', true);

    return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
    after update of email on auth.users
    for each row
    when (new.email is distinct from old.email)
    execute function public.handle_user_email_change();

-- Students may edit their own profile, but not escalate role / reactivate
-- themselves / change their Student ID or mirrored email.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if coalesce(current_setting('neap.bypass_profile_guard', true), 'off') = 'on' then
        return new;
    end if;

    if auth.uid() is not null and not public.is_admin() then
        if new.role is distinct from old.role
           or new.is_active is distinct from old.is_active
           or new.student_id_no is distinct from old.student_id_no
           or new.email is distinct from old.email then
            raise exception 'Only administrators can change role, account status, email or Student ID / LRN.';
        end if;
    end if;

    return new;
end;
$$;

drop trigger if exists protect_profile_fields on public.profiles;
create trigger protect_profile_fields
    before update on public.profiles
    for each row execute function public.protect_profile_fields();

-- Students may fill in and submit an application, but must never set
-- eligibility, evaluation or approval fields themselves.
create or replace function public.protect_application_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is not null and not public.is_staff() then
        if tg_op = 'INSERT' then
            new.status := 'draft';
            new.eligibility := 'pending';
            new.evaluation_remarks := null;
            new.recommended_for_approval := false;
            new.forwarded_to_head := false;
            new.evaluated_by := null;
            new.evaluated_at := null;
            new.forwarded_at := null;
            new.reviewed_by := null;
            new.reviewed_at := null;
        else
            if new.user_id is distinct from old.user_id
               or new.eligibility is distinct from old.eligibility
               or new.evaluation_remarks is distinct from old.evaluation_remarks
               or new.recommended_for_approval is distinct from old.recommended_for_approval
               or new.forwarded_to_head is distinct from old.forwarded_to_head
               or new.evaluated_by is distinct from old.evaluated_by
               or new.evaluated_at is distinct from old.evaluated_at
               or new.forwarded_at is distinct from old.forwarded_at
               or new.reviewed_by is distinct from old.reviewed_by
               or new.reviewed_at is distinct from old.reviewed_at then
                raise exception 'Only NEAP staff can evaluate or review an application.';
            end if;

            if new.status is distinct from old.status
               and new.status not in ('submitted', 'incomplete') then
                raise exception 'Students may only submit their application or mark it incomplete.';
            end if;
        end if;
    end if;

    return new;
end;
$$;

-- Students may capture or resubmit a document, but verification and
-- assessment fields belong to NEAP staff / the assessment service.
create or replace function public.protect_document_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is not null and not public.is_staff() then
        if tg_op = 'INSERT' then
            new.document_status := 'submitted';
            new.verification_status := 'pending';
            new.is_verified := false;
            new.verified_by := null;
            new.verified_at := null;
            new.received_by := null;
            new.received_at := null;
            new.locked_at := null;
            new.remarks := null;
            new.camera_security_status := 'camera_verification_unavailable';
            new.authenticity_assessment := 'assessment_unavailable';
            new.image_quality_status := 'unavailable';
            new.duplicate_status := 'unavailable';
            new.current_version := 1;
        else
            if old.document_status = 'verified' or old.locked_at is not null then
                raise exception 'This document is locked because it has already been verified. Ask NEAP staff to reopen it for correction.';
            end if;

            if new.application_id is distinct from old.application_id
               or new.document_type is distinct from old.document_type
               or new.submission_type is distinct from old.submission_type
               or new.camera_security_status is distinct from old.camera_security_status
               or new.authenticity_assessment is distinct from old.authenticity_assessment
               or new.image_quality_status is distinct from old.image_quality_status
               or new.duplicate_status is distinct from old.duplicate_status
               or new.received_by is distinct from old.received_by
               or new.received_at is distinct from old.received_at then
                raise exception 'Only NEAP staff or the assessment service can change verification fields.';
            end if;

            -- A student update is a resubmission, so the document returns to
            -- the pending queue and any prior correction remarks are cleared.
            new.document_status := 'submitted';
            new.verification_status := 'pending';
            new.is_verified := false;
            new.verified_by := null;
            new.verified_at := null;
            new.locked_at := null;
            new.remarks := null;
        end if;
    end if;

    return new;
end;
$$;

-- A new document version is always recorded as a student submission; the
-- verification state is changed by staff only.
create or replace function public.protect_document_version_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is not null and not public.is_staff() then
        if exists (
            select 1
            from public.application_documents d
            where d.id = new.document_id
              and (d.document_status = 'verified' or d.locked_at is not null)
        ) then
            raise exception 'This document is locked because it has already been verified. Ask NEAP staff to reopen it for correction.';
        end if;

        new.version_status := 'submitted';
        new.uploaded_by := auth.uid();
    end if;

    return new;
end;
$$;

-- Audit rows take their identity from the signed-in account, not from
-- whatever the client sent.
create or replace function public.set_activity_identity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is not null then
        new.user_id := auth.uid();
        select p.full_name, p.role::text
          into new.user_name, new.user_role
          from public.profiles p
         where p.id = auth.uid();
    end if;

    return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Domain tables
-- -----------------------------------------------------------------------------
create table if not exists public.applicant_profiles (
    id              bigint generated by default as identity primary key,
    user_id         uuid not null unique references public.profiles (id) on delete cascade,
    last_name       text not null,
    given_name      text not null,
    middle_name     text,
    house_no        text,
    street_sitio    text,
    barangay        text,
    municipality    text not null default 'Naujan',
    province        text not null default 'Oriental Mindoro',
    birthday        date,
    age             smallint,
    civil_status    text,
    contact_no      text,
    place_of_birth  text,
    height          numeric(5, 2),
    weight          numeric(5, 2),
    email_address   text,
    special_skills  text,
    photo           text,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);

create table if not exists public.educational_backgrounds (
    id               bigint generated by default as identity primary key,
    user_id          uuid not null unique references public.profiles (id) on delete cascade,
    school_name      text not null,
    year_level       text not null,
    school_type      public.school_type not null,
    course_major     text,
    academic_standing text,
    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now()
);

create table if not exists public.family_backgrounds (
    id                     bigint generated by default as identity primary key,
    user_id                uuid not null unique references public.profiles (id) on delete cascade,
    father_name            text,
    father_occupation      text,
    mother_name            text,
    mother_occupation      text,
    contact_numbers        text,
    address                text,
    household_annual_income numeric(12, 2),
    siblings               jsonb,
    created_at             timestamptz not null default now(),
    updated_at             timestamptz not null default now()
);

create table if not exists public.parents_guardians (
    id              bigint generated by default as identity primary key,
    user_id         uuid not null unique references public.profiles (id) on delete cascade,
    name            text not null,
    relationship    text not null,
    occupation      text,
    signature       text,
    signature_path  text,
    contact_no      text,
    address         text,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);

create table if not exists public.applications (
    id                          bigint generated by default as identity primary key,
    user_id                     uuid not null references public.profiles (id) on delete cascade,
    application_type            public.application_type not null default 'new',
    school_year                 text,
    semester                    text,
    reference_no                text unique,
    status                      public.application_status not null default 'draft',
    eligibility                 public.eligibility_status not null default 'pending',
    evaluation_remarks          text,
    recommended_for_approval    boolean not null default false,
    forwarded_to_head           boolean not null default false,
    evaluated_by                uuid references public.profiles (id) on delete set null,
    evaluated_at                timestamptz,
    forwarded_at                timestamptz,
    essay                       text,
    service_obligation_willing  boolean not null default false,
    service_obligation_choice   public.obligation_choice,
    remarks                     text,
    declaration_name            text,
    declaration_accepted        boolean not null default false,
    declaration_signed_at       timestamptz,
    submitted_at                timestamptz,
    reviewed_by                 uuid references public.profiles (id) on delete set null,
    reviewed_at                 timestamptz,
    created_at                  timestamptz not null default now(),
    updated_at                  timestamptz not null default now()
);

-- capture_session_id FK is added after document_capture_sessions exists
-- (the two tables reference each other).
create table if not exists public.application_documents (
    id                       bigint generated by default as identity primary key,
    application_id           bigint not null references public.applications (id) on delete cascade,
    document_type            public.document_type not null,
    submission_type          public.submission_type not null default 'camera',
    file_path                text,
    file_name                text,
    original_filename        text,
    file_type                text,
    file_size                bigint,
    sha256_hash              text,
    received_at              timestamptz,
    received_by              uuid references public.profiles (id) on delete set null,
    is_verified              boolean not null default false,
    verification_status      public.verification_state not null default 'pending',
    document_status          public.document_status not null default 'submitted',
    current_version          integer not null default 1,
    capture_session_id       bigint,
    camera_security_status   public.camera_security_status not null default 'camera_verification_unavailable',
    authenticity_assessment  public.authenticity_assessment not null default 'assessment_unavailable',
    image_quality_status     public.image_quality_status not null default 'unavailable',
    duplicate_status         public.duplicate_status not null default 'unavailable',
    submitted_at             timestamptz,
    locked_at                timestamptz,
    last_assessed_at         timestamptz,
    verified_by              uuid references public.profiles (id) on delete set null,
    verified_at              timestamptz,
    remarks                  text,
    created_at               timestamptz not null default now(),
    updated_at               timestamptz not null default now()
);

create table if not exists public.document_capture_sessions (
    id                      bigint generated by default as identity primary key,
    token                   text not null unique,
    user_id                 uuid not null references public.profiles (id) on delete cascade,
    application_id          bigint references public.applications (id) on delete set null,
    document_id             bigint references public.application_documents (id) on delete set null,
    document_type           text not null,
    status                  public.capture_session_status not null default 'started',
    capture_started_at      timestamptz not null default now(),
    capture_submitted_at    timestamptz,
    device_information      jsonb,
    integrity_check_results jsonb,
    ip_address              text,
    created_at              timestamptz not null default now(),
    updated_at              timestamptz not null default now()
);

do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'application_documents_capture_session_id_fkey') then
        alter table public.application_documents
            add constraint application_documents_capture_session_id_fkey
            foreign key (capture_session_id)
            references public.document_capture_sessions (id)
            on delete set null;
    end if;
end;
$$;

create table if not exists public.document_versions (
    id                  bigint generated by default as identity primary key,
    document_id         bigint not null references public.application_documents (id) on delete cascade,
    version_number      integer not null,
    file_path           text not null,
    original_filename   text,
    file_type           text,
    file_size           bigint,
    sha256_hash         text not null,
    capture_session_id  bigint references public.document_capture_sessions (id) on delete set null,
    uploaded_by         uuid references public.profiles (id) on delete set null,
    uploaded_at         timestamptz not null default now(),
    version_status      public.document_version_status not null default 'submitted',
    created_at          timestamptz not null default now(),
    updated_at          timestamptz not null default now(),
    constraint document_versions_document_version_unique unique (document_id, version_number)
);

create table if not exists public.document_security_assessments (
    id                      bigint generated by default as identity primary key,
    document_id             bigint not null references public.application_documents (id) on delete cascade,
    version_id              bigint references public.document_versions (id) on delete cascade,
    capture_session_id      bigint references public.document_capture_sessions (id) on delete set null,
    camera_security_status  public.camera_security_status not null,
    authenticity_assessment public.authenticity_assessment not null,
    manipulation_risk_level public.manipulation_risk_level not null default 'unknown',
    image_quality_status    public.image_quality_status not null,
    ocr_status              public.ocr_status not null,
    duplicate_status        public.duplicate_status not null,
    detected_indicators     jsonb,
    assessment_method       text not null,
    confidence_score        numeric(5, 4),
    assessment_date         timestamptz not null default now(),
    created_at              timestamptz not null default now(),
    updated_at              timestamptz not null default now()
);

create table if not exists public.document_verifications (
    id                   bigint generated by default as identity primary key,
    document_id          bigint not null references public.application_documents (id) on delete cascade,
    version_id           bigint references public.document_versions (id) on delete set null,
    verified_by          uuid references public.profiles (id) on delete set null,
    verification_status  public.verification_decision not null,
    verification_remarks text,
    verification_date    timestamptz not null default now(),
    created_at           timestamptz not null default now(),
    updated_at           timestamptz not null default now()
);

create table if not exists public.document_ocr_results (
    id                 bigint generated by default as identity primary key,
    document_id        bigint not null references public.application_documents (id) on delete cascade,
    version_id         bigint references public.document_versions (id) on delete cascade,
    extracted_text     text,
    extracted_fields   jsonb,
    mismatch_results   jsonb,
    ocr_confidence     numeric(5, 4),
    ocr_status         public.ocr_status not null,
    processed_at       timestamptz not null default now(),
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now()
);

create table if not exists public.document_requests (
    id              bigint generated by default as identity primary key,
    application_id  bigint not null references public.applications (id) on delete cascade,
    document_type   text not null,
    message         text,
    status          public.request_status not null default 'requested',
    requested_by    uuid references public.profiles (id) on delete set null,
    resolved_at     timestamptz,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);

create table if not exists public.announcements (
    id           bigint generated by default as identity primary key,
    title        text not null,
    body         text not null,
    category     text not null default 'info',
    is_published boolean not null default true,
    published_at timestamptz,
    created_by   uuid references public.profiles (id) on delete set null,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now()
);

create table if not exists public.settings (
    key        text primary key,
    value      text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
    id           bigint generated by default as identity primary key,
    user_id      uuid references public.profiles (id) on delete set null,
    user_name    text,
    user_role    text,
    action       text not null,
    category     text not null,
    description  text not null,
    subject_type text,
    subject_id   bigint,
    properties   jsonb,
    ip_address   text,
    user_agent   text,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now()
);

create table if not exists public.scholarship_releases (
    id             bigint generated by default as identity primary key,
    user_id        uuid not null references public.profiles (id) on delete cascade,
    application_id bigint references public.applications (id) on delete set null,
    school_year    text not null,
    semester       text not null,
    amount         numeric(12, 2) not null,
    status         public.release_status not null default 'scheduled',
    release_date   date,
    notes          text,
    recorded_by    uuid references public.profiles (id) on delete set null,
    created_at     timestamptz not null default now(),
    updated_at     timestamptz not null default now()
);

create table if not exists public.service_activities (
    id              bigint generated by default as identity primary key,
    title           text not null,
    description     text,
    location        text,
    activity_date   date,
    obligation_type text,
    status          public.service_activity_status not null default 'planned',
    created_by      uuid references public.profiles (id) on delete set null,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);

create table if not exists public.service_participations (
    id                  bigint generated by default as identity primary key,
    service_activity_id bigint not null references public.service_activities (id) on delete cascade,
    user_id             uuid not null references public.profiles (id) on delete cascade,
    application_id      bigint references public.applications (id) on delete set null,
    status              public.participation_status not null default 'assigned',
    remarks             text,
    verified_by         uuid references public.profiles (id) on delete set null,
    verified_at         timestamptz,
    created_at          timestamptz not null default now(),
    updated_at          timestamptz not null default now(),
    constraint service_participations_activity_user_unique unique (service_activity_id, user_id)
);

-- Ownership helpers used by document policies. SECURITY DEFINER avoids
-- recursive RLS lookups through applications / application_documents.
create or replace function public.owns_application(app_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.applications a
        where a.id = app_id
          and a.user_id = auth.uid()
    );
$$;

create or replace function public.owns_document(doc_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.application_documents d
        join public.applications a on a.id = d.application_id
        where d.id = doc_id
          and a.user_id = auth.uid()
    );
$$;

drop trigger if exists protect_application_fields on public.applications;
create trigger protect_application_fields
    before insert or update on public.applications
    for each row execute function public.protect_application_fields();

drop trigger if exists protect_document_fields on public.application_documents;
create trigger protect_document_fields
    before insert or update on public.application_documents
    for each row execute function public.protect_document_fields();

drop trigger if exists protect_document_version_fields on public.document_versions;
create trigger protect_document_version_fields
    before insert on public.document_versions
    for each row execute function public.protect_document_version_fields();

drop trigger if exists set_activity_identity on public.activity_logs;
create trigger set_activity_identity
    before insert on public.activity_logs
    for each row execute function public.set_activity_identity();

-- -----------------------------------------------------------------------------
-- 4. Indexes
-- -----------------------------------------------------------------------------
create index if not exists activity_logs_category_created_at_idx on public.activity_logs (category, created_at desc);
create index if not exists activity_logs_user_id_created_at_idx   on public.activity_logs (user_id, created_at desc);
create index if not exists activity_logs_created_at_idx          on public.activity_logs (created_at desc);

create index if not exists application_documents_application_id_idx      on public.application_documents (application_id);
create index if not exists application_documents_verified_by_idx         on public.application_documents (verified_by);
create index if not exists application_documents_received_by_idx         on public.application_documents (received_by);
create index if not exists application_documents_capture_session_id_idx  on public.application_documents (capture_session_id);
create index if not exists application_documents_sha256_hash_idx         on public.application_documents (sha256_hash);
create index if not exists application_documents_application_type_idx    on public.application_documents (application_id, document_type);

create index if not exists applications_user_id_idx        on public.applications (user_id);
create index if not exists applications_reviewed_by_idx    on public.applications (reviewed_by);
create index if not exists applications_evaluated_by_idx   on public.applications (evaluated_by);
create index if not exists applications_status_idx         on public.applications (status);

create index if not exists document_capture_sessions_application_id_idx on public.document_capture_sessions (application_id);
create index if not exists document_capture_sessions_document_id_idx    on public.document_capture_sessions (document_id);
create index if not exists document_capture_sessions_user_type_idx      on public.document_capture_sessions (user_id, document_type);

create index if not exists document_ocr_results_document_id_idx on public.document_ocr_results (document_id);
create index if not exists document_ocr_results_version_id_idx  on public.document_ocr_results (version_id);

create index if not exists document_requests_application_status_idx on public.document_requests (application_id, status);
create index if not exists document_requests_requested_by_idx       on public.document_requests (requested_by);

create index if not exists document_security_assessments_document_id_idx        on public.document_security_assessments (document_id);
create index if not exists document_security_assessments_version_id_idx         on public.document_security_assessments (version_id);
create index if not exists document_security_assessments_capture_session_id_idx on public.document_security_assessments (capture_session_id);

create index if not exists document_verifications_document_id_idx on public.document_verifications (document_id);
create index if not exists document_verifications_version_id_idx  on public.document_verifications (version_id);
create index if not exists document_verifications_verified_by_idx on public.document_verifications (verified_by);

create index if not exists document_versions_capture_session_id_idx on public.document_versions (capture_session_id);
create index if not exists document_versions_uploaded_by_idx        on public.document_versions (uploaded_by);
create index if not exists document_versions_sha256_hash_idx        on public.document_versions (sha256_hash);

create index if not exists announcements_created_by_idx on public.announcements (created_by);

create index if not exists scholarship_releases_user_id_idx              on public.scholarship_releases (user_id);
create index if not exists scholarship_releases_application_id_idx       on public.scholarship_releases (application_id);
create index if not exists scholarship_releases_recorded_by_idx          on public.scholarship_releases (recorded_by);
create index if not exists scholarship_releases_school_year_semester_idx on public.scholarship_releases (school_year, semester);

create index if not exists service_activities_status_date_idx on public.service_activities (status, activity_date);
create index if not exists service_activities_created_by_idx  on public.service_activities (created_by);

create index if not exists service_participations_user_id_idx        on public.service_participations (user_id);
create index if not exists service_participations_application_id_idx on public.service_participations (application_id);
create index if not exists service_participations_verified_by_idx    on public.service_participations (verified_by);

-- -----------------------------------------------------------------------------
-- 5. updated_at triggers
-- -----------------------------------------------------------------------------
do $$
declare
    t text;
begin
    foreach t in array array[
        'profiles',
        'applicant_profiles',
        'educational_backgrounds',
        'family_backgrounds',
        'parents_guardians',
        'applications',
        'application_documents',
        'document_capture_sessions',
        'document_versions',
        'document_security_assessments',
        'document_verifications',
        'document_ocr_results',
        'document_requests',
        'announcements',
        'settings',
        'activity_logs',
        'scholarship_releases',
        'service_activities',
        'service_participations'
    ] loop
        execute format('drop trigger if exists set_updated_at on public.%I', t);
        execute format(
            'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
            t
        );
    end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Row Level Security
-- -----------------------------------------------------------------------------
alter table public.profiles                    enable row level security;
alter table public.applicant_profiles          enable row level security;
alter table public.educational_backgrounds     enable row level security;
alter table public.family_backgrounds          enable row level security;
alter table public.parents_guardians           enable row level security;
alter table public.applications                enable row level security;
alter table public.application_documents       enable row level security;
alter table public.document_capture_sessions   enable row level security;
alter table public.document_versions           enable row level security;
alter table public.document_security_assessments enable row level security;
alter table public.document_verifications      enable row level security;
alter table public.document_ocr_results        enable row level security;
alter table public.document_requests          enable row level security;
alter table public.announcements               enable row level security;
alter table public.settings                    enable row level security;
alter table public.activity_logs               enable row level security;
alter table public.scholarship_releases        enable row level security;
alter table public.service_activities          enable row level security;
alter table public.service_participations      enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
    for select to authenticated
    using (id = auth.uid() or public.is_staff());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
    for update to authenticated
    using (id = auth.uid())
    with check (id = auth.uid());

drop policy if exists profiles_admin_all on public.profiles;
create policy profiles_admin_all on public.profiles
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- applicant_profiles
drop policy if exists applicant_profiles_owner on public.applicant_profiles;
create policy applicant_profiles_owner on public.applicant_profiles
    for all to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists applicant_profiles_staff_read on public.applicant_profiles;
create policy applicant_profiles_staff_read on public.applicant_profiles
    for select to authenticated
    using (public.is_staff());

drop policy if exists applicant_profiles_admin_all on public.applicant_profiles;
create policy applicant_profiles_admin_all on public.applicant_profiles
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- educational_backgrounds
drop policy if exists educational_backgrounds_owner on public.educational_backgrounds;
create policy educational_backgrounds_owner on public.educational_backgrounds
    for all to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists educational_backgrounds_staff_read on public.educational_backgrounds;
create policy educational_backgrounds_staff_read on public.educational_backgrounds
    for select to authenticated
    using (public.is_staff());

drop policy if exists educational_backgrounds_admin_all on public.educational_backgrounds;
create policy educational_backgrounds_admin_all on public.educational_backgrounds
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- family_backgrounds
drop policy if exists family_backgrounds_owner on public.family_backgrounds;
create policy family_backgrounds_owner on public.family_backgrounds
    for all to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists family_backgrounds_staff_read on public.family_backgrounds;
create policy family_backgrounds_staff_read on public.family_backgrounds
    for select to authenticated
    using (public.is_staff());

drop policy if exists family_backgrounds_admin_all on public.family_backgrounds;
create policy family_backgrounds_admin_all on public.family_backgrounds
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- parents_guardians
drop policy if exists parents_guardians_owner on public.parents_guardians;
create policy parents_guardians_owner on public.parents_guardians
    for all to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists parents_guardians_staff_read on public.parents_guardians;
create policy parents_guardians_staff_read on public.parents_guardians
    for select to authenticated
    using (public.is_staff());

drop policy if exists parents_guardians_admin_all on public.parents_guardians;
create policy parents_guardians_admin_all on public.parents_guardians
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- applications
drop policy if exists applications_owner_read on public.applications;
create policy applications_owner_read on public.applications
    for select to authenticated
    using (user_id = auth.uid());

drop policy if exists applications_owner_insert on public.applications;
create policy applications_owner_insert on public.applications
    for insert to authenticated
    with check (user_id = auth.uid());

drop policy if exists applications_owner_update on public.applications;
create policy applications_owner_update on public.applications
    for update to authenticated
    using (user_id = auth.uid() and status in ('draft', 'incomplete'))
    with check (user_id = auth.uid());

drop policy if exists applications_staff_read on public.applications;
create policy applications_staff_read on public.applications
    for select to authenticated
    using (public.is_staff());

drop policy if exists applications_staff_update on public.applications;
create policy applications_staff_update on public.applications
    for update to authenticated
    using (public.is_staff())
    with check (public.is_staff());

drop policy if exists applications_admin_all on public.applications;
create policy applications_admin_all on public.applications
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- application_documents
drop policy if exists application_documents_owner_read on public.application_documents;
create policy application_documents_owner_read on public.application_documents
    for select to authenticated
    using (public.owns_application(application_id));

drop policy if exists application_documents_owner_insert on public.application_documents;
create policy application_documents_owner_insert on public.application_documents
    for insert to authenticated
    with check (public.owns_application(application_id));

drop policy if exists application_documents_owner_update on public.application_documents;
create policy application_documents_owner_update on public.application_documents
    for update to authenticated
    using (public.owns_application(application_id))
    with check (public.owns_application(application_id));

drop policy if exists application_documents_staff_read on public.application_documents;
create policy application_documents_staff_read on public.application_documents
    for select to authenticated
    using (public.is_staff());

drop policy if exists application_documents_staff_insert on public.application_documents;
create policy application_documents_staff_insert on public.application_documents
    for insert to authenticated
    with check (public.is_staff());

drop policy if exists application_documents_staff_update on public.application_documents;
create policy application_documents_staff_update on public.application_documents
    for update to authenticated
    using (public.is_staff())
    with check (public.is_staff());

drop policy if exists application_documents_admin_all on public.application_documents;
create policy application_documents_admin_all on public.application_documents
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- document_capture_sessions
drop policy if exists capture_sessions_owner_read on public.document_capture_sessions;
create policy capture_sessions_owner_read on public.document_capture_sessions
    for select to authenticated
    using (user_id = auth.uid());

drop policy if exists capture_sessions_owner_insert on public.document_capture_sessions;
create policy capture_sessions_owner_insert on public.document_capture_sessions
    for insert to authenticated
    with check (user_id = auth.uid());

drop policy if exists capture_sessions_owner_update on public.document_capture_sessions;
create policy capture_sessions_owner_update on public.document_capture_sessions
    for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists capture_sessions_staff_read on public.document_capture_sessions;
create policy capture_sessions_staff_read on public.document_capture_sessions
    for select to authenticated
    using (public.is_staff());

drop policy if exists capture_sessions_admin_all on public.document_capture_sessions;
create policy capture_sessions_admin_all on public.document_capture_sessions
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- document_versions
drop policy if exists document_versions_owner_read on public.document_versions;
create policy document_versions_owner_read on public.document_versions
    for select to authenticated
    using (public.owns_document(document_id));

drop policy if exists document_versions_owner_insert on public.document_versions;
create policy document_versions_owner_insert on public.document_versions
    for insert to authenticated
    with check (public.owns_document(document_id));

drop policy if exists document_versions_staff_read on public.document_versions;
create policy document_versions_staff_read on public.document_versions
    for select to authenticated
    using (public.is_staff());

drop policy if exists document_versions_admin_all on public.document_versions;
create policy document_versions_admin_all on public.document_versions
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- document_security_assessments
drop policy if exists assessments_owner_read on public.document_security_assessments;
create policy assessments_owner_read on public.document_security_assessments
    for select to authenticated
    using (public.owns_document(document_id));

drop policy if exists assessments_staff_read on public.document_security_assessments;
create policy assessments_staff_read on public.document_security_assessments
    for select to authenticated
    using (public.is_staff());

drop policy if exists assessments_staff_write on public.document_security_assessments;
create policy assessments_staff_write on public.document_security_assessments
    for insert to authenticated
    with check (public.is_staff());

drop policy if exists assessments_admin_all on public.document_security_assessments;
create policy assessments_admin_all on public.document_security_assessments
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- document_verifications
drop policy if exists verifications_owner_read on public.document_verifications;
create policy verifications_owner_read on public.document_verifications
    for select to authenticated
    using (public.owns_document(document_id));

drop policy if exists verifications_staff_read on public.document_verifications;
create policy verifications_staff_read on public.document_verifications
    for select to authenticated
    using (public.is_staff());

drop policy if exists verifications_staff_insert on public.document_verifications;
create policy verifications_staff_insert on public.document_verifications
    for insert to authenticated
    with check (public.is_staff());

drop policy if exists verifications_admin_all on public.document_verifications;
create policy verifications_admin_all on public.document_verifications
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- document_ocr_results
drop policy if exists ocr_owner_read on public.document_ocr_results;
create policy ocr_owner_read on public.document_ocr_results
    for select to authenticated
    using (public.owns_document(document_id));

drop policy if exists ocr_staff_read on public.document_ocr_results;
create policy ocr_staff_read on public.document_ocr_results
    for select to authenticated
    using (public.is_staff());

drop policy if exists ocr_admin_all on public.document_ocr_results;
create policy ocr_admin_all on public.document_ocr_results
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- document_requests
drop policy if exists document_requests_owner_read on public.document_requests;
create policy document_requests_owner_read on public.document_requests
    for select to authenticated
    using (public.owns_application(application_id));

drop policy if exists document_requests_staff_all on public.document_requests;
create policy document_requests_staff_all on public.document_requests
    for all to authenticated
    using (public.is_staff())
    with check (public.is_staff());

-- announcements
drop policy if exists announcements_public_read on public.announcements;
create policy announcements_public_read on public.announcements
    for select to anon, authenticated
    using (is_published);

drop policy if exists announcements_staff_read on public.announcements;
create policy announcements_staff_read on public.announcements
    for select to authenticated
    using (public.is_staff());

drop policy if exists announcements_admin_all on public.announcements;
create policy announcements_admin_all on public.announcements
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- settings
drop policy if exists settings_public_read on public.settings;
create policy settings_public_read on public.settings
    for select to anon, authenticated
    using (true);

drop policy if exists settings_admin_all on public.settings;
create policy settings_admin_all on public.settings
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- activity_logs (append-only: no update / delete policies)
drop policy if exists activity_logs_insert_own on public.activity_logs;
create policy activity_logs_insert_own on public.activity_logs
    for insert to authenticated
    with check (user_id = auth.uid());

drop policy if exists activity_logs_staff_read on public.activity_logs;
create policy activity_logs_staff_read on public.activity_logs
    for select to authenticated
    using (public.is_staff());

-- scholarship_releases
drop policy if exists releases_owner_read on public.scholarship_releases;
create policy releases_owner_read on public.scholarship_releases
    for select to authenticated
    using (user_id = auth.uid());

drop policy if exists releases_staff_all on public.scholarship_releases;
create policy releases_staff_all on public.scholarship_releases
    for all to authenticated
    using (public.is_staff())
    with check (public.is_staff());

-- service_activities
drop policy if exists service_activities_read on public.service_activities;
create policy service_activities_read on public.service_activities
    for select to authenticated
    using (true);

drop policy if exists service_activities_staff_all on public.service_activities;
create policy service_activities_staff_all on public.service_activities
    for all to authenticated
    using (public.is_staff())
    with check (public.is_staff());

-- service_participations
drop policy if exists participations_owner_read on public.service_participations;
create policy participations_owner_read on public.service_participations
    for select to authenticated
    using (user_id = auth.uid());

drop policy if exists participations_staff_all on public.service_participations;
create policy participations_staff_all on public.service_participations
    for all to authenticated
    using (public.is_staff())
    with check (public.is_staff());

-- -----------------------------------------------------------------------------
-- 7. Private Storage bucket for captured documents
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'documents',
    'documents',
    false,
    15728640, -- 15 MB
    array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

-- Object path convention: {auth.uid()}/{application_id}/{document_type}/{file}
drop policy if exists documents_owner_read on storage.objects;
create policy documents_owner_read on storage.objects
    for select to authenticated
    using (
        bucket_id = 'documents'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists documents_staff_read on storage.objects;
create policy documents_staff_read on storage.objects
    for select to authenticated
    using (bucket_id = 'documents' and public.is_staff());

drop policy if exists documents_owner_upload on storage.objects;
create policy documents_owner_upload on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'documents'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists documents_owner_update on storage.objects;
create policy documents_owner_update on storage.objects
    for update to authenticated
    using (
        bucket_id = 'documents'
        and (storage.foldername(name))[1] = auth.uid()::text
    )
    with check (
        bucket_id = 'documents'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

-- No client DELETE policy: captured files stay for the audit trail. Cleanup is
-- done with the service role.

-- -----------------------------------------------------------------------------
-- 8. Seed data
-- -----------------------------------------------------------------------------

-- 8a. Backfill profiles for auth users created before the trigger existed.
--     Safe to re-run.
insert into public.profiles (id, email, full_name)
select
    u.id,
    u.email,
    coalesce(
        nullif(u.raw_user_meta_data ->> 'full_name', ''),
        nullif(u.raw_user_meta_data ->> 'name', ''),
        split_part(u.email, '@', 1)
    )
from auth.users u
where u.email is not null
on conflict (id) do nothing;

-- 8b. Promote the staff and admin accounts (run with the service role,
--     e.g. the SQL Editor). Has no effect if the accounts do not exist yet.
update public.profiles set role = 'admin'
where email = 'admin@neap.gov.ph' and role is distinct from 'admin';

update public.profiles set role = 'staff'
where email = 'staff@neap.gov.ph' and role is distinct from 'staff';

-- 8c. Settings
insert into public.settings (key, value) values
    ('academic_year',         '2026–2027'),
    ('application_deadline',  '2026-12-31'),
    ('semester',              '1st Semester'),
    ('college_benefit',       '2500'),
    ('shs_benefit',           '2000'),
    ('office_hours',          'Mon–Fri, 8:00 AM – 5:00 PM')
on conflict (key) do update set value = excluded.value;

-- 8d. Announcements (only inserted when the title does not exist yet)
do $$
declare
    admin_id uuid;
begin
    select id into admin_id from public.profiles where email = 'admin@neap.gov.ph';

    insert into public.announcements (title, body, category, is_published, published_at, created_by)
    select v.title, v.body, v.category, true, v.published_at, admin_id
    from (values
        ('AY 2026–2027 Application Period is now OPEN'::text,
         'All eligible students of Naujan, Oriental Mindoro may now apply for the NEAP Scholarship. Deadline: December 31, 2026.'::text,
         'important'::text,
         '2026-12-01 00:00:00+00'::timestamptz),
        ('Reminder: Submit Requirements in Person'::text,
         'All applicants are reminded that document submission is strictly face-to-face at the NEAP Office, Municipal Hall, Santiago, Naujan. Office hours: Mon–Fri, 8:00 AM – 5:00 PM.'::text,
         'reminder'::text,
         '2026-11-20 00:00:00+00'::timestamptz),
        ('NEAP Office Holiday Schedule'::text,
         'The NEAP Office will be closed on December 25–26, 2026 and January 1, 2027. Please plan your document submissions accordingly.'::text,
         'info'::text,
         '2026-11-15 00:00:00+00'::timestamptz)
    ) as v(title, body, category, published_at)
    where not exists (
        select 1 from public.announcements a where a.title = v.title
    );
end;
$$;

-- 8e. Existing sample student data, attached by email. Skipped with a notice
--     when the account has not been created yet.
do $$
declare
    student_id uuid;
begin
    select id into student_id
    from public.profiles
    where email = 'morenojumyr0@gmail.com';

    if student_id is null then
        raise notice 'Skipping sample application: no profile for morenojumyr0@gmail.com yet.';
        return;
    end if;

    insert into public.applicant_profiles (
        user_id, last_name, given_name, middle_name, house_no, street_sitio,
        barangay, municipality, province, birthday, age, civil_status,
        contact_no, place_of_birth, height, weight, email_address,
        special_skills, photo, created_at, updated_at
    ) values (
        student_id, 'Moreno', 'Jumyr', 'Manalo', '123', 'Sitio 6',
        'Kalinisan', 'Naujan', 'Oriental Mindoro', date '2004-07-21', 22, 'single',
        '09310020235', 'Kalinisan', 151.00, 26.00, 'morenojumyr0@gmail.com',
        'programming',
        null, -- photo lived in Laravel storage; upload it to Storage and update this path
        timestamptz '2026-12-11 18:47:51+00',
        timestamptz '2026-12-11 18:47:51+00'
    )
    on conflict (user_id) do nothing;

    insert into public.educational_backgrounds (
        user_id, school_name, year_level, school_type, course_major,
        academic_standing, created_at, updated_at
    ) values (
        student_id, 'Colegio De Naujan', '4th', 'public', 'ppp',
        '23',
        timestamptz '2026-12-11 18:48:21+00',
        timestamptz '2026-12-11 18:48:21+00'
    )
    on conflict (user_id) do nothing;

    insert into public.family_backgrounds (
        user_id, father_name, father_occupation, mother_name, mother_occupation,
        contact_numbers, address, household_annual_income, siblings,
        created_at, updated_at
    ) values (
        student_id, 'Julian', 'welder', 'myrna', 'sewer',
        '09310020235', 'Kalinisan Naujan Oriental Mindoro', 1233333.00,
        '[{"age": "23", "name": "Test", "grade_school": "Grade 12 - Naujan NHS"}, {"age": "24", "name": "Test"}, {"age": null, "name": null}, {"age": null, "name": null}]'::jsonb,
        timestamptz '2026-12-11 18:49:15+00',
        timestamptz '2026-12-11 21:38:53+00'
    )
    on conflict (user_id) do nothing;

    insert into public.parents_guardians (
        user_id, name, relationship, occupation, signature, signature_path,
        contact_no, address, created_at, updated_at
    ) values (
        student_id, 'Maria M. Moreno', 'Mother', 'Teacher', 'Maria M. Moreno', null,
        '09181234567', 'Kalinisan, Naujan, Oriental Mindoro',
        timestamptz '2026-12-11 21:04:28+00',
        timestamptz '2026-12-11 21:04:28+00'
    )
    on conflict (user_id) do nothing;

    insert into public.applications (
        user_id, application_type, reference_no, status, eligibility, essay,
        service_obligation_willing, declaration_accepted,
        submitted_at, created_at, updated_at
    ) values (
        student_id, 'new', 'NEAP-2026-00001', 'draft', 'pending', 'segdsgdfg',
        false, false,
        null,
        timestamptz '2026-12-11 18:49:32+00',
        timestamptz '2026-12-11 22:20:02+00'
    )
    on conflict (reference_no) do nothing;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Grants
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

-- Human-friendly application reference numbers: NEAP-2026-00002, ...
create sequence if not exists public.application_reference_seq start with 2;

create or replace function public.next_reference_no()
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
    return 'NEAP-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.application_reference_seq')::text, 5, '0');
end;
$$;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Lets the registration screen reject a Student ID / LRN that is already in
-- use without exposing other profile rows to anonymous visitors.
create or replace function public.student_id_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select candidate is not null
       and length(trim(candidate)) > 0
       and not exists (
           select 1 from public.profiles p where p.student_id_no = trim(candidate)
       );
$$;

grant execute on function public.student_id_available(text) to anon, authenticated;

grant select on public.settings to anon;
grant select on public.announcements to anon;

grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.owns_application(bigint) to authenticated;
grant execute on function public.owns_document(bigint) to authenticated;
grant execute on function public.next_reference_no() to authenticated;

-- Audit trail is append-only for every client role.
revoke update, delete on public.activity_logs from anon, authenticated;

-- =============================================================================
-- End of migration.
-- =============================================================================
