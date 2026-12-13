import { createClient } from '@supabase/supabase-js';

// The publishable (anon) key is designed to be shipped to browsers — Row Level
// Security enforces access. Env vars still win so the app can point at another
// Supabase project without editing code (e.g. a Vercel deployment).
const url = import.meta.env.VITE_SUPABASE_URL || 'https://xipwpshropudjtxuqfsr.supabase.co';
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_UUvDsdr6vC3Xd7DSQj5wow_DytDHJCt';

export const isSupabaseConfigured = Boolean(
    url && anonKey && !url.includes('your-project-ref') && !anonKey.includes('your-anon-public-key')
);

export const supabase = isSupabaseConfigured
    ? createClient(url, anonKey, {
          auth: {
              persistSession: true,
              autoRefreshToken: true,
              detectSessionInUrl: true,
          },
      })
    : null;

export const DOCUMENT_BUCKET = 'documents';
