import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, Search } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORIES, type CategoryKey } from "@/lib/categories";
import { formatFollowers } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { useInfluencers } from "@/hooks/useInfluencers";
import { InfluencerProfileModal } from "@/components/dashboard/InfluencerProfileModal";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { BrandSidebar } from "@/components/brand/BrandSidebar";

type SortKey = "followers" | "engagement";
const TIERS = ["Nano", "Micro", "Macro", "Mega"];
const PAGE = 20;

/** Creators per category, counted once (same base filters as the list: no "other", ≥1k followers, engagement ≤30%). */
function useCategoryCounts() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    let cancelled = false;
    const base = () =>
      supabase.from("influencers").select("id", { count: "exact", head: true })
        .neq("niche", "other").gte("follower_count", 1000).or("engagement_rate.is.null,engagement_rate.lte.30");
    Promise.all([
      base().then((r) => ["all", r.count ?? 0] as const),
      ...CATEGORIES.map((c) => base().ilike("niche", `%${c.key}%`).then((r) => [c.key, r.count ?? 0] as const)),
    ]).then((pairs) => { if (!cancelled) setCounts(Object.fromEntries(pairs)); });
    return () => { cancelled = true; };
  }, []);
  return counts;
}

function BrandExploreInner() {
  useEffect(() => { document.title = "Explore | Influenza"; }, []);

  // ?q= (search) and ?category= (home page tiles) can preset the filters
  const [searchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState(searchParams.get("q") ?? "");
  useEffect(() => { setSearchTerm(searchParams.get("q") ?? ""); }, [searchParams]);
  const catParam = searchParams.get("category");
  const [category, setCategory] = useState<CategoryKey | null>(
    CATEGORIES.some((c) => c.key === catParam) ? (catParam as CategoryKey) : null,
  );
  const [sortBy, setSortBy] = useState<SortKey>("followers");
  const [direction, setDirection] = useState<"high" | "low">("high");
  const [tier, setTier] = useState<string | null>(null);
  const [maxPrice, setMaxPrice] = useState("");
  const [bookableOnly, setBookableOnly] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const counts = useCategoryCounts();

  // Search, filters, sort and paging run in the database (~33.5k creators); creators on Influenza come first.
  const { data, total, loading } = useInfluencers({
    search: searchTerm,
    category,
    sortBy,
    direction,
    limit,
    claimedFirst: true,
    tier,
    maxPrice: Number(maxPrice) > 0 ? Number(maxPrice) : null,
    bookableOnly,
  });
  useEffect(() => { setLimit(PAGE); }, [searchTerm, category, sortBy, direction, tier, maxPrice, bookableOnly]);

  const sortOn = (k: SortKey) => {
    if (sortBy === k) setDirection((d) => (d === "high" ? "low" : "high"));
    else { setSortBy(k); setDirection("high"); }
  };
  const arrow = (k: SortKey) => (sortBy === k ? (direction === "high" ? " ↓" : " ↑") : "");

  const label = "text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground mb-2";
  const cols = "grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,2.2fr)_1fr_1fr_1fr_110px] gap-3.5 items-center";

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <BrandSidebar />

      <main className="flex-1 min-w-0 px-4 py-7 lg:px-11 lg:py-10 grid grid-cols-[minmax(0,1fr)] gap-7 lg:gap-9 lg:grid-cols-[230px_minmax(0,1fr)] items-start">
        {/* Filters */}
        <aside className="min-w-0 lg:sticky lg:top-6">
          <h1 className="font-serif font-medium text-[34px] leading-[1.05] tracking-[-0.03em] mb-5">Explore</h1>

          <div className="relative mb-5">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name or handle"
              aria-label="Search creators"
              className="w-full h-[42px] pl-10 pr-3.5 rounded-xl border-[1.5px] border-border bg-white text-sm outline-none focus:border-foreground transition-colors"
            />
          </div>

          <div className="mb-5">
            <p className={label}>Category</p>
            <div className="flex lg:flex-col gap-1.5 lg:gap-0 overflow-x-auto lg:overflow-visible -mx-4 px-4 lg:mx-0 lg:px-0 pb-1 lg:pb-0">
              {[{ key: null, label: "All" }, ...CATEGORIES].map((c) => {
                const on = category === c.key;
                const n = counts[c.key ?? "all"];
                return (
                  <button
                    key={c.key ?? "all"}
                    onClick={() => setCategory(c.key as CategoryKey | null)}
                    aria-pressed={on}
                    className={`shrink-0 flex justify-between items-center gap-3 h-[34px] px-2.5 lg:-mx-2.5 rounded-[10px] text-[14.5px] font-semibold transition-colors ${
                      on ? "bg-white text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-muted max-lg:bg-white/60"
                    }`}
                  >
                    {c.label}
                    {n != null && <span className="text-xs font-medium">{n.toLocaleString()}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hidden lg:block mb-5">
            <p className={label}>Size</p>
            <div className="grid grid-cols-2 gap-1.5">
              {TIERS.map((t) => (
                <button
                  key={t}
                  onClick={() => setTier(tier === t ? null : t)}
                  aria-pressed={tier === t}
                  className={`h-[34px] rounded-[10px] bg-white border-[1.5px] text-[13px] font-semibold transition-colors ${
                    tier === t ? "border-foreground text-foreground" : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="hidden lg:block mb-5">
            <p className={label}>Max price</p>
            <input
              type="number"
              min={0}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="PKR"
              aria-label="Maximum price in PKR"
              className="w-full h-[42px] px-3.5 rounded-xl border-[1.5px] border-border bg-white text-sm outline-none focus:border-foreground transition-colors"
            />
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={bookableOnly}
            onClick={() => setBookableOnly((v) => !v)}
            className="w-full flex justify-between items-center text-sm font-semibold"
          >
            On Influenza only
            <span className={`relative w-10 h-6 rounded-full transition-colors ${bookableOnly ? "bg-foreground" : "bg-border"}`}>
              <span className={`absolute top-[3px] w-[18px] h-[18px] rounded-full bg-white transition-all ${bookableOnly ? "right-[3px]" : "left-[3px]"}`} />
            </span>
          </button>
        </aside>

        {/* List */}
        <section className="min-w-0">
          <div className="flex justify-between items-center mb-3.5 text-sm text-muted-foreground">
            <span><b className="text-foreground">{loading && !data.length ? "…" : total.toLocaleString()}</b> {total === 1 ? "creator" : "creators"}</span>
            <button className="md:hidden font-semibold text-foreground" onClick={() => sortOn(sortBy === "followers" ? "engagement" : "followers")}>
              Sort: {sortBy === "followers" ? "Followers" : "Engagement"}{arrow(sortBy)}
            </button>
          </div>

          <div className="bg-white rounded-[22px] px-4 sm:px-[22px] py-1.5">
            <div className={`${cols} hidden md:grid text-xs font-bold text-muted-foreground py-3 border-b border-border`}>
              <span>Creator</span>
              <button className="text-left hover:text-foreground" onClick={() => sortOn("followers")}>Followers{arrow("followers")}</button>
              <button className="text-left hover:text-foreground" onClick={() => sortOn("engagement")}>Engagement{arrow("engagement")}</button>
              <span>Size</span>
              <span className="text-right">From</span>
            </div>

            {loading && data.length === 0 ? (
              Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-11 my-3 rounded-xl" />)
            ) : data.length === 0 ? (
              <div className="py-14 text-center">
                <p className="font-semibold">No creators found</p>
                <p className="text-sm text-muted-foreground mt-1">Try another search or fewer filters.</p>
              </div>
            ) : (
              data.map((inf) => (
                <button
                  key={inf.id}
                  onClick={() => setOpenId(inf.id)}
                  className={`${cols} w-full text-left py-3 border-b border-border last:border-b-0 text-sm group`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    {inf.image ? (
                      <img src={inf.image} alt="" loading="lazy" className="w-11 h-11 rounded-full object-cover bg-muted shrink-0" />
                    ) : (
                      <span className="w-11 h-11 rounded-full bg-muted shrink-0 flex items-center justify-center font-bold text-muted-foreground">
                        {inf.username[0]?.toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0">
                      <b className="block font-semibold truncate group-hover:text-primary transition-colors">@{inf.username}</b>
                      <small className="text-[12.5px] text-muted-foreground flex items-center gap-1.5">
                        <i className={`inline-block w-[7px] h-[7px] rounded-full ${inf.claimed ? "bg-[#2F6B4F]" : "bg-[#C9C1B4]"}`}
                          title={inf.claimed ? "On Influenza" : "Not joined yet"} />
                        <span className="capitalize">{CATEGORIES.find((c) => c.key === inf.category)?.label ?? inf.category}</span>
                        {!!inf.ratingCount && <span>· ★ {Number(inf.ratingAvg).toFixed(1)}</span>}
                        <span className="md:hidden">· {formatFollowers(inf.followers)} · {inf.engagement}%</span>
                      </small>
                    </span>
                  </span>
                  <span className="hidden md:block font-semibold">{formatFollowers(inf.followers)}</span>
                  <span className="hidden md:block font-semibold">{inf.engagement}%</span>
                  <span className="hidden md:block">{inf.tier ?? "—"}</span>
                  <span className="text-right font-semibold whitespace-nowrap">
                    {inf.ratePerPost ? `PKR ${inf.ratePerPost.toLocaleString()}` : "—"}
                  </span>
                </button>
              ))
            )}
          </div>

          {data.length > 0 && data.length < total && (
            <div className="flex justify-center mt-6">
              <button
                onClick={() => setLimit((v) => v + PAGE)}
                disabled={loading}
                className="inline-flex items-center gap-2 h-11 px-6 rounded-full border-[1.5px] border-foreground font-semibold text-sm hover:bg-foreground hover:text-background transition-colors disabled:opacity-50"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Show more"}
              </button>
            </div>
          )}
          <p className="text-xs text-muted-foreground mt-4 flex items-center gap-1.5">
            <i className="inline-block w-[7px] h-[7px] rounded-full bg-[#2F6B4F]" /> On Influenza, bookable now ·
            <i className="inline-block w-[7px] h-[7px] rounded-full bg-[#C9C1B4] ml-1" /> Not joined yet; requests wait until they claim their profile
          </p>
        </section>
      </main>

      {openId && <InfluencerProfileModal influencerId={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

export default function BrandExplore() {
  return <ErrorBoundary><BrandExploreInner /></ErrorBoundary>;
}
