import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const SUPABASE_URL = url ?? '';
export const isCloudConfigured = Boolean(url && publishableKey);

function createAppClient(persistSession: boolean): SupabaseClient {
  return createClient(url!, publishableKey!, {
    auth: {
      persistSession,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: 'mup.auth',
    },
  });
}

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!isCloudConfigured) throw new Error('Supabase is not configured');
  if (!client) client = createAppClient(true);
  return client;
}

let sessionOnlyClient: SupabaseClient | null = null;

export function getSessionOnlySupabase(): SupabaseClient {
  if (!isCloudConfigured) throw new Error('Supabase is not configured');
  if (!sessionOnlyClient) sessionOnlyClient = createAppClient(false);
  return sessionOnlyClient;
}
