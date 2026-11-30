import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Inbox } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUserIds } from "@/hooks/useUserIds";
import { ACTIVE_STATUSES, type Collab, fetchCollabs } from "@/lib/bookings";
import { CollabCard } from "@/components/bookings/CollabCard";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { InfluencerSidebar } from "@/components/influencer/InfluencerSidebar";
import { InfluencerNavbar } from "@/components/influencer/InfluencerNavbar";

type Filter = "all" | "pending" | "active" | "completed";

const inFilter = (c: Collab, f: Filter) =>
  f === "all" ? true : f === "pending" ? c.status === "pending" : f === "active" ? ACTIVE_STATUSES.includes(c.status) : c.status === "completed";

function InfluencerBookingsInner() {
  useEffect(() => { document.title = "Bookings | MatchEngine"; }, []);
  const navigate = useNavigate();
  const { influencerId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Collab[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const pickedDefault = useRef(false);

  const load = useCallback(async () => {
    if (!influencerId) {
      setRows([]);
      setLoading(false);
      return;
    }
    try {
      const list = await fetchCollabs({ influencerId });
      setRows(list);
      // Open on the Requests tab the first time if there is something to answer.
      if (!pickedDefault.current) {
        pickedDefault.current = true;
        if (list.some((r) => r.status === "pending")) setFilter("pending");
      }
    } catch (e) {
      toast.error("Could not load your bookings", { description: e instanceof Error ? e.message : String(e) });
      setRows([]);
    }
    setLoading(false);
  }, [influencerId]);

  useEffect(() => {
    if (!idsLoading) void load();
  }, [idsLoading, load]);

  const filtered = useMemo(() => rows.filter((r) => inFilter(r, filter)), [rows, filter]);
  const counts = useMemo(
    () => ({
      all: rows.length,
      pending: rows.filter((r) => inFilter(r, "pending")).length,
      active: rows.filter((r) => inFilter(r, "active")).length,
      completed: rows.filter((r) => inFilter(r, "completed")).length,
    }),
    [rows],
  );

  return (
    <div className="flex min-h-screen bg-background">
      <InfluencerSidebar />

      <main className="flex-1 flex flex-col">
        <InfluencerNavbar />

        <div className="flex-1 px-6 py-10">
          <div className="max-w-4xl space-y-6">
            <header className="flex items-end justify-between gap-4 flex-wrap">
              <div>
                <h1 className="font-serif text-2xl font-bold text-foreground">My Bookings</h1>
                <p className="text-sm text-muted-foreground mt-1">
                  Answer brand requests, then start, deliver and track each booking until the brand approves it.
                </p>
              </div>
              <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
                <TabsList className="rounded-2xl">
                  <TabsTrigger value="all" className="rounded-xl">All ({counts.all})</TabsTrigger>
                  <TabsTrigger value="pending" className="rounded-xl">Requests ({counts.pending})</TabsTrigger>
                  <TabsTrigger value="active" className="rounded-xl">Active ({counts.active})</TabsTrigger>
                  <TabsTrigger value="completed" className="rounded-xl">Completed ({counts.completed})</TabsTrigger>
                </TabsList>
              </Tabs>
            </header>

            {loading || idsLoading ? (
              <div className="space-y-2">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}
              </div>
            ) : filtered.length === 0 ? (
              <div className="bg-card rounded-3xl border border-border p-12 flex flex-col items-center text-center">
                <div className="w-14 h-14 rounded-full bg-primary/15 text-primary flex items-center justify-center mb-3">
                  <Inbox className="w-6 h-6" />
                </div>
                <p className="font-semibold text-foreground">
                  {filter === "all" ? "No bookings yet" : filter === "pending" ? "No requests waiting" : `No ${filter} bookings`}
                </p>
                <p className="text-sm text-muted-foreground mt-1 max-w-xs">When a brand asks to book you, the request shows up here.</p>
                <Button onClick={() => navigate("/influencer/profile")} className="rounded-2xl mt-4 bg-primary text-primary-foreground hover:opacity-90">
                  Complete your profile
                </Button>
              </div>
            ) : (
              <ul className="space-y-3">
                {filtered.map((c) => <CollabCard key={c.id} c={c} role="influencer" onChanged={() => void load()} />)}
              </ul>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default function InfluencerBookings() {
  return <ErrorBoundary><InfluencerBookingsInner /></ErrorBoundary>;
}
