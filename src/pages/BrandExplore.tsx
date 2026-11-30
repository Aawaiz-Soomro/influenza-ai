import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { RatingStars } from "@/components/RatingStars";
import { Search, Loader2, ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORIES, type CategoryKey } from "@/lib/categories";
import { formatFollowers } from "@/lib/mock-data";
import { useInfluencers } from "@/hooks/useInfluencers";
import { InfluencerProfileModal } from "@/components/dashboard/InfluencerProfileModal";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { BrandSidebar } from "@/components/brand/BrandSidebar";
import { BrandNavbar } from "@/components/brand/BrandNavbar";

type SortDirection = "high" | "low";

function BrandExploreInner() {
  useEffect(() => { document.title = "Explore | Influenza"; }, []);

  // ?q= comes from the search box in the top bar
  const [searchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState(searchParams.get("q") ?? "");
  useEffect(() => { setSearchTerm(searchParams.get("q") ?? ""); }, [searchParams]);
  // ?category= comes from the category tiles on the home page
  const catParam = searchParams.get("category");
  const [selectedCategory, setSelectedCategory] = useState<CategoryKey | null>(
    CATEGORIES.some((c) => c.key === catParam) ? (catParam as CategoryKey) : null,
  );
  const [sortBy, setSortBy] = useState<"followers" | "engagement">("followers");
  const [sortDirection, setSortDirection] = useState<SortDirection>("high");
  const [tier, setTier] = useState<string | null>(null);
  const [maxPrice, setMaxPrice] = useState("");
  const [bookableOnly, setBookableOnly] = useState(false);
  const [displayCount, setDisplayCount] = useState(9);
  const [selectedInfluencerId, setSelectedInfluencerId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Search, filters, sort and paging run in the database (the table holds ~33.5k creators).
  // Creators already on the platform (bookable now) are listed first.
  const { data: filtered, total, loading } = useInfluencers({
    search: searchTerm,
    category: selectedCategory,
    sortBy,
    direction: sortDirection,
    limit: displayCount,
    claimedFirst: true,
    tier,
    maxPrice: Number(maxPrice) > 0 ? Number(maxPrice) : null,
    bookableOnly,
  });
  useEffect(() => { setDisplayCount(9); }, [searchTerm, selectedCategory, sortBy, sortDirection, tier, maxPrice, bookableOnly]);

  const displayed = filtered;

  return (
    <div className="flex min-h-screen bg-background">
      <BrandSidebar />

      <main className="flex-1 flex flex-col">
        <BrandNavbar />

        <div className="flex-1 px-6 py-10">
          <div className="max-w-6xl space-y-6">
            {/* Header */}
            <section>
              <h1 className="text-3xl font-bold font-serif text-foreground mb-2">Explore creators</h1>
              <p className="text-sm text-muted-foreground">Browse all available influencers</p>
            </section>

            {/* Search + Sort */}
            <section className="flex flex-col sm:flex-row gap-4">
              <div className="flex-1 relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search by name or category..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full h-10 pl-10 pr-4 rounded-lg bg-card border border-border text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary transition-colors"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSortBy((v) => (v === "engagement" ? "followers" : "engagement"))}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-card border border-border text-sm text-foreground hover:bg-muted transition-colors"
                >
                  <ArrowUpDown className="w-4 h-4" />
                  {sortBy === "engagement" ? "Engagement" : "Followers"}
                </button>
                <button
                  onClick={() => setSortDirection((v) => (v === "high" ? "low" : "high"))}
                  className="px-3 py-2 rounded-lg bg-card border border-border text-sm text-foreground hover:bg-muted transition-colors"
                >
                  {sortDirection === "high" ? "↓" : "↑"}
                </button>
              </div>
            </section>

            {/* Categories */}
            <section>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => setSelectedCategory(null)}
                  className={`flex flex-col items-center gap-2 group`}
                >
                  <div
                    className="w-16 h-16 rounded-full flex items-center justify-center transition-all"
                    style={{ background: selectedCategory === null ? "#C7522A" : "#7E6753" }}
                  >
                    {/* All button - use generic icon or skip */}
                  </div>
                  <span className={`text-xs font-medium ${selectedCategory === null ? "text-primary" : "text-foreground"}`}>
                    All
                  </span>
                </button>
                {CATEGORIES.map((cat) => {
                  const Icon = cat.icon;
                  const isActive = selectedCategory === cat.key;
                  return (
                    <button
                      key={cat.key}
                      onClick={() => setSelectedCategory(cat.key)}
                      className="flex flex-col items-center gap-2 group"
                    >
                      <div
                        className="w-16 h-16 rounded-full flex items-center justify-center transition-all group-hover:scale-105"
                        style={{ background: isActive ? "#C7522A" : "#7E6753" }}
                      >
                        <Icon className="w-6 h-6 text-white" />
                      </div>
                      <span className={`text-xs font-medium text-center ${isActive ? "text-primary font-bold" : "text-foreground"}`}>
                        {cat.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Business filters */}
            <section className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground mr-1">Size</span>
              {[null, "Nano", "Micro", "Macro", "Mega"].map((t) => (
                <button
                  key={t ?? "any"}
                  type="button"
                  onClick={() => setTier(t)}
                  aria-pressed={tier === t}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    tier === t ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border hover:border-primary/50"
                  }`}
                >
                  {t ?? "Any"}
                </button>
              ))}
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground ml-3 mr-1">Max price</span>
              <input
                type="number"
                min={0}
                placeholder="PKR"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                className="w-28 h-8 px-3 rounded-full bg-card border border-border text-xs outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={() => setBookableOnly((v) => !v)}
                aria-pressed={bookableOnly}
                className={`ml-3 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  bookableOnly ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border hover:border-primary/50"
                }`}
              >
                On the platform only
              </button>
            </section>

            {/* Grid */}
            <section>
              <p className="text-sm text-muted-foreground mb-4">
                {total.toLocaleString()} creators{!bookableOnly ? " · creators on the platform (bookable now) are listed first" : ""}
              </p>

              {loading && displayed.length === 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                    <Skeleton key={i} className="h-72 rounded-2xl" />
                  ))}
                </div>
              ) : displayed.length === 0 ? (
                <div className="bg-card rounded-3xl border border-border p-12 flex flex-col items-center text-center">
                  <p className="font-semibold text-foreground">No creators found</p>
                  <p className="text-sm text-muted-foreground mt-1">Try adjusting your search or filters</p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {displayed.map((inf) => (
                      <div key={inf.id} className="bg-card rounded-2xl border border-border p-6">
                        {/* Header: Rank + Avatar + Name */}
                        <div className="flex items-start justify-between mb-4">
                          <div className="flex items-start gap-3 flex-1">
                            {/* Rank Badge */}
                            <div className="w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 font-bold text-sm">
                              #{inf.rank}
                            </div>
                            
                            {/* Avatar + Name + Category */}
                            <div className="min-w-0 flex-1">
                              <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-primary mb-2">
                                {inf.image ? (
                                  <img src={inf.image} alt={inf.username} className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full bg-primary/20 flex items-center justify-center text-primary font-bold">
                                    {inf.username[0]}
                                  </div>
                                )}
                              </div>
                              <h3 className="font-bold text-sm text-foreground truncate">{inf.username}</h3>
                              <span
                                className="inline-block px-2 py-1 rounded-full text-[10px] font-bold text-white mt-1"
                                style={{ backgroundColor: CATEGORIES.find((c) => c.key === inf.category)?.hex }}
                              >
                                {CATEGORIES.find((c) => c.key === inf.category)?.label}
                              </span>
                              {inf.tier && (
                                <span className="inline-block ml-1 px-2 py-1 rounded-full text-[10px] font-bold border border-border text-muted-foreground mt-1">
                                  {inf.tier}
                                </span>
                              )}
                              {!inf.claimed && (
                                <span className="inline-block ml-1 px-2 py-1 rounded-full text-[10px] font-bold border bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30 mt-1">
                                  Unclaimed
                                </span>
                              )}
                              {inf.claimed && (
                                <span className="inline-block ml-1 px-2 py-1 rounded-full text-[10px] font-bold border bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 mt-1">
                                  Bookable
                                </span>
                              )}
                              <div className="mt-1.5">
                                <RatingStars avg={inf.ratingAvg} count={inf.ratingCount} size="xs" showEmpty={false} />
                              </div>
                            </div>
                          </div>
                          
                          {/* Engagement % Top Right */}
                          <div className="text-right ml-2">
                            <p className="text-xs text-muted-foreground">ENGAGEMENT</p>
                            <p className="text-lg font-bold text-primary">{inf.engagement}%</p>
                          </div>
                        </div>

                        {/* Stats Grid */}
                        <div className="grid grid-cols-2 gap-3 mb-4">
                          {/* Followers */}
                          <div>
                            <p className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground mb-0.5">Followers</p>
                            <p className="text-sm font-bold text-foreground">{formatFollowers(inf.followers)}</p>
                          </div>
                          
                          {/* Following */}
                          <div>
                            <p className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground mb-0.5">Following</p>
                            <p className="text-sm font-bold text-foreground">{inf.following}</p>
                          </div>
                          
                          {/* Posts */}
                          <div>
                            <p className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground mb-0.5">Posts</p>
                            <p className="text-sm font-bold text-foreground">{inf.posts}</p>
                          </div>
                        </div>

                        {/* View Profile Button */}
                        <Button
                          onClick={() => {
                            setSelectedInfluencerId(inf.id);
                            setModalOpen(true);
                          }}
                          className="w-full rounded-2xl bg-primary text-primary-foreground hover:opacity-90 h-10 text-sm"
                        >
                          View Profile
                        </Button>
                      </div>
                    ))}
                  </div>

                  {/* Load More */}
                  {displayed.length < total && (
                    <div className="flex justify-center mt-8">
                      <Button
                        onClick={() => setDisplayCount((v) => v + 9)}
                        variant="outline"
                        disabled={loading}
                        className="rounded-2xl border-primary text-primary hover:bg-primary/10"
                      >
                        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Load more creators"}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* Influencer Profile Modal */}
      {modalOpen && selectedInfluencerId && (
        <InfluencerProfileModal
          influencerId={selectedInfluencerId}
          onClose={() => {
            setModalOpen(false);
            setSelectedInfluencerId(null);
          }}
        />
      )}
    </div>
  );
}

export default function BrandExplore() {
  return <ErrorBoundary><BrandExploreInner /></ErrorBoundary>;
}
