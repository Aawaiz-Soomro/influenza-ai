import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/lib/supabase";
import { formatFollowers, ranksOf, realPhoto } from "@/lib/format";
import { useUserIds } from "@/hooks/useUserIds";
import { collabStatusLabel, type Collab, createBooking, fetchCollabs, formatDate, formatPKR, isOpenBooking, STAGES } from "@/lib/bookings";
import { CollabPanel, stageOf } from "@/components/bookings/CollabPanel";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { BrandSidebar } from "@/components/brand/BrandSidebar";

/** One saved AI-match row (written by the AI matching page). */
type SavedMatch = {
  influencer_id: string | null;
  username: string;
  match_score: number; // percent, 0-100
  reason: string | null;
};

type Campaign = {
  id: string;
  name: string | null;
  description: string | null;
  target_audience: string[] | null;
  preferred_tier: string | null;
  brand_instagram: string | null;
  max_budget: number | null;
  created_at: string;
  status: string | null;
  match_results: SavedMatch[] | null;
  matched_at: string | null;
};

type CreatorInfo = {
  id: string;
  name: string;
  niche: string | null;
  avatar_url: string | null;
  follower_count: number | null;
  is_claimed: boolean | null;
};

const SHOWN = 5; // matches listed when a campaign is opened

/** Small status pill: green once the work is done, rust while it waits on someone, grey when closed. */
function StatusPill({ c, onClick }: { c: Collab; onClick?: () => void }) {
  const tone =
    c.status === "completed" ? "bg-[#2F6B4F]/10 text-[#2F6B4F]"
    : c.status === "declined" || c.status === "cancelled" ? "bg-muted text-muted-foreground"
    : "bg-primary/10 text-primary";
  const text = c.status === "awaiting_creator" ? "Waiting to join" : c.status === "pending" ? "Requested" : collabStatusLabel(c);
  const cls = `inline-flex items-center h-[26px] px-2.5 rounded-full text-xs font-semibold whitespace-nowrap ${tone}`;
  return onClick ? <button type="button" onClick={onClick} className={`${cls} hover:opacity-80`}>{text}</button> : <span className={cls}>{text}</span>;
}

function Face({ src, name, size = 40 }: { src?: string | null; name: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const photo = realPhoto(src);
  return photo && !broken ? (
    <img src={photo} alt="" onError={() => setBroken(true)} className="rounded-full object-cover bg-muted shrink-0 border-2 border-white" style={{ width: size, height: size }} />
  ) : (
    <span className="rounded-full bg-muted shrink-0 border-2 border-white flex items-center justify-center text-xs font-bold text-muted-foreground" style={{ width: size, height: size }}>
      {name.replace("@", "")[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

function BrandCampaignsInner() {
  useEffect(() => { document.title = "Campaigns | Influenza"; }, []);
  const navigate = useNavigate();
  const { brandId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [collabs, setCollabs] = useState<Collab[]>([]);
  const [creators, setCreators] = useState<Record<string, CreatorInfo>>({});
  // ?tab=bookings opens the bookings tab (used by the dashboard's "Needs attention" links)
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") === "bookings" ? "bookings" : "campaigns";
  const setTab = (t: "campaigns" | "bookings") => setSearchParams(t === "bookings" ? { tab: "bookings" } : {}, { replace: true });
  const [openId, setOpenId] = useState<string | null>(null);
  const [panelId, setPanelId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Campaign | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Requests + bookings of this brand (one entry per collaboration, see lib/bookings.ts)
  const loadCollabs = async (id: string): Promise<Collab[]> => {
    try {
      return await fetchCollabs({ brandId: id });
    } catch (e) {
      toast.error("Could not load bookings", { description: e instanceof Error ? e.message : String(e) });
      return [];
    }
  };
  const refresh = () => { if (brandId) void loadCollabs(brandId).then(setCollabs); };

  useEffect(() => {
    if (idsLoading) return;
    (async () => {
      if (!brandId) { setLoading(false); return; }

      const [campaignsRes, collabList] = await Promise.all([
        // select("*") so this page still loads before the match_results columns exist
        supabase.from("campaigns").select("*").eq("brand_id", brandId).order("created_at", { ascending: false }),
        loadCollabs(brandId),
      ]);
      const list = (campaignsRes.data ?? []) as Campaign[];
      setCampaigns(list);
      setCollabs(collabList);
      // the newest matched campaign starts open
      setOpenId((cur) => cur ?? list.find((c) => (c.match_results ?? []).length > 0)?.id ?? null);

      // Live photo, niche and followers for every creator saved in a match list.
      const ids = [...new Set(list.flatMap((c) => (c.match_results ?? []).map((m) => m.influencer_id).filter((x): x is string => !!x)))];
      if (ids.length > 0) {
        const { data: infl } = await supabase.from("influencers").select("id, name, niche, avatar_url, follower_count, is_claimed").in("id", ids);
        setCreators(Object.fromEntries(((infl ?? []) as CreatorInfo[]).map((i) => [String(i.id), { ...i, id: String(i.id) }])));
      }
      setLoading(false);
    })();
  }, [idsLoading, brandId]);

  const bookCreator = async (c: Campaign, m: SavedMatch) => {
    if (!brandId || !m.influencer_id) return;
    const key = `${c.id}:${m.influencer_id}`;
    setBusyKey(key);
    const err = await createBooking({ campaignId: c.id, influencerId: m.influencer_id, brandId, campaignName: c.name, message: c.description });
    if (err) {
      toast.error("Could not send the booking request", { description: err });
    } else {
      const list = await loadCollabs(brandId);
      setCollabs(list);
      const sent = list.find((b) => b.campaign_id === c.id && b.influencer_id === m.influencer_id && isOpenBooking(b.status));
      toast.success(`Request sent to @${m.username}`, {
        description:
          sent?.status === "awaiting_creator"
            ? "They're not on Influenza yet. The request waits until they join and claim their profile."
            : "They can accept or decline from their Bookings page.",
      });
    }
    setBusyKey(null);
  };

  const collabsFor = (campaignId: string) => collabs.filter((b) => b.campaign_id === campaignId);
  // Only campaigns that were never booked and never matched can be deleted.
  const canDelete = (c: Campaign) => !c.matched_at && collabsFor(c.id).length === 0;

  const confirmDelete = async () => {
    if (!toDelete || !brandId) return;
    setDeleting(true);
    const { data, error } = await supabase.from("campaigns").delete().eq("id", toDelete.id).eq("brand_id", brandId).select("id");
    setDeleting(false);
    if (error) { toast.error("Could not delete campaign", { description: error.message }); return; }
    if (!data || data.length === 0) {
      // Postgres row-level security hides rows without a delete policy and reports no error.
      toast.error("Could not delete campaign", { description: "Delete is not allowed for this account." });
      return;
    }
    setCampaigns((prev) => prev.filter((c) => c.id !== toDelete.id));
    toast.success("Campaign deleted");
    setToDelete(null);
  };

  const panel = panelId ? collabs.find((b) => b.id === panelId) : undefined;
  const campaignName = (b: Collab) => campaigns.find((c) => c.id === b.campaign_id)?.name ?? b.title;
  const pill = "inline-flex items-center justify-center h-9 px-4 rounded-full text-[13px] font-semibold transition-colors";

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <BrandSidebar />

      <main className="flex-1 min-w-0 px-4 py-7 sm:px-8 lg:px-14 lg:py-11">
        <div className="max-w-[900px]">
          <div className="flex items-end justify-between gap-4 mb-6">
            <h1 className="font-serif font-medium text-[36px] lg:text-[44px] leading-[1.05] tracking-[-0.03em]">Campaigns</h1>
            <Link to="/brand/campaigns/new" className={`${pill} h-11 px-5 text-sm bg-primary text-primary-foreground hover:opacity-90`}>
              + New campaign
            </Link>
          </div>

          <nav className="flex gap-7 border-b border-border mb-6" role="tablist">
            {([["campaigns", "Campaigns", campaigns.length], ["bookings", "Bookings", collabs.length]] as const).map(([key, label, n]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`pb-3 -mb-px border-b-2 text-[15px] font-semibold transition-colors ${
                  tab === key ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
                <span className="ml-1.5 text-xs bg-muted rounded-full px-2 py-0.5">{loading ? "…" : n}</span>
              </button>
            ))}
          </nav>

          {loading ? (
            <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[84px] w-full rounded-[22px]" />)}</div>
          ) : tab === "campaigns" ? (
            campaigns.length === 0 ? (
              <div className="bg-white rounded-[22px] px-6 py-14 text-center">
                <p className="font-serif text-2xl">No campaigns yet</p>
                <p className="text-sm text-muted-foreground mt-1.5">Describe what you're launching and the AI finds creators for it.</p>
                <Link to="/brand/campaigns/new" className={`${pill} h-11 px-6 text-sm mt-5 bg-foreground text-background hover:opacity-90`}>
                  Create a campaign
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {campaigns.map((c) => {
                  const matches = c.match_results ?? [];
                  const own = collabsFor(c.id);
                  const open = openId === c.id;
                  const facts = [
                    c.max_budget ? `${formatPKR(c.max_budget)} per creator` : "No budget set",
                    c.matched_at ? `matched ${formatDate(c.matched_at)}` : "not matched yet",
                    matches.length ? `${matches.length} creators` : null,
                  ].filter(Boolean).join(" · ");
                  return (
                    <div key={c.id} className="bg-white rounded-[22px] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setOpenId(open ? null : c.id)}
                        aria-expanded={open}
                        className="w-full flex items-center gap-4 px-5 sm:px-6 py-5 text-left"
                      >
                        <span className="flex-1 min-w-0">
                          <b className="block font-semibold text-base truncate">{c.name ?? "Untitled campaign"}</b>
                          <small className="block text-[13px] text-muted-foreground mt-0.5">{facts}</small>
                        </span>
                        {matches.length > 0 && (
                          <span className="hidden sm:flex -space-x-2.5">
                            {matches.slice(0, 3).map((m, i) => {
                              const info = m.influencer_id ? creators[m.influencer_id] : undefined;
                              return <Face key={i} src={info?.avatar_url} name={m.username} size={32} />;
                            })}
                          </span>
                        )}
                        <ChevronDown className={`w-5 h-5 text-muted-foreground shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
                      </button>

                      {open && (
                        <div className="border-t border-border px-5 sm:px-6 pt-1.5 pb-5">
                          {matches.length === 0 ? (
                            <p className="text-sm text-muted-foreground py-4">The AI hasn't matched creators for this campaign yet.</p>
                          ) : (
                            <>
                              {matches.slice(0, SHOWN).map((m, i, list) => {
                                const rank = ranksOf(list.map((x) => Number(x.match_score)))[i];
                                const info = m.influencer_id ? creators[m.influencer_id] : undefined;
                                const existing = m.influencer_id ? own.find((b) => b.influencer_id === m.influencer_id && isOpenBooking(b.status)) : undefined;
                                const declined = !existing && !!m.influencer_id && own.some((b) => b.influencer_id === m.influencer_id && b.status === "declined");
                                const key = `${c.id}:${m.influencer_id}`;
                                return (
                                  <div key={`${m.username}-${i}`} className="flex items-center gap-3.5 py-3 border-b border-border last:border-b-0">
                                    <Face src={info?.avatar_url} name={m.username} />
                                    <span className="flex-1 min-w-0">
                                      <b className="block font-semibold text-sm truncate">@{m.username}</b>
                                      <small className="block text-[12.5px] text-muted-foreground truncate capitalize">
                                        {[info?.niche, info?.follower_count != null ? formatFollowers(info.follower_count) : null].filter(Boolean).join(" · ") || "—"}
                                      </small>
                                    </span>
                                    <span className="hidden sm:block w-[104px] text-right text-[13.5px] whitespace-nowrap font-semibold text-[#2F6B4F]">#{rank.toLocaleString()} <span className="font-normal text-muted-foreground">of 33.5k</span></span>
                                    <span className="w-[118px] flex justify-end">
                                      {existing ? (
                                        <StatusPill c={existing} onClick={() => setPanelId(existing.id)} />
                                      ) : m.influencer_id ? (
                                        <button
                                          type="button"
                                          disabled={busyKey === key}
                                          onClick={() => void bookCreator(c, m)}
                                          className={`${pill} border-[1.5px] border-foreground hover:bg-foreground hover:text-background disabled:opacity-50`}
                                        >
                                          {busyKey === key ? <Loader2 className="w-4 h-4 animate-spin" /> : declined ? "Book again" : "Book"}
                                        </button>
                                      ) : (
                                        <span className="text-xs text-muted-foreground">Not on Influenza</span>
                                      )}
                                    </span>
                                  </div>
                                );
                              })}
                              {matches.length > SHOWN && (
                                <p className="text-[13px] text-muted-foreground mt-2.5">+ {matches.length - SHOWN} more in the AI results</p>
                              )}
                            </>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-4">
                            {matches.length > 0 ? (
                              <>
                                <button onClick={() => navigate(`/campaign-match?campaign=${c.id}`)} className={`${pill} bg-foreground text-background hover:opacity-90`}>
                                  Open AI results
                                </button>
                                <button onClick={() => navigate(`/campaign-match?campaign=${c.id}`)} className={`${pill} border-[1.5px] border-foreground hover:bg-foreground hover:text-background`}>
                                  Re-run matching
                                </button>
                              </>
                            ) : (
                              <button onClick={() => navigate(`/campaign-match?campaign=${c.id}`)} className={`${pill} bg-foreground text-background hover:opacity-90`}>
                                Run AI matching
                              </button>
                            )}
                            {canDelete(c) && (
                              <button onClick={() => setToDelete(c)} className={`${pill} ml-auto text-muted-foreground hover:text-destructive`}>
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : collabs.length === 0 ? (
            <div className="bg-white rounded-[22px] px-6 py-14 text-center">
              <p className="font-serif text-2xl">No bookings yet</p>
              <p className="text-sm text-muted-foreground mt-1.5">Book a creator from a campaign's matches or from Explore.</p>
            </div>
          ) : (
            <div className="bg-white rounded-[22px] overflow-hidden">
              {collabs.map((b) => {
                const stage = stageOf(b);
                const handle = b.influencer_handle ? `@${b.influencer_handle}` : b.influencer_name ?? "Creator";
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setPanelId(b.id)}
                    className="w-full text-left grid grid-cols-[auto_minmax(0,1fr)] md:grid-cols-[auto_minmax(0,1fr)_200px_auto] gap-x-4 gap-y-3 items-center px-5 sm:px-6 py-[18px] border-b border-border last:border-b-0 hover:bg-[#FCFBF8] transition-colors"
                  >
                    <Face src={b.influencer_avatar} name={handle} size={48} />
                    <span className="min-w-0">
                      <b className="block font-semibold truncate">{handle}</b>
                      <small className="block text-[13px] text-muted-foreground truncate">
                        {[campaignName(b), b.package?.name ?? b.package?.tier, b.agreed_price ?? b.package?.price ? formatPKR(b.agreed_price ?? b.package?.price) : null]
                          .filter(Boolean).join(" · ")}
                      </small>
                    </span>
                    <span className="col-span-2 md:col-span-1">
                      <span className="flex gap-1" aria-hidden>
                        {STAGES.map((s, k) => (
                          <i key={s.key} className={`flex-1 h-[5px] rounded-full ${
                            stage < 0 ? "bg-muted" : k <= stage ? (b.status === "completed" ? "bg-[#2F6B4F]" : k === stage ? "bg-primary" : "bg-[#2F6B4F]") : "bg-muted"
                          }`} />
                        ))}
                      </span>
                      <small className="block text-xs text-muted-foreground mt-1.5">
                        {b.status === "awaiting_creator" ? "Waiting for them to join Influenza" : collabStatusLabel(b)}
                        {b.due_date && ["confirmed", "in_progress"].includes(b.status) ? ` · due ${formatDate(b.due_date)}` : ""}
                      </small>
                    </span>
                    <span className="hidden md:block"><StatusPill c={b} /></span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {panel && <CollabPanel key={panel.id} c={{ ...panel, title: campaignName(panel) }} role="brand" onClose={() => setPanelId(null)} onChanged={refresh} />}

      <AlertDialog open={!!toDelete} onOpenChange={(o) => { if (!o && !deleting) setToDelete(null); }}>
        <AlertDialogContent className="bg-background border-0 rounded-[24px] p-7">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif font-medium text-[26px] tracking-[-0.02em]">Delete this campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              “{toDelete?.name ?? "Untitled campaign"}” has no matches and no bookings. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting} className="rounded-full">Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={deleting} className="rounded-full" onClick={(e) => { e.preventDefault(); void confirmDelete(); }}>
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function BrandCampaignsPage() {
  return <ErrorBoundary><BrandCampaignsInner /></ErrorBoundary>;
}
