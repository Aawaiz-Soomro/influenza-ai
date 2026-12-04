import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Plus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/lib/supabase";
import { useUserIds } from "@/hooks/useUserIds";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { BrandSidebar } from "@/components/brand/BrandSidebar";
import { NotificationBell } from "@/components/NotificationBell";
import { InfluencerProfileModal } from "@/components/dashboard/InfluencerProfileModal";
import { fetchCollabs, formatPKR, type Collab } from "@/lib/bookings";
import { realPhoto } from "@/lib/format";

type Match = { influencer_id: string; username: string; match_score: number };
type Campaign = {
  id: string;
  name: string | null;
  status: string | null;
  created_at: string;
  matched_at: string | null;
  max_budget: number | null;
  match_results: Match[] | null;
};
type Person = { id: string; name: string | null; avatar_url: string | null; instagram_handle: string | null; follower_count?: number | null };

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

const shortDate = (d: string) => {
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

const compact = (n?: number | null) =>
  n == null ? null : n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n);

const cleanName = (n: string | null) => (n ?? "Untitled campaign").replace(/\s*\(eval test\)\s*$/i, "");

/** Round photo with an initial when there is no picture. */
const Avatar = ({ p, size = 44, ring = false }: { p?: Person | null; size?: number; ring?: boolean }) => {
  const [broken, setBroken] = useState(false);
  const label = (p?.instagram_handle || p?.name || "?").replace(/^@/, "");
  const cls = `rounded-full object-cover shrink-0 bg-muted ${ring ? "border-[2.5px] border-white" : ""}`;
  const photo = realPhoto(p?.avatar_url);
  return photo && !broken ? (
    <img src={photo} alt="" width={size} height={size} onError={() => setBroken(true)} className={cls} style={{ width: size, height: size }} />
  ) : (
    <span className={`${cls} flex items-center justify-center text-xs font-bold text-muted-foreground`} style={{ width: size, height: size }}>
      {label[0]?.toUpperCase()}
    </span>
  );
};

/** What the brand should look at first, newest first. */
function attentionItems(collabs: Collab[]) {
  const items: { c: Collab; text: string; sub: string; tone: "act" | "wait" }[] = [];
  for (const c of collabs) {
    const who = `@${c.influencer_handle ?? c.influencer_name ?? "creator"}`;
    const camp = cleanName(c.title);
    if (c.status === "delivered") items.push({ c, text: `${who} delivered their work`, sub: `${camp} · review and approve`, tone: "act" });
    else if (c.status === "completed" && !c.review) items.push({ c, text: `Rate your collaboration with ${who}`, sub: `${camp} · completed`, tone: "act" });
    else if (c.status === "pending") items.push({ c, text: `${who} hasn't replied to your request`, sub: `Sent ${shortDate(c.created_at)} · ${camp}`, tone: "wait" });
    else if (c.status === "awaiting_creator") items.push({ c, text: `${who} hasn't joined Influenza yet`, sub: `Your request is held until they claim their profile`, tone: "wait" });
  }
  // things the brand must do come before things it is waiting on
  return items.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "act" ? -1 : 1)).slice(0, 3);
}

function BrandDashboardInner() {
  useEffect(() => { document.title = "Home | Influenza"; }, []);
  const { brandId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [company, setCompany] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [collabs, setCollabs] = useState<Collab[]>([]);
  const [people, setPeople] = useState<Record<string, Person>>({});
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (idsLoading) return;
    if (!brandId) { setLoading(false); return; }
    let cancelled = false;
    (async () => {
      const [{ data: profile }, { data: camps }, cols] = await Promise.all([
        supabase.from("profiles").select("company_name").eq("id", brandId).maybeSingle(),
        supabase
          .from("campaigns")
          .select("id, name, status, created_at, matched_at, max_budget, match_results")
          .eq("brand_id", brandId)
          .order("created_at", { ascending: false })
          .limit(6),
        fetchCollabs({ brandId }).catch(() => [] as Collab[]),
      ]);
      const list = (camps ?? []) as Campaign[];

      // photos for the faces on each campaign and the top-matches row
      const ids = new Set<string>();
      list.forEach((c) => (c.match_results ?? []).slice(0, 4).forEach((m) => m.influencer_id && ids.add(m.influencer_id)));
      let byId: Record<string, Person> = {};
      if (ids.size) {
        const { data } = await supabase.from("influencers").select("id, name, avatar_url, instagram_handle, follower_count").in("id", [...ids]);
        byId = Object.fromEntries(((data ?? []) as Person[]).map((p) => [p.id, p]));
      }
      if (cancelled) return;
      setCompany(profile?.company_name ?? null);
      setCampaigns(list);
      setCollabs(cols);
      setPeople(byId);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [idsLoading, brandId]);

  const active = campaigns.filter((c) => c.status === "active").length;
  const bookings = collabs.filter((c) => c.booking_id).length;
  const completed = collabs.filter((c) => c.status === "completed").length;
  const todo = useMemo(() => attentionItems(collabs), [collabs]);
  const featured = campaigns.find((c) => (c.match_results ?? []).length > 0) ?? null;
  const firstName = company?.trim();

  if (idsLoading) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </main>
    );
  }

  const label = "text-[13px] font-bold tracking-[0.06em] uppercase text-muted-foreground";

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <BrandSidebar />

      <main className="flex-1 min-w-0 px-4 py-7 md:px-14 md:py-11">
        <div className="max-w-[920px]">
          {/* Greeting */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 sm:gap-6 mb-2">
            <h1 className="font-serif font-medium text-4xl md:text-[44px] leading-[1.05] tracking-[-0.03em]">
              {greeting()}{firstName ? `, ${firstName}` : ""}.
            </h1>
            <div className="flex items-center gap-2">
              <NotificationBell role="brand" />
              <Link
                to="/brand/campaigns/new"
                className="inline-flex items-center gap-1.5 h-11 px-5 rounded-full bg-primary text-primary-foreground font-semibold text-[14.5px] hover:bg-foreground active:scale-[0.97] transition-all"
              >
                <Plus className="w-4 h-4" /> New campaign
              </Link>
            </div>
          </div>
          <div className="text-muted-foreground text-[15.5px] mb-11">
            {loading ? (
              <Skeleton className="h-5 w-72" />
            ) : (
              <>
                <b className="text-foreground font-semibold">{active}</b> active campaign{active === 1 ? "" : "s"} ·{" "}
                <b className="text-foreground font-semibold">{bookings}</b> booking{bookings === 1 ? "" : "s"} ·{" "}
                <b className="text-foreground font-semibold">{completed}</b> completed
              </>
            )}
          </div>

          {/* Needs attention */}
          <section className="mb-11">
            <h2 className={`${label} mb-3.5`}>Needs attention</h2>
            {loading ? (
              <Skeleton className="h-20 w-full rounded-[20px]" />
            ) : todo.length === 0 ? (
              <div className="bg-white rounded-[20px] px-5 py-[18px] text-muted-foreground">You're all caught up.</div>
            ) : (
              <div className="space-y-2">
                {todo.map(({ c, text, sub, tone }) => (
                  <div
                    key={c.id}
                    className={`rounded-[20px] px-5 py-[18px] flex flex-wrap items-center gap-4 ${tone === "act" ? "bg-primary/15" : "bg-white"}`}
                  >
                    <Avatar p={{ id: c.influencer_id ?? c.id, name: c.influencer_name, avatar_url: c.influencer_avatar, instagram_handle: c.influencer_handle }} />
                    <p className="flex-1 basis-44 min-w-0">
                      <span className="font-semibold">{text}</span>
                      <small className="block text-muted-foreground text-[13px]">{sub}</small>
                    </p>
                    <Link
                      to="/brand/campaigns?tab=bookings"
                      className="inline-flex items-center h-[38px] px-5 rounded-full border-[1.5px] border-foreground font-semibold text-sm hover:bg-foreground hover:text-background transition-colors"
                    >
                      {tone === "act" ? "Open" : "View"}
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Campaigns */}
          <section className="mb-11">
            <h2 className={`${label} mb-3.5 flex justify-between`}>
              Campaigns
              <Link to="/brand/campaigns" className="normal-case tracking-normal text-sm font-semibold text-foreground hover:text-primary">View all</Link>
            </h2>
            <div className="bg-white rounded-[20px] px-[22px] py-1">
              {loading ? (
                [0, 1].map((i) => <Skeleton key={i} className="h-12 my-4 w-full rounded-xl" />)
              ) : campaigns.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="font-semibold">No campaigns yet</p>
                  <p className="text-sm text-muted-foreground mt-1 mb-4">Create one and let the AI find creators for it.</p>
                  <Link to="/brand/campaigns/new" className="inline-flex items-center h-10 px-5 rounded-full bg-foreground text-background text-sm font-semibold hover:bg-primary transition-colors">
                    New campaign
                  </Link>
                </div>
              ) : (
                campaigns.slice(0, 4).map((c) => {
                  const matches = c.match_results ?? [];
                  return (
                    <Link
                      key={c.id}
                      to={`/campaign-match?campaign=${c.id}`}
                      className="flex items-center gap-4 py-4 border-t border-border first:border-t-0 group"
                    >
                      <div className="flex-1 min-w-0">
                        <b className="block font-semibold truncate group-hover:text-primary transition-colors">{cleanName(c.name)}</b>
                        <small className="text-muted-foreground text-[13px]">
                          Created {shortDate(c.created_at)} · {c.max_budget ? formatPKR(c.max_budget) : "no budget set"}
                        </small>
                      </div>
                      <div className="hidden sm:flex">
                        {matches.slice(0, 3).map((m, i) => (
                          <span key={m.influencer_id} className={i ? "-ml-2.5" : ""}>
                            <Avatar p={people[m.influencer_id]} size={30} ring />
                          </span>
                        ))}
                      </div>
                      <span className="inline-flex items-center h-[26px] px-2.5 rounded-full text-xs font-semibold bg-muted text-muted-foreground whitespace-nowrap">
                        {matches.length ? `${matches.length} matches` : "Not matched yet"}
                      </span>
                    </Link>
                  );
                })
              )}
            </div>
          </section>

          {/* Top matches */}
          {featured && (
            <section className="mb-11">
              <h2 className={`${label} mb-3.5 flex justify-between gap-4`}>
                <span className="truncate">Top matches for {cleanName(featured.name)}</span>
                <Link to={`/campaign-match?campaign=${featured.id}`} className="normal-case tracking-normal text-sm font-semibold text-foreground hover:text-primary shrink-0">
                  See all
                </Link>
              </h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {(featured.match_results ?? []).slice(0, 4).map((m, rank) => (
                  <button
                    key={m.influencer_id}
                    onClick={() => setOpenId(m.influencer_id)}
                    className="bg-white rounded-[18px] p-3 sm:p-4 flex items-center gap-3 text-left hover:shadow-[0_2px_10px_rgba(0,0,0,0.06)] transition-shadow min-w-0"
                  >
                    <Avatar p={people[m.influencer_id]} />
                    <span className="min-w-0">
                      <b className="block text-sm font-semibold truncate">@{people[m.influencer_id]?.instagram_handle ?? m.username}</b>
                      <small className="text-[12.5px] text-muted-foreground">
                        <span className="font-semibold text-[#2F6B4F]">#{rank + 1} match</span>
                        {compact(people[m.influencer_id]?.follower_count) && ` · ${compact(people[m.influencer_id]?.follower_count)}`}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      {openId && <InfluencerProfileModal influencerId={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

export default function BrandDashboardPage() {
  return <ErrorBoundary><BrandDashboardInner /></ErrorBoundary>;
}
