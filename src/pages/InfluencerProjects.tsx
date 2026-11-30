import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Briefcase, CalendarClock, Inbox, Loader2, Package as PackageIcon, Sparkles, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useUserIds } from "@/hooks/useUserIds";
import { ActionDialog, BookingStepper, BookingTimeline, DeliverableBox, StatusBadge } from "@/components/bookings/BookingParts";
import {
  type Booking,
  type BrandCard,
  type Deliverable,
  type Inquiry,
  OPEN_BOOKING_STATUSES,
  bookingStatusLabel,
  brandDisplayName,
  fetchBookings,
  fetchBrandCards,
  fetchDeliverables,
  fetchInquiries,
  formatDate,
  formatPKR,
  inquiryMessage,
  inquiryStatusLabel,
  inquiryTitle,
  normaliseStatus,
  respondToInquiry,
  revisionsUsed,
  updateBookingStatus,
} from "@/lib/bookings";

type Pending =
  | { kind: "accept" | "decline"; inquiry: Inquiry }
  | { kind: "start" | "deliver" | "cancel"; booking: Booking };

function InfluencerProjectsInner() {
  useEffect(() => { document.title = "My Projects | MatchEngine"; }, []);
  const navigate = useNavigate();
  const { influencerId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [brands, setBrands] = useState<Record<string, BrandCard>>({});
  const [deliverables, setDeliverables] = useState<Record<string, Deliverable>>({});
  const [pending, setPending] = useState<Pending | null>(null);
  const [tab, setTab] = useState("requests");

  const load = useCallback(async () => {
    if (!influencerId) { setLoading(false); return; }
    try {
      const [inq, bk] = await Promise.all([fetchInquiries({ influencerId }), fetchBookings({ influencerId })]);
      const [brandMap, dels] = await Promise.all([
        fetchBrandCards([...inq.map((q) => q.brand_id), ...bk.map((b) => b.brand_id)]),
        fetchDeliverables(bk.map((b) => b.id)),
      ]);
      setInquiries(inq);
      setBookings(bk);
      setBrands(brandMap);
      const latest: Record<string, Deliverable> = {};
      for (const d of dels) if (!latest[d.booking_id]) latest[d.booking_id] = d;
      setDeliverables(latest);
    } catch (e: unknown) {
      toast.error("Could not load your projects", { description: (e as Error | undefined)?.message });
    } finally {
      setLoading(false);
    }
  }, [influencerId]);

  useEffect(() => { if (!idsLoading) load(); }, [idsLoading, load]);

  const requests = useMemo(() => inquiries.filter((q) => q.status === "pending"), [inquiries]);
  const active = useMemo(() => bookings.filter((b) => OPEN_BOOKING_STATUSES.includes(b.status)), [bookings]);
  const history = useMemo(() => bookings.filter((b) => !OPEN_BOOKING_STATUSES.includes(b.status)), [bookings]);
  const answered = useMemo(() => inquiries.filter((q) => q.status !== "pending" && q.status !== "accepted"), [inquiries]);

  useEffect(() => {
    if (!loading && requests.length === 0 && active.length > 0) setTab("active");
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      await load();
    } catch (e: unknown) {
      toast.error((e as Error | undefined)?.message ?? "Something went wrong");
      throw e;
    }
  };

  if (idsLoading || loading) {
    return (
      <main className="min-h-screen mesh-bg flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </main>
    );
  }

  return (
    <main className="min-h-screen mesh-bg px-4 py-10 md:px-10">
      <div className="max-w-5xl mx-auto">
        <button
          type="button"
          onClick={() => navigate("/influencer/dashboard")}
          className="flex items-center gap-2 text-sm text-muted-foreground mb-6 hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </button>
        <header className="mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/15 text-primary text-xs font-semibold mb-3">
            <Sparkles className="w-3.5 h-3.5" /> Creator Workspace
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">My Projects</h1>
          <p className="text-sm text-muted-foreground mt-1">Reply to brand requests and move your bookings from start to delivery.</p>
        </header>

        {!influencerId ? (
          <div className="tile p-10 text-center text-sm text-muted-foreground">
            Your creator profile isn't set up yet. Complete it to receive requests.
            <div><Button className="rounded-2xl mt-4" onClick={() => navigate("/influencer/profile")}>Complete profile</Button></div>
          </div>
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="mb-4 flex-wrap h-auto">
              <TabsTrigger value="requests">Requests{requests.length > 0 && ` (${requests.length})`}</TabsTrigger>
              <TabsTrigger value="active">Active{active.length > 0 && ` (${active.length})`}</TabsTrigger>
              <TabsTrigger value="history">History</TabsTrigger>
            </TabsList>

            <TabsContent value="requests" className="space-y-4">
              {requests.length === 0 ? (
                <Empty icon={Inbox} title="No new requests" text="When a brand sends you an inquiry, it appears here for you to accept or decline." />
              ) : (
                requests.map((q) => (
                  <InquiryCard key={q.id} inquiry={q} brand={brands[q.brand_id]}>
                    <div className="flex flex-col sm:flex-row gap-2 sm:justify-end">
                      <Button variant="ghost" className="rounded-2xl" onClick={() => setPending({ kind: "decline", inquiry: q })}>Decline</Button>
                      <Button className="rounded-2xl" onClick={() => setPending({ kind: "accept", inquiry: q })}>Accept &amp; create booking</Button>
                    </div>
                  </InquiryCard>
                ))
              )}
            </TabsContent>

            <TabsContent value="active" className="space-y-4">
              {active.length === 0 ? (
                <Empty icon={Briefcase} title="No active bookings" text="Accepted requests become bookings here. Start work, then submit your delivery." />
              ) : (
                active.map((b) => {
                  const s = normaliseStatus(b.status);
                  return (
                    <BookingCard key={b.id} booking={b} brand={brands[b.brand_id]} deliverable={deliverables[b.id]}>
                      {s === "confirmed" && (
                        <>
                          <Button variant="ghost" className="rounded-2xl" onClick={() => setPending({ kind: "cancel", booking: b })}>Cancel booking</Button>
                          <Button className="rounded-2xl" onClick={() => setPending({ kind: "start", booking: b })}>Start work</Button>
                        </>
                      )}
                      {s === "in_progress" && (
                        <>
                          <Button variant="ghost" className="rounded-2xl" onClick={() => setPending({ kind: "cancel", booking: b })}>Cancel booking</Button>
                          <Button className="rounded-2xl" onClick={() => setPending({ kind: "deliver", booking: b })}>Submit delivery</Button>
                        </>
                      )}
                      {s === "delivered" && (
                        <p className="text-xs text-muted-foreground">Waiting for the brand to approve your delivery or ask for a revision.</p>
                      )}
                    </BookingCard>
                  );
                })
              )}
            </TabsContent>

            <TabsContent value="history" className="space-y-4">
              {history.length === 0 && answered.length === 0 ? (
                <Empty icon={CalendarClock} title="Nothing here yet" text="Completed and cancelled bookings, and requests you declined, are kept here." />
              ) : (
                <>
                  {history.map((b) => <BookingCard key={b.id} booking={b} brand={brands[b.brand_id]} deliverable={deliverables[b.id]} />)}
                  {answered.map((q) => <InquiryCard key={q.id} inquiry={q} brand={brands[q.brand_id]} />)}
                </>
              )}
            </TabsContent>
          </Tabs>
        )}
      </div>

      <ActionDialog
        open={pending?.kind === "accept"}
        onOpenChange={(v) => !v && setPending(null)}
        title="Accept this request?"
        description="A booking is created with the selected package and price. You can start work when you're ready."
        confirmLabel="Accept & create booking"
        noteLabel="Message to the brand (optional)"
        onConfirm={({ note }) =>
          run(() => respondToInquiry((pending as { inquiry: Inquiry }).inquiry.id, true, note), "Request accepted, booking created").then(() => setTab("active"))
        }
      />
      <ActionDialog
        open={pending?.kind === "decline"}
        onOpenChange={(v) => !v && setPending(null)}
        title="Decline this request?"
        description="The brand will see that you declined, with your reason if you add one."
        confirmLabel="Decline request"
        destructive
        noteLabel="Reason (optional)"
        onConfirm={({ note }) => run(() => respondToInquiry((pending as { inquiry: Inquiry }).inquiry.id, false, note), "Request declined")}
      />
      <ActionDialog
        open={pending?.kind === "start"}
        onOpenChange={(v) => !v && setPending(null)}
        title="Start work on this booking?"
        description="The due date is set from the package's delivery time."
        confirmLabel="Start work"
        onConfirm={({ note }) => run(() => updateBookingStatus((pending as { booking: Booking }).booking.id, "in_progress", { note }), "Booking moved to In progress")}
      />
      <ActionDialog
        open={pending?.kind === "deliver"}
        onOpenChange={(v) => !v && setPending(null)}
        title="Submit your delivery"
        description="Share a link to the published post or draft (or describe what you delivered). The brand will approve it or ask for a revision."
        confirmLabel="Submit delivery"
        withLink
        noteLabel="Notes for the brand"
        onConfirm={({ note, link }) =>
          run(() => updateBookingStatus((pending as { booking: Booking }).booking.id, "delivered", { note, link }), "Delivery submitted")
        }
      />
      <ActionDialog
        open={pending?.kind === "cancel"}
        onOpenChange={(v) => !v && setPending(null)}
        title="Cancel this booking?"
        description="This can't be undone. The brand will see the cancellation and your reason."
        confirmLabel="Cancel booking"
        destructive
        noteLabel="Reason"
        noteRequired
        onConfirm={({ note }) => run(() => updateBookingStatus((pending as { booking: Booking }).booking.id, "cancelled", { note }), "Booking cancelled")}
      />
    </main>
  );
}

const Empty = ({ icon: Icon, title, text }: { icon: typeof Inbox; title: string; text: string }) => (
  <div className="tile p-10 flex flex-col items-center text-center">
    <div className="w-14 h-14 rounded-full bg-primary/15 text-primary flex items-center justify-center mb-3"><Icon className="w-6 h-6" /></div>
    <p className="font-semibold">{title}</p>
    <p className="text-sm text-muted-foreground mt-1 max-w-sm">{text}</p>
  </div>
);

const Meta = ({ icon: Icon, children }: { icon: typeof Wallet; children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="w-3.5 h-3.5" />{children}</span>
);

const BrandLine = ({ brand }: { brand?: BrandCard }) => (
  <p className="text-xs text-muted-foreground">
    from <span className="font-semibold text-foreground">{brandDisplayName(brand)}</span>
    {brand?.industry && <> · {brand.industry}</>}
    {brand?.instagram_handle && <> · @{brand.instagram_handle.replace(/^@/, "")}</>}
  </p>
);

const InquiryCard = ({ inquiry: q, brand, children }: { inquiry: Inquiry; brand?: BrandCard; children?: React.ReactNode }) => {
  const message = inquiryMessage(q);
  return (
    <article className="tile p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-bold text-lg leading-tight">{inquiryTitle(q)}</h2>
          <BrandLine brand={brand} />
        </div>
        <StatusBadge status={q.status} label={inquiryStatusLabel(q.status)} />
      </div>
      {message && <p className="text-sm text-muted-foreground whitespace-pre-wrap">{message}</p>}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {q.package && <Meta icon={PackageIcon}><span className="capitalize">{q.package.tier}</span> package · {q.package.name} · {formatPKR(q.package.price)}</Meta>}
        {q.budget_range && <Meta icon={Wallet}>Budget {q.budget_range}</Meta>}
        {q.timeline && <Meta icon={CalendarClock}>Timeline {q.timeline}</Meta>}
        <Meta icon={Inbox}>Received {formatDate(q.created_at)}</Meta>
      </div>
      {q.response_note && <p className="text-xs text-muted-foreground">Your reply: “{q.response_note}”</p>}
      {children}
    </article>
  );
};

const BookingCard = ({
  booking: b, brand, deliverable, children,
}: { booking: Booking; brand?: BrandCard; deliverable?: Deliverable; children?: React.ReactNode }) => {
  const used = revisionsUsed(b);
  return (
    <article className="tile p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-bold text-lg leading-tight">{b.title ?? "Collaboration"}</h2>
          <BrandLine brand={brand} />
        </div>
        <StatusBadge status={b.status} label={bookingStatusLabel(b.status)} />
      </div>
      <BookingStepper booking={b} />
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {b.package && <Meta icon={PackageIcon}><span className="capitalize">{b.package.tier}</span> · {b.package.name}</Meta>}
        <Meta icon={Wallet}>{formatPKR(b.agreed_price)}</Meta>
        {b.due_date && <Meta icon={CalendarClock}>Due {formatDate(b.due_date)}</Meta>}
        {b.package?.revisions != null && <Meta icon={Briefcase}>Revisions used {used} of {b.package.revisions}</Meta>}
      </div>
      {deliverable && <DeliverableBox deliverable={deliverable} />}
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground font-semibold">Timeline</summary>
        <div className="mt-2"><BookingTimeline booking={b} /></div>
      </details>
      {children && <div className="flex flex-col sm:flex-row gap-2 sm:justify-end sm:items-center">{children}</div>}
    </article>
  );
};

export default function InfluencerProjects() {
  return <ErrorBoundary><InfluencerProjectsInner /></ErrorBoundary>;
}
