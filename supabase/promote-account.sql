-- ============================================================================
-- E-NEAP · fix "signed in as admin but landed on the Student panel"
-- ============================================================================
-- Every account created through Supabase Auth is inserted by handle_new_user()
-- with role = 'student' on purpose (so nobody can self-register as admin).
-- The only promotion in the migration is section 8b, which targets exactly
-- admin@neap.gov.ph and staff@neap.gov.ph.
--
-- So an account you created with ANY OTHER email stays a student forever, and
-- the portal (correctly) sends it to the Student panel after sign-in.
--
-- Run the statements below in the Supabase Dashboard → SQL Editor.
-- (They are plain UPDATEs; run them as the project owner / service role.)
-- ============================================================================

-- 1) See what every account currently is.
select email, full_name, role, is_active, created_at
from public.profiles
order by created_at;

-- 2) Promote YOUR admin account. Replace the email with the address you sign in with.
--    Run one of these, not both.
update public.profiles set role = 'admin' where email = 'YOUR_ADMIN_EMAIL@example.com';
-- update public.profiles set role = 'staff' where email = 'YOUR_STAFF_EMAIL@example.com';

-- 3) Confirm it took effect, then sign out and sign in again in the portal.
select email, role, is_active from public.profiles where role in ('admin', 'staff');

-- ----------------------------------------------------------------------------
-- Notes
-- ----------------------------------------------------------------------------
-- * The role lives in public.profiles.role — not in Supabase Auth metadata —
--   so editing the user in Dashboard → Authentication → Users does NOT change
--   the panel. Only this column does.
-- * Already have one working admin? You can skip SQL entirely: sign in as that
--   admin → Admin → User Accounts → edit the account → set Role → Save.
-- * The default seeded accounts, if you created them, are:
--     admin@neap.gov.ph  → admin
--     staff@neap.gov.ph  → staff
--   (section 8b of supabase/migrations/20261213000000_init_neap.sql promotes them)
-- ============================================================================
