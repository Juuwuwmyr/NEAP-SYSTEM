-- Adds the two new online requirement types used by the student portal:
--   guardian_selfie  – selfie of the parent/guardian holding their valid ID
--   landbank         – LandBank account screenshot (gallery upload, college)
--
-- Run this in the Supabase SQL Editor before students submit these documents.
-- `add value if not exists` keeps the script safe to re-run.

alter type public.document_type add value if not exists 'guardian_selfie';
alter type public.document_type add value if not exists 'landbank';
