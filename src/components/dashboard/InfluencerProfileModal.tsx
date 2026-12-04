import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, Instagram, Youtube, Twitter, Music2, Star } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatFollowers, realPhoto } from "@/lib/format";
import { InquiryFormDialog } from "./InquiryFormDialog";
import { useRole } from "@/hooks/useRole";

interface InfluencerRow {
  id: string;
  name: string;
  niche: string | null;
  bio: string | null;
  avatar_url: string | null;
  follower_count: number | null;
  post_count: number | null;
  engagement_rate: number | null;
  rate_per_post: number | null;
  instagram_handle: string | null;
  tiktok_handle: string | null;
  youtube_handle: string | null;
  twitter_handle: string | null;
  is_claimed?: boolean | null;
  follower_tier?: string | null;
  rating_avg?: number | null;
  rating_count?: number | null;
}

interface PackageRow {
  id: string;
  tier: string | null;
  name: string | null;
  price: number | null;
  delivery_days: number | null;
}

interface ReviewRow {
  id: string;
  rating: number;
  comment: string | null;
  influencer_reply: string | null;
  created_at: string;
  brand_name: string | null;
  booking_title: string | null;
}

/** Packages (cheapest first) and the latest reviews of one creator. Reviews are visible to signed-in users. */
async function loadExtras(id: string): Promise<{ packages: PackageRow[]; reviews: ReviewRow[] }> {
  const [pkgs, revs] = await Promise.all([
    supabase.from("influencer_packages").select("id, tier, name, price, delivery_days").eq("influencer_id", id).order("price", { ascending: true }),
    supabase.rpc("influencer_reviews", { p_influencer_id: id, p_limit: 5 }),
  ]);
  return { packages: (pkgs.data as PackageRow[]) ?? [], reviews: (revs.data as ReviewRow[]) ?? [] };
}

interface Props {
  influencerId: string;
  onClose: () => void;
}

/** Creator profile as a panel that slides in from the right, so the list behind it stays in place. */
export const InfluencerProfileModal = ({ influencerId, onClose }: Props) => {
  const [open, setOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [inf, setInf] = useState<InfluencerRow | null>(null);
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const { role } = useRole();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setOpen(true);
      setLoading(true);
      setInf(null);
      setPackages([]);
      setReviews([]);
      const { data: row } = await supabase
        .from("influencers")
        .select("id, name, niche, bio, avatar_url, follower_count, post_count, engagement_rate, rate_per_post, instagram_handle, tiktok_handle, youtube_handle, twitter_handle, is_claimed, follower_tier, rating_avg, rating_count")
        .eq("id", influencerId)
        .maybeSingle();
      if (cancelled) return;
      if (row) {
        setInf(row as InfluencerRow);
        const extras = await loadExtras((row as InfluencerRow).id);
        if (cancelled) return;
        setPackages(extras.packages);
        setReviews(extras.reviews);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [influencerId]);

  // Esc closes (unless the inquiry form on top of it is open)
  useEffect(() => {
    if (!open || inquiryOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, inquiryOpen]);

  const h3 = "text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground mb-2.5";
  const stat = (v: string, l: string) => (
    <div>
      <b className="block font-serif font-medium text-[22px] tracking-[-0.02em]">{v}</b>
      <span className="text-xs text-muted-foreground">{l}</span>
    </div>
  );

  return (
    <>
      <AnimatePresence onExitComplete={onClose}>
        {open && (
          <>
            <motion.div
              key="veil"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-black/15"
              onClick={() => setOpen(false)}
            />
            <motion.aside
              key="panel"
              role="dialog"
              aria-modal="true"
              aria-label={inf ? `@${inf.name}` : "Creator profile"}
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "tween", duration: 0.25, ease: "easeOut" }}
              className="fixed top-0 right-0 bottom-0 z-50 w-full sm:w-[440px] bg-background shadow-[-30px_0_60px_-30px_rgba(0,0,0,0.3)] overflow-y-auto p-6 sm:p-7"
            >
              <button
                aria-label="Close"
                onClick={() => setOpen(false)}
                className="absolute right-5 top-5 inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground"
              >
                Close <X className="w-4 h-4" />
              </button>

              {loading && <div className="py-24 text-center text-muted-foreground text-sm">Loading profile…</div>}
              {!loading && !inf && <div className="py-24 text-center text-muted-foreground text-sm">Profile not found.</div>}

              {!loading && inf && (
                <div>
                  {/* Header */}
                  <div className="flex items-center gap-4 mt-6 mb-4">
                    {realPhoto(inf.avatar_url) ? (
                      <img src={realPhoto(inf.avatar_url)!} alt="" className="w-[84px] h-[84px] rounded-full object-cover bg-muted shrink-0" />
                    ) : (
                      <span className="w-[84px] h-[84px] rounded-full bg-muted shrink-0 flex items-center justify-center text-2xl font-bold text-muted-foreground">
                        {inf.name?.[0]?.toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <h2 className="font-serif font-medium text-[28px] leading-[1.1] tracking-[-0.03em] truncate">@{inf.name}</h2>
                      <p className="text-sm text-muted-foreground mt-1 flex flex-wrap items-center gap-x-1.5">
                        <i className={`inline-block w-[7px] h-[7px] rounded-full ${inf.is_claimed ? "bg-[#2F6B4F]" : "bg-[#C9C1B4]"}`} />
                        {inf.is_claimed ? "On Influenza" : "Not joined yet"}
                        {inf.niche && <span className="capitalize">· {inf.niche}</span>}
                        {inf.follower_tier && <span>· {inf.follower_tier}</span>}
                        {!!inf.rating_count && <span>· ★ {Number(inf.rating_avg).toFixed(1)} ({inf.rating_count})</span>}
                      </p>
                    </div>
                  </div>

                  {inf.bio && <p className="text-[14.5px] leading-relaxed">{inf.bio}</p>}

                  <div className="flex gap-6 py-4 my-4 border-y border-border">
                    {stat(formatFollowers(inf.follower_count ?? 0), "Followers")}
                    {stat(`${inf.engagement_rate ?? 0}%`, "Engagement")}
                    {inf.post_count != null && stat(inf.post_count.toLocaleString(), "Posts")}
                  </div>

                  {(inf.instagram_handle || inf.tiktok_handle || inf.youtube_handle || inf.twitter_handle) && (
                    <div className="flex flex-wrap gap-2 mb-5">
                      {inf.instagram_handle && <Social icon={<Instagram className="w-3.5 h-3.5" />} handle={inf.instagram_handle} />}
                      {inf.tiktok_handle && <Social icon={<Music2 className="w-3.5 h-3.5" />} handle={inf.tiktok_handle} />}
                      {inf.youtube_handle && <Social icon={<Youtube className="w-3.5 h-3.5" />} handle={inf.youtube_handle} />}
                      {inf.twitter_handle && <Social icon={<Twitter className="w-3.5 h-3.5" />} handle={inf.twitter_handle} />}
                    </div>
                  )}

                  {inf.is_claimed === false && (
                    <p className="text-[13px] rounded-2xl bg-primary/10 px-4 py-3 mb-5">
                      <b className="font-semibold">Not on Influenza yet.</b> This creator is in our AI's dataset. Prices are estimates for
                      their {inf.follower_tier ?? "follower"} tier, and a request you send waits until they join and claim this profile.
                    </p>
                  )}

                  <h3 className={h3}>Packages{inf.is_claimed === false ? " (estimated)" : ""}</h3>
                  {packages.length === 0 ? (
                    <p className="text-sm text-muted-foreground mb-5">No packages yet.</p>
                  ) : (
                    <div className="mb-6">
                      {packages.map((p) => (
                        <div key={p.id} className="flex justify-between gap-4 py-3 border-b border-border text-[14.5px]">
                          <span>
                            <b className="font-semibold">{p.name ?? p.tier ?? "Package"}</b>
                            {p.delivery_days != null && <small className="block text-[12.5px] text-muted-foreground">{p.delivery_days}-day delivery</small>}
                          </span>
                          {p.price != null && <b className="font-semibold whitespace-nowrap">PKR {p.price.toLocaleString()}</b>}
                        </div>
                      ))}
                    </div>
                  )}

                  {reviews.length > 0 && (
                    <div className="mb-6">
                      <h3 className={h3}>Reviews</h3>
                      <ul className="space-y-3">
                        {reviews.map((r) => (
                          <li key={r.id} className="text-sm">
                            <span className="inline-flex gap-0.5 text-amber-500 align-middle mr-1.5">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <Star key={n} className={`w-3.5 h-3.5 ${n <= r.rating ? "fill-current" : "opacity-30"}`} />
                              ))}
                            </span>
                            {r.comment && <span>“{r.comment}”</span>}
                            <small className="block text-muted-foreground mt-1">
                              {r.brand_name ?? "A brand"}{r.booking_title ? ` · ${r.booking_title.replace(/\s*\(eval test\)\s*$/i, "")}` : ""}
                            </small>
                            {r.influencer_reply && <p className="text-xs text-muted-foreground mt-1">Reply: {r.influencer_reply}</p>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* only brands (or visitors, who are asked to log in) send requests */}
                  {role !== "influencer" && (
                    <button
                      onClick={() => setInquiryOpen(true)}
                      className="w-full h-12 rounded-full bg-primary text-primary-foreground font-semibold text-[15px] hover:bg-foreground active:scale-[0.98] transition-all"
                    >
                      Send inquiry
                    </button>
                  )}
                </div>
              )}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <InquiryFormDialog
        open={inquiryOpen}
        onOpenChange={setInquiryOpen}
        influencerId={inf?.id ?? ""}
        influencerName={inf?.name ?? ""}
      />
    </>
  );
};

const Social = ({ icon, handle }: { icon: React.ReactNode; handle: string }) => (
  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-xs font-medium">
    {icon}{handle}
  </span>
);
