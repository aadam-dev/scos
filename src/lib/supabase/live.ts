import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

/**
 * Subscribe as the signed-in person. A channel joined before the session has been
 * read from its cookie counts as a stranger's: row-level security then drops every
 * row, and nothing says so. Returns a function that ends the subscription.
 */
export function subscribeSignedIn(supabase: SupabaseClient, channel: RealtimeChannel): () => void {
  let ended = false;
  void (async () => {
    const { data } = await supabase.auth.getSession();
    if (ended || !data.session) return;
    await supabase.realtime.setAuth(data.session.access_token);
    if (!ended) channel.subscribe();
  })();
  return () => {
    ended = true;
    void supabase.removeChannel(channel);
  };
}
