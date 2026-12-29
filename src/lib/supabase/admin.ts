import { createClient } from "@supabase/supabase-js";

const full = new WeakSet<object>();
/** True for a client with the full-access key, where nobody in particular is acting. */
export const isAdminClient = (client: object) => full.has(client);

export function createAdminClient() {
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
  full.add(client);
  return client;
}
