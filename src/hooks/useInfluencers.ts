import { useEffect, useState } from "react";
import { realPhoto } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { CategoryKey } from "@/lib/categories";

export interface Influencer {
  id: string;
  rank: number;
  username: string;
  category: CategoryKey;
  followers: number;
  following: number;
  posts: number;
  engagement: number;
  image?: string;
  tier?: string | null;
  claimed?: boolean;
  ratePerPost?: number | null;
  ratingAvg?: number | null;
  ratingCount?: number;
}

function mapNicheToCategory(niche: string): CategoryKey {
  const n = niche?.toLowerCase() ?? "";
  if (n.includes("beauty") || n.includes("skin")) return "beauty";
  if (n.includes("fashion") || n.includes("style")) return "fashion";
  if (n.includes("food") || (n.includes("travel") && n.includes("food"))) return "food";
  if (n.includes("fit") || n.includes("health") || n.includes("gym")) return "fitness";
  if (n.includes("family") || n.includes("parent")) return "family";
  if (n.includes("travel")) return "travel";
  if (n.includes("interior") || n.includes("home")) return "interior";
  if (n.includes("pet") || n.includes("animal")) return "pet";
  return "fashion";
}

type Row = {
  id: string; name: string | null; niche: string | null; follower_count: number | null; following_count: number | null;
  post_count: number | null; engagement_rate: number | null; avatar_url: string | null; follower_tier: string | null;
  is_claimed: boolean | null; rate_per_post: number | null; rating_avg: number | null; rating_count: number | null;
};

const mapRow = (row: Row, index: number): Influencer => ({
  id: String(row.id),
  rank: index + 1,
  username: row.name ?? "",
  category: mapNicheToCategory(row.niche ?? ""),
  followers: row.follower_count ?? 0,
  following: row.following_count ?? 0,
  posts: row.post_count ?? 0,
  engagement: Number(row.engagement_rate ?? 0),
  image: realPhoto(row.avatar_url) ?? undefined,
  tier: row.follower_tier,
  claimed: !!row.is_claimed,
  ratePerPost: row.rate_per_post,
  ratingAvg: row.rating_avg,
  ratingCount: row.rating_count ?? 0,
});

export interface InfluencerQuery {
  search?: string;
  category?: CategoryKey | null;
  sortBy?: "followers" | "engagement";
  direction?: "high" | "low";
  limit?: number;                  // the table holds ~33.5k creators: always fetch one page, never all
  claimedFirst?: boolean;          // creators on the platform (bookable) before unclaimed profiles
  tier?: string | null;            // Nano / Micro / Macro / Mega
  maxPrice?: number | null;        // basic package (rate_per_post) at most this, PKR
  bookableOnly?: boolean;          // only creators who joined the platform
}

/**
 * One page of creators, filtered, sorted and counted by the database.
 * Signed-out visitors only see creators who joined the platform (row-level security); signed-in users see all.
 * Profiles in the dataset's uncategorised "other" group are left out of browsing (the AI matcher still ranks them).
 */
export const useInfluencers = (q: InfluencerQuery = {}) => {
  const {
    search = "", category = null, sortBy = "followers", direction = "high", limit = 60, claimedFirst = true,
    tier = null, maxPrice = null, bookableOnly = false,
  } = q;
  const [data, setData] = useState<Influencer[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);

      let query = supabase
        .from("influencers")
        .select(
          "id, name, niche, follower_count, following_count, post_count, engagement_rate, avatar_url, follower_tier, is_claimed, rate_per_post, rating_avg, rating_count",
          { count: "exact" },
        )
        .neq("niche", "other")
        .gte("follower_count", 1000) // skips rows without follower data and empty test accounts
        // dataset noise: an engagement above 30% is not realistic (165 of 33.5k profiles), keep them out of browsing
        .or("engagement_rate.is.null,engagement_rate.lte.30");
      if (category) query = query.ilike("niche", `%${category}%`);
      if (tier) query = query.eq("follower_tier", tier);
      if (maxPrice) query = query.gt("rate_per_post", 0).lte("rate_per_post", maxPrice);
      if (bookableOnly) query = query.eq("is_claimed", true);
      const term = search.trim().replace(/[%,()]/g, " ").trim();
      if (term) query = query.or(`name.ilike.%${term}%,instagram_handle.ilike.%${term}%,niche.ilike.%${term}%`);
      if (claimedFirst) query = query.order("is_claimed", { ascending: false });
      query = query
        .order(sortBy === "engagement" ? "engagement_rate" : "follower_count", { ascending: direction === "low", nullsFirst: false })
        .range(0, Math.max(1, limit) - 1);

      const { data: rows, error: fetchError, count } = await query;
      if (cancelled) return;
      if (fetchError) {
        setError(fetchError.message);
        setData([]);
        setTotal(0);
      } else {
        setData(((rows ?? []) as Row[]).map((r, i) => mapRow(r, i)));
        setTotal(count ?? 0);
      }
      setLoading(false);
    }, search ? 300 : 0); // wait for the user to stop typing

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, category, sortBy, direction, limit, claimedFirst, tier, maxPrice, bookableOnly]);

  return { data, total, loading, error };
};
