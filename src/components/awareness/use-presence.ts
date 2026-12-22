"use client";

import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

export interface PresentPerson {
  id: string;
  name: string;
  /** The section key they are editing, if any. */
  editing: string | null;
}

/**
 * Who else has the report open, and which section each is editing.
 * Presence carries only a name and a section key; the text itself is never sent.
 */
export function usePresence(reportId: string, me: { id: string; name: string }) {
  const [people, setPeople] = useState<PresentPerson[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const editingRef = useRef<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(`awareness-presence:${reportId}`, { config: { presence: { key: me.id } } });
    channelRef.current = channel;
    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<PresentPerson>();
        const list = Object.values(state)
          .map((entries) => entries[entries.length - 1])
          .filter((p): p is PresentPerson & { presence_ref: string } => Boolean(p?.id));
        setPeople(list.map(({ id, name, editing }) => ({ id, name, editing })));
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void channel.track({ id: me.id, name: me.name, editing: editingRef.current });
      });
    return () => {
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [reportId, me.id, me.name]);

  const setEditing = (section: string | null) => {
    editingRef.current = section;
    void channelRef.current?.track({ id: me.id, name: me.name, editing: section });
  };

  return { people, others: people.filter((p) => p.id !== me.id), setEditing };
}
