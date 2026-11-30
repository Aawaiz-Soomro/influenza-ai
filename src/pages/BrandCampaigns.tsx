import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Calendar, DollarSign, FolderKanban, Loader2, Plus, Sparkles, Tags, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { useUserIds } from "@/hooks/useUserIds";
import {
  bookingStatusLabel,
  bookingStatusTone,
  cancelBooking,
  createBooking,
  isOpenBooking,
} from "@/lib/bookings";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { BrandSidebar } from "@/components/brand/BrandSidebar";
import { BrandNavbar } from "@/components/brand/BrandNavbar";

/** One saved AI-match row (written by the Campaign Match page). */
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

type Booking = {
  id: string;
  campaign_id: string;
  influencer_id: string;
  influencer_name: string | null;
  status: string;
  created_at: string;
};

type BookingRow = {
  id: string;
  campaign_id: string;
  influencer_id: string;
  status: string;
  created_at: string;
  influencer: { name: string | null } | null;
};

type CreatorInfo = {
  id: string;
  name: string;
  niche: string | null;
  avatar_url: string | null;
  follower_count: number | null;
  engagement_rate: number | null;
  rate_per_post: number | null;
};

const statusTone = (status: string | null) => {
  const value = (status ?? "").toLowerCase();
  if (value === "active") return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  if (value === "completed") return "bg-blue-500/15 text-blue-300 border-blue-500/30";
  if (value === "paused") return "bg-amber-500/15 text-amber-300 border-amber-500/30";
  return "bg-muted text-muted-foreground border-border";
};

const formatCount = (n: number | null) => {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
};

function BrandCampaignsInner() {
  useEffect(() => { document.title = "Campaigns | MatchEngine"; }, []);
  const navigate = useNavigate();
  const { brandId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [creators, setCreators] = useState<Record<string, CreatorInfo>>({});
  const [tab, setTab] = useState<"current" | "bookings">("current");
  const [openId, setOpenId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Campaign | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const fetchBookings = async (id: string): Promise<Booking[]> => {
    const { data } = await supabase
      .from("bookings")
      .select("id, campaign_id, influencer_id, status, created_at, influencer:influencers(name)")
      .eq("brand_id", id)
      .order("created_at", { ascending: false });
    return ((data ?? []) as unknown as BookingRow[]).map((b) => ({
      id: b.id,
      campaign_id: b.campaign_id,
      influencer_id: b.influencer_id,
      influencer_name: b.influencer?.name ?? null,
      status: b.status,
      created_at: b.created_at,
    }));
  };

  useEffect(() => {
    if (idsLoading) return;
    (async () => {
      if (!brandId) {
        setLoading(false);
        return;
      }

      const [campaignsRes, bookingsRes] = await Promise.all([
        // select("*") so this page still loads before the match_results columns exist
        supabase
          .from("campaigns")
          .select("*")
          .eq("brand_id", brandId)
          .order("created_at", { ascending: false }),
        fetchBookings(brandId),
      ]);

      const list = (campaignsRes.data ?? []) as Campaign[];
      setCampaigns(list);
      setBookings(bookingsRes);

      // Live details (avatar, followers, rate) for every creator saved in a match list.
      const ids = Array.from(
        new Set(
          list.flatMap((c) => (c.match_results ?? []).map((m) => m.influencer_id).filter((x): x is string => !!x))
        )
      );
      if (ids.length > 0) {
        const { data: infl } = await supabase
          .from("influencers")
          .select("id, name, niche, avatar_url, follower_count, engagement_rate, rate_per_post")
          .in("id", ids);
        const map: Record<string, CreatorInfo> = {};
        ((infl ?? []) as CreatorInfo[]).forEach((i) => { map[String(i.id)] = { ...i, id: String(i.id) }; });
        setCreators(map);
      }

      setLoading(false);
    })();
  }, [idsLoading, brandId]);

  const bookCreator = async (c: Campaign, m: SavedMatch) => {
    if (!brandId || !m.influencer_id) return;
    const key = `${c.id}:${m.influencer_id}`;
    setBusyKey(key);
    const err = await createBooking({ campaignId: c.id, influencerId: m.influencer_id, brandId });
    if (err) {
      toast.error("Could not send the booking request", { description: err });
    } else {
      toast.success(`Request sent to ${m.username}`, {
        description: "They can accept or decline from their Bookings page.",
      });
      setBookings(await fetchBookings(brandId));
    }
    setBusyKey(null);
  };

  const withdraw = async (b: Booking) => {
    if (!brandId) return;
    setBusyKey(b.id);
    const err = await cancelBooking(b.id);
    if (err) toast.error("Could not cancel the request", { description: err });
    else toast.success("Request cancelled");
    setBookings(await fetchBookings(brandId));
    setBusyKey(null);
  };

  const bookingsFor = (campaignId: string) => bookings.filter((b) => b.campaign_id === campaignId);
  // Only campaigns that were never booked and never matched can be deleted.
  const canDelete = (c: Campaign) => !c.matched_at && bookingsFor(c.id).length === 0;

  const confirmDelete = async () => {
    if (!toDelete || !brandId) return;
    setDeleting(true);
    const { data, error } = await supabase
      .from("campaigns")
      .delete()
      .eq("id", toDelete.id)
      .eq("brand_id", brandId)
      .select("id");
    setDeleting(false);

    if (error) {
      toast.error("Could not delete campaign", { description: error.message });
      return;
    }
    if (!data || data.length === 0) {
      // Postgres row-level security hides rows without a delete policy and reports no error.
      toast.error("Could not delete campaign", { description: "Delete is not allowed for this account (check the Supabase delete policy)." });
      return;
    }
    setCampaigns((prev) => prev.filter((c) => c.id !== toDelete.id));
    toast.success("Campaign deleted");
    setToDelete(null);
  };

  return (
    <div className="flex min-h-screen bg-background">
      <BrandSidebar />

      <main className="flex-1 flex flex-col">
        <BrandNavbar />

        <div className="flex-1 px-6 py-10">
          <div className="max-w-5xl">
            <div className="flex items-end justify-between gap-4 mb-8 flex-wrap">
              <div>
                <h1 className="font-serif text-2xl font-bold text-foreground">My Campaigns</h1>
                <p className="text-sm text-muted-foreground mt-1">All your campaigns, their matched creators and bookings</p>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <Button
                  onClick={() => navigate("/brand/campaigns/new")}
                  className="rounded-2xl bg-primary text-primary-foreground hover:opacity-90"
                >
                  <Plus className="w-4 h-4" /> New campaign
                </Button>
                <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
                  <TabsList className="rounded-2xl">
                    <TabsTrigger value="current" className="rounded-xl">
                      Current ({campaigns.length})
                    </TabsTrigger>
                    <TabsTrigger value="bookings" className="rounded-xl">
                      Booking Details ({bookings.length})
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
            </div>

            {/* Current Campaigns Tab */}
            {tab === "current" && (
              loading ? (
                <div className="space-y-2">
                  {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}
                </div>
              ) : campaigns.length === 0 ? (
                <div className="bg-card rounded-3xl border border-border p-12 flex flex-col items-center text-center">
                  <div className="w-14 h-14 rounded-full bg-primary/15 text-primary flex items-center justify-center mb-3">
                    <FolderKanban className="w-6 h-6" />
                  </div>
                  <p className="font-semibold text-foreground">No campaigns yet</p>
                  <p className="text-sm text-muted-foreground mt-1 max-w-xs">
                    Create your first campaign to start matching creators.
                  </p>
                  <Button
                    onClick={() => navigate("/brand/campaigns/new")}
                    className="rounded-2xl mt-4 bg-primary text-primary-foreground hover:opacity-90"
                  >
                    Create Campaign
                  </Button>
                </div>
              ) : (
                <ul className="space-y-3">
                  {campaigns.map((c) => {
                    const matches = c.match_results ?? [];
                    const campaignBookings = bookingsFor(c.id);
                    const pendingCount = campaignBookings.filter((b) => b.status === "pending").length;
                    const bookedCount = campaignBookings.filter((b) => b.status === "active" || b.status === "completed").length;
                    const open = openId === c.id;
                    return (
                      <li key={c.id} className="bg-card rounded-2xl border border-border p-4 transition-all">
                        <div className="flex items-start justify-between gap-4 flex-wrap">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <div className="w-10 h-10 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shrink-0 mt-0.5">
                              <FolderKanban className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-foreground truncate">{c.name ?? "Untitled campaign"}</p>
                              <p className="text-sm text-muted-foreground whitespace-pre-line">
                                {c.description?.trim() || "No description"}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border capitalize ${statusTone(c.status)}`}>
                              {c.status ?? "draft"}
                            </span>
                            {c.matched_at ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold border bg-primary/15 text-primary border-primary/30">
                                Matched {new Date(c.matched_at).toLocaleDateString()}
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold border bg-muted text-muted-foreground border-border">
                                Not matched
                              </span>
                            )}
                            {pendingCount > 0 && (
                              <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${bookingStatusTone("pending")}`}>
                                {pendingCount} awaiting creator
                              </span>
                            )}
                            {bookedCount > 0 && (
                              <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${bookingStatusTone("active")}`}>
                                {bookedCount} booked
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Details */}
                        <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 mt-4 text-xs">
                          <div>
                            <dt className="text-muted-foreground uppercase tracking-wider font-bold text-[10px]">Brand IG</dt>
                            <dd className="text-foreground mt-0.5 truncate">{c.brand_instagram ? `@${c.brand_instagram.replace(/^@+/, "")}` : "—"}</dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground uppercase tracking-wider font-bold text-[10px]">Max budget</dt>
                            <dd className="text-foreground mt-0.5 inline-flex items-center gap-1">
                              <DollarSign className="w-3 h-3" />
                              {c.max_budget ? Number(c.max_budget).toLocaleString() : "No limit"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground uppercase tracking-wider font-bold text-[10px]">Preferred tier</dt>
                            <dd className="text-foreground mt-0.5 capitalize">{c.preferred_tier && c.preferred_tier !== "any" ? c.preferred_tier : "Any"}</dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground uppercase tracking-wider font-bold text-[10px]">Created</dt>
                            <dd className="text-foreground mt-0.5 inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {new Date(c.created_at).toLocaleDateString()}
                            </dd>
                          </div>
                          <div className="col-span-2 md:col-span-4">
                            <dt className="text-muted-foreground uppercase tracking-wider font-bold text-[10px]">Target audience</dt>
                            <dd className="text-foreground mt-0.5 inline-flex items-center gap-1.5">
                              <Tags className="w-3 h-3 shrink-0" />
                              {Array.isArray(c.target_audience) && c.target_audience.length > 0
                                ? c.target_audience.join(", ")
                                : "No audience tags"}
                            </dd>
                          </div>
                        </dl>

                        {/* Actions */}
                        <div className="flex items-center gap-2 mt-4 flex-wrap">
                          {matches.length > 0 ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="rounded-2xl"
                              onClick={() => setOpenId(open ? null : c.id)}
                            >
                              <Sparkles className="w-3.5 h-3.5" /> {open ? "Hide" : "View"} matched creators ({matches.length})
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              className="rounded-2xl"
                              onClick={() => navigate("/campaign-match")}
                            >
                              <Sparkles className="w-3.5 h-3.5" /> Run AI Matching
                            </Button>
                          )}
                          {canDelete(c) && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="rounded-2xl text-destructive hover:text-destructive ml-auto"
                              onClick={() => setToDelete(c)}
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </Button>
                          )}
                        </div>

                        {/* Saved matched creators */}
                        {open && matches.length > 0 && (
                          <ul className="mt-4 grid gap-3 md:grid-cols-2">
                            {matches.map((m, i) => {
                              const info = m.influencer_id ? creators[m.influencer_id] : undefined;
                              const name = info?.name ?? m.username;
                              const existing = m.influencer_id
                                ? campaignBookings.find((b) => b.influencer_id === m.influencer_id && isOpenBooking(b.status))
                                : undefined;
                              const wasDeclined =
                                !existing && !!m.influencer_id &&
                                campaignBookings.some((b) => b.influencer_id === m.influencer_id && b.status === "declined");
                              const key = `${c.id}:${m.influencer_id}`;
                              return (
                                <li key={`${m.username}-${i}`} className="rounded-2xl border border-border/60 bg-background/40 p-3 flex items-center gap-3">
                                  {info?.avatar_url ? (
                                    <img src={info.avatar_url} alt={name} className="w-11 h-11 rounded-full object-cover" />
                                  ) : (
                                    <div className="w-11 h-11 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">
                                      {name?.[0] ?? "?"}
                                    </div>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="font-semibold text-sm truncate">#{i + 1} {name}</p>
                                    <p className="text-[11px] text-muted-foreground truncate">
                                      {info ? `${info.niche ?? "—"} · ${formatCount(info.follower_count)} followers` : "Not on the platform yet"}
                                    </p>
                                    {m.reason && <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{m.reason}</p>}
                                    {info?.rate_per_post != null && (
                                      <p className="text-[11px] mt-0.5">Rate <span className="font-semibold">${formatCount(info.rate_per_post)}</span></p>
                                    )}
                                  </div>
                                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                                    <span className="px-2 py-1 rounded-full text-[10px] font-bold border bg-primary/15 text-primary border-primary/30">
                                      {m.match_score}% match
                                    </span>
                                    {existing ? (
                                      <div className="flex items-center gap-2">
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border capitalize ${bookingStatusTone(existing.status)}`}>
                                          {bookingStatusLabel(existing.status)}
                                        </span>
                                        {existing.status === "pending" && (
                                          <button
                                            type="button"
                                            disabled={busyKey === existing.id}
                                            onClick={() => void withdraw(existing)}
                                            className="text-[10px] text-muted-foreground underline hover:text-foreground disabled:opacity-50"
                                          >
                                            Cancel
                                          </button>
                                        )}
                                      </div>
                                    ) : m.influencer_id ? (
                                      <div className="flex items-center gap-2">
                                        {wasDeclined && (
                                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${bookingStatusTone("declined")}`}>
                                            Declined
                                          </span>
                                        )}
                                        <Button
                                          size="sm"
                                          className="h-7 rounded-xl px-3 text-[11px]"
                                          disabled={busyKey === key}
                                          onClick={() => void bookCreator(c, m)}
                                        >
                                          {busyKey === key ? <Loader2 className="w-3 h-3 animate-spin" /> : wasDeclined ? "Book again" : "Book"}
                                        </Button>
                                      </div>
                                    ) : (
                                      <span className="text-[10px] text-muted-foreground">Not on platform</span>
                                    )}
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )
            )}

            {/* Booking Details Tab */}
            {tab === "bookings" && (
              loading ? (
                <div className="space-y-2">
                  {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full rounded-2xl" />)}
                </div>
              ) : bookings.length === 0 ? (
                <div className="bg-card rounded-3xl border border-border p-12 flex flex-col items-center text-center">
                  <div className="w-14 h-14 rounded-full bg-primary/15 text-primary flex items-center justify-center mb-3">
                    <FolderKanban className="w-6 h-6" />
                  </div>
                  <p className="font-semibold text-foreground">No bookings yet</p>
                  <p className="text-sm text-muted-foreground mt-1 max-w-xs">
                    Book a creator from a matched campaign. Requests appear here until the creator answers.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {bookings.map((b) => {
                    const campaign = campaigns.find((c) => c.id === b.campaign_id);
                    return (
                      <li
                        key={b.id}
                        className="bg-card rounded-2xl border border-border p-4 hover:border-primary/50 transition-all"
                      >
                        <div className="flex items-center justify-between gap-4 flex-wrap">
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground truncate">
                              {campaign?.name ?? "Unknown campaign"}
                            </p>
                            <p className="text-sm text-muted-foreground truncate">
                              Influencer: {b.influencer_name ?? "Unknown"}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0 flex-wrap justify-end">
                            <span className="text-xs text-muted-foreground">
                              {new Date(b.created_at).toLocaleDateString()}
                            </span>
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border capitalize ${bookingStatusTone(b.status)}`}>
                              {bookingStatusLabel(b.status)}
                            </span>
                            {b.status === "pending" && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="rounded-2xl h-7 text-xs"
                                disabled={busyKey === b.id}
                                onClick={() => void withdraw(b)}
                              >
                                Cancel request
                              </Button>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )
            )}
          </div>
        </div>
      </main>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => { if (!o && !deleting) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              "{toDelete?.name ?? "Untitled campaign"}" has no matches and no bookings. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => { e.preventDefault(); void confirmDelete(); }}
            >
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
