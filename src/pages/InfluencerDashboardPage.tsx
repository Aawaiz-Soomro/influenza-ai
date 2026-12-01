import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/lib/supabase";
import { useUserIds } from "@/hooks/useUserIds";
import { bookingStatusLabel, type Collab, fetchCollabs, formatDate, formatPKR } from "@/lib/bookings";
import { CollabActions } from "@/components/bookings/CollabActions";
import { CollabPanel } from "@/components/bookings/CollabPanel";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { InfluencerSidebar } from "@/components/influencer/InfluencerSidebar";
import { ClaimProfileCard } from "@/components/influencer/ClaimProfileCard";

type Me = {
  id: string;
  instagram_handle: string | null;
  follower_count: number | null;
  engagement_rate: number | null;
  rating_avg: number | null;
  rating_count: number | null;
};
type Pkg = { id: string; name: string | null; tier: string | null; description: string | null; price: number | null; delivery_days: number | null };

/** 3409 -> "3.4K", 47986 -> "48K", 1.2M */
const followersText = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 10_000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n);

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning." : h < 17 ? "Good afternoon." : "Good evening.";
};

/** Things only the creator can move forward: answer a request, start work, deliver. */
const needsMe = (c: Collab) => (c.status === "pending" && !!c.inquiry_id) || c.status === "confirmed" || c.status === "in_progress";

const whatToDo = (c: Collab) =>
  c.status === "pending" ? "wants to book you" : c.status === "confirmed" ? "is waiting for you to start" : "is waiting for your delivery";

function Mark({ name, size = 46 }: { name: string; size?: number }) {
  return (
    <span
      className="shrink-0 rounded-[14px] bg-foreground text-background font-serif flex items-center justify-center"
      style={{ width: size, height: size, fontSize: size * 0.46 }}
    >
      {name.trim()[0]?.toUpperCase() ?? "B"}
    </span>
  );
}

function Pill({ c }: { c: Collab }) {
  const tone =
    c.status === "completed" ? "bg-[#2F6B4F]/10 text-[#2F6B4F]"
    : c.status === "declined" || c.status === "cancelled" ? "bg-muted text-muted-foreground"
    : "bg-primary/10 text-primary";
  const text = c.status === "pending" ? "New request" : bookingStatusLabel(c.status);
  return <span className={`inline-flex items-center h-[26px] px-2.5 rounded-full text-xs font-semibold whitespace-nowrap ${tone}`}>{text}</span>;
}

function InfluencerDashboardInner() {
  useEffect(() => { document.title = "Home | Influenza"; }, []);
  const { authId, influencerId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<Me | null>(null);
  const [collabs, setCollabs] = useState<Collab[]>([]);
  const [pkgs, setPkgs] = useState<Pkg[]>([]);
  const [panelId, setPanelId] = useState<string | null>(null);

  const loadCollabs = useCallback(async () => {
    if (!influencerId) return;
    try { setCollabs(await fetchCollabs({ influencerId })); } catch { setCollabs([]); }
  }, [influencerId]);

  useEffect(() => {
    if (idsLoading) return;
    (async () => {
      if (!influencerId) { setLoading(false); return; }
      const [meRes, pkgRes] = await Promise.all([
        supabase.from("influencers").select("id, instagram_handle, follower_count, engagement_rate, rating_avg, rating_count").eq("id", influencerId).maybeSingle(),
        supabase.from("influencer_packages").select("id, name, tier, description, price, delivery_days").eq("influencer_id", influencerId).order("price", { ascending: true }),
        loadCollabs(),
      ]);
      setMe((meRes.data as Me) ?? null);
      setPkgs((pkgRes.data as Pkg[]) ?? []);
      setLoading(false);
    })();
  }, [idsLoading, influencerId, loadCollabs]);

  const todo = collabs.filter(needsMe);
  const earned = collabs.filter((c) => c.status === "completed").reduce((s, c) => s + Number(c.agreed_price ?? c.package?.price ?? 0), 0);
  const reviewed = collabs.filter((c) => c.review).sort((a, b) => (b.review!.created_at).localeCompare(a.review!.created_at))[0];
  const panel = panelId ? collabs.find((c) => c.id === panelId) : undefined;
  const rating = me?.rating_count ? Number(me.rating_avg ?? 0).toFixed(1) : null;

  const h2 = "flex justify-between items-baseline text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground mb-3";
  const h2link = "normal-case tracking-normal text-sm text-foreground hover:text-primary";
  const card = "bg-white rounded-[22px]";

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <InfluencerSidebar />

      <main className="flex-1 min-w-0 px-4 py-7 sm:px-8 lg:px-14 lg:py-11">
        <div className="max-w-[1080px]">
          <h1 className="font-serif font-medium text-[36px] lg:text-[46px] leading-[1.05] tracking-[-0.03em]">{greeting()}</h1>
          <div className="text-muted-foreground text-[15.5px] mt-2.5 mb-8">
            {loading || !me ? (
              <Skeleton className="h-5 w-80 max-w-full rounded-md" />
            ) : (
              <>
                <b className="text-foreground font-semibold">{followersText(me.follower_count ?? 0)}</b> followers ·{" "}
                <b className="text-foreground font-semibold">{Number(me.engagement_rate ?? 0)}%</b> engagement
                {rating && <> · <b className="text-foreground font-semibold">★ {rating}</b> from {me.rating_count} review{me.rating_count === 1 ? "" : "s"}</>}
                {earned > 0 && <> · <b className="text-foreground font-semibold">{formatPKR(earned)}</b> earned</>}
              </>
            )}
          </div>

          {/* creators who signed up without a profile in the dataset claim theirs first */}
          {!loading && authId && !me?.instagram_handle?.trim() && (
            <div className="mb-8"><ClaimProfileCard userId={authId} hasClaimedProfile={false} /></div>
          )}

          <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-x-[22px] items-start">
            <div>
              <h2 className={h2}>Needs you</h2>
              <div className={`${card} p-[22px] mb-[22px]`}>
                {loading ? (
                  <Skeleton className="h-16 rounded-xl" />
                ) : todo.length === 0 ? (
                  <p className="flex items-center gap-3.5 text-[14.5px] text-muted-foreground">
                    <i className="w-2.5 h-2.5 rounded-full bg-[#2F6B4F] shrink-0" />
                    Nothing waiting for you. New requests from brands show up here.
                  </p>
                ) : (
                  <div className="divide-y divide-border">
                    {todo.slice(0, 3).map((c) => (
                      <div key={c.id} className="flex gap-3.5 py-4 first:pt-0 last:pb-0">
                        <Mark name={c.brand_name ?? "Brand"} />
                        <div className="min-w-0 flex-1">
                          <p><b className="font-semibold">{c.brand_name ?? "A brand"}</b> {whatToDo(c)}</p>
                          <small className="block text-[13px] text-muted-foreground">
                            {[c.title, c.package?.name ?? c.package?.tier, c.agreed_price ?? c.package?.price ? formatPKR(c.agreed_price ?? c.package?.price) : null,
                              c.due_date ? `due ${formatDate(c.due_date)}` : `sent ${formatDate(c.created_at)}`].filter(Boolean).join(" · ")}
                          </small>
                          {c.message && <p className="text-[14.5px] leading-relaxed mt-2.5 line-clamp-3">“{c.message}”</p>}
                          <div className="flex flex-wrap items-center gap-2 mt-3.5">
                            <CollabActions c={c} role="influencer" onChanged={() => void loadCollabs()} />
                            <button type="button" onClick={() => setPanelId(c.id)} className="h-10 px-3 text-sm font-semibold text-muted-foreground hover:text-foreground">
                              Details
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                    {todo.length > 3 && (
                      <Link to="/influencer/bookings" className="block pt-3.5 text-sm font-semibold">+ {todo.length - 3} more in Bookings →</Link>
                    )}
                  </div>
                )}
              </div>

              <h2 className={h2}>Collaborations <Link to="/influencer/bookings" className={h2link}>All bookings →</Link></h2>
              <div className={`${card} px-[22px] py-1.5 mb-[22px]`}>
                {loading ? (
                  <Skeleton className="h-14 my-3 rounded-xl" />
                ) : collabs.length === 0 ? (
                  <p className="py-5 text-sm text-muted-foreground">No collaborations yet. When a brand books you, it shows up here.</p>
                ) : (
                  collabs.slice(0, 5).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setPanelId(c.id)}
                      className="w-full text-left flex items-center gap-3.5 py-3 border-b border-border last:border-b-0 text-[14.5px] group"
                    >
                      <Mark name={c.brand_name ?? "Brand"} size={38} />
                      <span className="flex-1 min-w-0">
                        <b className="block font-semibold truncate group-hover:text-primary transition-colors">{c.brand_name ?? "Brand"} · {c.title}</b>
                        <small className="block text-[12.5px] text-muted-foreground truncate">
                          {[c.package?.name ?? c.package?.tier, c.agreed_price ?? c.package?.price ? formatPKR(c.agreed_price ?? c.package?.price) : null, formatDate(c.created_at)]
                            .filter(Boolean).join(" · ")}
                        </small>
                      </span>
                      <Pill c={c} />
                    </button>
                  ))
                )}
              </div>
            </div>

            <div>
              <h2 className={h2}>Your packages <Link to="/influencer/packages" className={h2link}>Edit</Link></h2>
              <div className={`${card} px-[22px] py-1.5 mb-[22px]`}>
                {loading ? (
                  <Skeleton className="h-14 my-3 rounded-xl" />
                ) : pkgs.length === 0 ? (
                  <p className="py-5 text-sm text-muted-foreground">
                    No packages yet. <Link to="/influencer/packages" className="font-semibold text-foreground underline underline-offset-2">Add your prices</Link> so brands can book you.
                  </p>
                ) : (
                  pkgs.map((p) => (
                    <div key={p.id} className="flex justify-between gap-3 py-3 border-b border-border last:border-b-0 text-[14.5px]">
                      <span className="min-w-0">
                        {p.name ?? p.tier ?? "Package"}
                        <small className="block text-[12.5px] text-muted-foreground">
                          {[p.description, p.delivery_days != null ? `${p.delivery_days} days` : null].filter(Boolean).join(" · ")}
                        </small>
                      </span>
                      <b className="font-semibold whitespace-nowrap">{formatPKR(p.price)}</b>
                    </div>
                  ))
                )}
              </div>

              <h2 className={h2}>Latest review</h2>
              <div className={`${card} p-[22px] mb-[22px]`}>
                {loading ? (
                  <Skeleton className="h-16 rounded-xl" />
                ) : !reviewed?.review ? (
                  <p className="text-sm text-muted-foreground">Reviews from brands appear here after a completed booking.</p>
                ) : (
                  <>
                    <p className="text-[#D4A017] tracking-[2px]" aria-label={`${reviewed.review.rating} out of 5`}>
                      {"★".repeat(reviewed.review.rating)}<span className="opacity-30">{"★".repeat(5 - reviewed.review.rating)}</span>
                    </p>
                    {reviewed.review.comment && (
                      <p className="font-serif text-[21px] leading-[1.35] tracking-[-0.01em] mt-1">“{reviewed.review.comment}”</p>
                    )}
                    <p className="text-[13px] text-muted-foreground mt-2.5">{reviewed.brand_name ?? "Brand"} · {reviewed.title}</p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      {panel && <CollabPanel key={panel.id} c={panel} role="influencer" onClose={() => setPanelId(null)} onChanged={() => void loadCollabs()} />}
    </div>
  );
}

export default function InfluencerDashboardPage() {
  return <ErrorBoundary><InfluencerDashboardInner /></ErrorBoundary>;
}
