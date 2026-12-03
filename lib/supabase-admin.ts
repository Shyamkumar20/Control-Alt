import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

const supabaseUrl =
  process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY ?? "";

/**
 * Server-only Supabase client used for trusted writes such as tool submissions.
 * This key bypasses row-level security, so this module must never be imported
 * into a client component. The public directory still reads through the anon
 * key in lib/supabase.ts.
 */
export function createAdminClient(): SupabaseClient<Database> {
  if (!supabaseUrl || !supabaseSecretKey) {
    throw new Error(
      "Missing Supabase server credentials. Set SUPABASE_SECRET_KEY on the server."
    );
  }

  return createClient<Database>(supabaseUrl, supabaseSecretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        "x-application-name": "controlalt-admin",
      },
    },
  });
}
