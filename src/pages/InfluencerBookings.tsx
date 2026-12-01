import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { useUserIds } from "@/hooks/useUserIds";
import { ACTIVE_STATUSES, bookingStatusLabel, type Collab, fetchCollabs, formatDate, formatPKR, STAGES } from "@/lib/bookings";
import { CollabPanel, stageOf } from "@/components/bookings/CollabPanel";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { InfluencerSidebar } from "@/components/influencer/InfluencerSidebar";

type Filter = "all" | "pending" | "active" | "completed";
const TABS: [Filter, string][] = [["all", "All"], ["pending", "Requests"], ["active", "Active"], ["completed", "Completed"]];

const inFilter = (c: Collab, f: Filter) =>
  f === "all" ? true : f === "pending" ? c.status === "pending" : f === "active" ? ACTIVE_STATUSES.includes(c.status) : c.status === "completed";

/** The one thing the creator can do next on this booking (opens the panel, where the action lives). */
const nextStep = (c: Collab): string | null =>
  c.status === "pending" && c.inquiry_id ? "Answer"
  : c.status === "confirmed" ? "Start work"
  : c.status === "in_progress" ? "Submit delivery"
  : c.status === "completed" && c.review && !c.review.influencer_reply ? "Reply to review"
  : null;

function Mark({ name }: { name: string }) {
  return (
    <span className="w-12 h-12 shrink-0 rounded-[14px] bg-foreground text-background font-serif text-[22px] flex items-center justify-center">
      {name.trim()[0]?.toUpperCase() ?? "B"}
    </span>
  );
}

function InfluencerBookingsInner() {
  useEffect(() => { document.title = "Bookings | Influenza"; }, []);
  const { influencerId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Collab[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [panelId, setPanelId] = useState<string | null>(null);
  const pickedDefault = useRef(false);

  const load = useCallback(async () => {
    if (!influencerId) { setRows([]); setLoading(false); return; }
    try {
      const list = await fetchCollabs({ influencerId });
      setRows(list);
      // open on Requests the first time if there is something to answer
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

  useEffect(() => { if (!idsLoading) void load(); }, [idsLoading, load]);

  const filtered = useMemo(() => rows.filter((r) => inFilter(r, filter)), [rows, filter]);
  const count = (f: Filter) => rows.filter((r) => inFilter(r, f)).length;
  const panel = panelId ? rows.find((r) => r.id === panelId) : undefined;

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <InfluencerSidebar />

      <main className="flex-1 min-w-0 px-4 py-7 sm:px-8 lg:px-14 lg:py-11">
        <div className="max-w-[900px]">
          <h1 className="font-serif font-medium text-[36px] lg:text-[44px] leading-[1.05] tracking-[-0.03em] mb-6">Bookings</h1>

          <nav className="flex gap-7 border-b border-border mb-6 overflow-x-auto [scrollbar-width:none]" role="tablist">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={`shrink-0 pb-3 -mb-px border-b-2 text-[15px] font-semibold transition-colors ${
                  filter === key ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
                <span className="ml-1.5 text-xs bg-muted rounded-full px-2 py-0.5">{loading ? "…" : count(key)}</span>
              </button>
            ))}
          </nav>

          {loading || idsLoading ? (
            <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[84px] w-full rounded-[22px]" />)}</div>
          ) : filtered.length === 0 ? (
            <div className="bg-white rounded-[22px] px-6 py-14 text-center">
              <p className="font-serif text-2xl">
                {filter === "all" ? "No bookings yet" : filter === "pending" ? "No requests waiting" : `No ${filter} bookings`}
              </p>
              <p className="text-sm text-muted-foreground mt-1.5">When a brand asks to book you, the request shows up here.</p>
              {filter === "all" && (
                <Link to="/influencer/profile" className="inline-flex items-center h-11 px-6 rounded-full bg-foreground text-background text-sm font-semibold mt-5 hover:opacity-90">
                  Complete your profile
                </Link>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-[22px] overflow-hidden">
              {filtered.map((c) => {
                const stage = stageOf(c);
                const next = nextStep(c);
                const brand = c.brand_name ?? "Brand";
                return (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setPanelId(c.id)}
                    onKeyDown={(e) => { if (e.key === "Enter") setPanelId(c.id); }}
                    className="cursor-pointer grid grid-cols-[auto_minmax(0,1fr)] md:grid-cols-[auto_minmax(0,1fr)_190px_auto] gap-x-4 gap-y-3 items-center px-5 sm:px-6 py-[18px] border-b border-border last:border-b-0 hover:bg-[#FCFBF8] transition-colors"
                  >
                    <Mark name={brand} />
                    <span className="min-w-0">
                      <b className="block font-semibold truncate">{brand} · {c.title}</b>
                      <small className="block text-[13px] text-muted-foreground truncate">
                        {[c.package?.name ?? c.package?.tier, c.agreed_price ?? c.package?.price ? formatPKR(c.agreed_price ?? c.package?.price) : null,
                          c.due_date && ["confirmed", "in_progress"].includes(c.status) ? `due ${formatDate(c.due_date)}` : formatDate(c.created_at)]
                          .filter(Boolean).join(" · ")}
                      </small>
                    </span>
                    <span className="col-span-2 md:col-span-1">
                      <span className="flex gap-1" aria-hidden>
                        {STAGES.map((s, k) => (
                          <i key={s.key} className={`flex-1 h-[5px] rounded-full ${
                            stage < 0 ? "bg-muted" : c.status === "completed" || k < stage ? "bg-[#2F6B4F]" : k === stage ? "bg-primary" : "bg-muted"
                          }`} />
                        ))}
                      </span>
                      <small className="block text-xs text-muted-foreground mt-1.5">{c.status === "pending" ? "New request" : bookingStatusLabel(c.status)}</small>
                    </span>
                    <span className="col-span-2 md:col-span-1 flex md:justify-end">
                      {next ? (
                        <span className={`inline-flex items-center h-9 px-4 rounded-full text-[13px] font-semibold ${
                          c.status === "pending" ? "bg-foreground text-background" : "border-[1.5px] border-foreground"
                        }`}>
                          {next}
                        </span>
                      ) : c.status === "completed" ? (
                        <span className="inline-flex items-center h-[26px] px-2.5 rounded-full text-xs font-semibold bg-[#2F6B4F]/10 text-[#2F6B4F]">Done</span>
                      ) : (
                        <span className="text-xs text-muted-foreground">{c.status === "delivered" ? "Waiting for the brand" : ""}</span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {panel && <CollabPanel key={panel.id} c={panel} role="influencer" onClose={() => setPanelId(null)} onChanged={() => void load()} />}
    </div>
  );
}

export default function InfluencerBookings() {
  return <ErrorBoundary><InfluencerBookingsInner /></ErrorBoundary>;
}
