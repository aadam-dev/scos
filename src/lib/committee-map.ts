import { COMMITTEE_SEEDS } from "@/content/committees-seed";
import type { CommitteeMapItem } from "@/components/map/committees-map";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

type CommitteeRow = {
  name: string;
  slug: string | null;
  city: string | null;
  country_code: string | null;
  lat: number | null;
  lon: number | null;
  is_placeholder: boolean | null;
};

/**
 * Committees with coordinates for the map. Falls back to the static seed list when the geo
 * columns are not migrated yet or the query returns nothing.
 */
export async function getCommitteeMapItems(): Promise<CommitteeMapItem[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("public_committees")
      .select("name, slug, city, country_code, lat, lon, is_placeholder")
      .order("name");
    if (error || !data?.length) return COMMITTEE_SEEDS;

    const items = (data as CommitteeRow[])
      .filter((c) => c.slug && c.lat != null && c.lon != null)
      .map((c) => ({
        slug: c.slug as string,
        name: c.name,
        city: c.city || c.name,
        country_code: c.country_code || "XX",
        lat: Number(c.lat),
        lon: Number(c.lon),
        is_placeholder: Boolean(c.is_placeholder),
      }));
    return items.length ? items : COMMITTEE_SEEDS;
  } catch {
    return COMMITTEE_SEEDS;
  }
}

export interface CommitteePage {
  id: string | null;
  slug: string;
  name: string;
  city: string;
  country: string;
  country_code: string;
  is_placeholder: boolean;
}

/** One committee's public page. Nobody's name is on it. */
export const getPublicCommittee = cache(async (slug: string): Promise<CommitteePage | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("public_committees").select("id, slug, name, city, country, country_code, is_placeholder").eq("slug", slug).maybeSingle();
  if (!error) return data ? ({ ...data, city: data.city ?? "", country: data.country ?? "", country_code: data.country_code ?? "", is_placeholder: Boolean(data.is_placeholder) } as CommitteePage) : null;
  const seed = COMMITTEE_SEEDS.find((c) => c.slug === slug && c.is_public);
  return seed ? { id: null, slug, name: seed.name, city: seed.city, country: "", country_code: seed.country_code, is_placeholder: Boolean(seed.is_placeholder) } : null;
});
