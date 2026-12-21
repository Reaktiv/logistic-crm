import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";
import { AUTH_COOKIE, browserSupabaseUrl } from "@/lib/supabase/config";

let client: ReturnType<typeof createBrowserClient<Database>> | undefined;

/** One Supabase client per browser tab (session is kept in cookies, shared with the server). */
export function getSupabase() {
  client ??= createBrowserClient<Database>(
    browserSupabaseUrl(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: { name: AUTH_COOKIE },
      // a short heartbeat notices a dead connection (sleep, Wi-Fi drop) within seconds
      realtime: { heartbeatIntervalMs: 10_000 },
    },
  );
  return client;
}
