import { COMMITTEE_SEEDS } from "@/content/committees-seed";
import type { CommitteeMapItem } from "@/components/map/committees-map";
import { createClient } from "@/lib/supabase/server";

type CommitteeRow = {
  name: string;
  slug: string | null;
  city: string | null;
  country_code: string | null;
  lat: number | null;
  lon: number | null;
  chair_name: string | null;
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
      .from("committees")
      .select("name, slug, city, country_code, lat, lon, chair_name, is_placeholder")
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
        chair_name: c.chair_name ?? undefined,
        is_placeholder: Boolean(c.is_placeholder),
      }));
    return items.length ? items : COMMITTEE_SEEDS;
  } catch {
    return COMMITTEE_SEEDS;
  }
}
