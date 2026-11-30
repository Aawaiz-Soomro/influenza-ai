import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Briefcase, CalendarClock, Handshake, Inbox, Loader2, Package as PackageIcon, Sparkles, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useUserIds } from "@/hooks/useUserIds";
import { formatFollowers } from "@/lib/mock-data";
import { ActionDialog, BookingStepper, BookingTimeline, DeliverableBox, StatusBadge } from "@/components/bookings/BookingParts";
import {
  type Booking,
  type Deliverable,
  type Inquiry,
  type InfluencerCard,
  OPEN_BOOKING_STATUSES,
  bookingStatusLabel,
  cancelInquiry,
  fetchBookings,
  fetchDeliverables,
  fetchInfluencerCards,
  fetchInquiries,
  formatDate,
  formatPKR,
  inquiryMessage,
  inquiryStatusLabel,
  inquiryTitle,
  normaliseStatus,
  revisionsUsed,
  updateBookingStatus,
} from "@/lib/bookings";

type Pending =
  | { kind: "withdraw"; inquiry: Inquiry }
  | { kind: "approve" | "revision" | "cancel"; booking: Booking };

function BrandBookingsInner() {
  useEffect(() => { document.title = "Collaborations | MatchEngine"; }, []);
  const navigate = useNavigate();
  const { brandId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [creators, setCreators] = useState<Record<string, InfluencerCard>>({});
  const [deliverables, setDeliverables] = useState<Record<string, Deliverable>>({});
  const [pending, setPending] = useState<Pending | null>(null);
  const [tab, setTab] = useState("active");

  const load = useCallback(async () => {
    if (!brandId) { setLoading(false); return; }
    try {
      const [inq, bk] = await Promise.all([fetchInquiries({ brandId }), fetchBookings({ brandId })]);
      const [cards, dels] = await Promise.all([
        fetchInfluencerCards([...inq.map((q) => q.influencer_id ?? ""), ...bk.map((b) => b.influencer_id)]),
        fetchDeliverables(bk.map((b) => b.id)),
      ]);
      setInquiries(inq);
      setBookings(bk);
      setCreators(cards);
      const latest: Record<string, Deliverable> = {};
      for (const d of dels) if (!latest[d.booking_id]) latest[d.booking_id] = d;
      setDeliverables(latest);
    } catch (e: unknown) {
      toast.error("Could not load your collaborations", { description: (e as Error | undefined)?.message });
    } finally {
      setLoading(false);
    }
  }, [brandId]);

  useEffect(() => { if (!idsLoading) load(); }, [idsLoading, load]);

  const open = useMemo(() => inquiries.filter((q) => q.status === "pending"), [inquiries]);
  const answered = useMemo(() => inquiries.filter((q) => q.status !== "pending" && q.status !== "accepted"), [inquiries]);
  const active = useMemo(() => bookings.filter((b) => OPEN_BOOKING_STATUSES.includes(b.status)), [bookings]);
  const history = useMemo(() => bookings.filter((b) => !OPEN_BOOKING_STATUSES.includes(b.status)), [bookings]);
  const awaitingReview = useMemo(() => active.filter((b) => b.status === "delivered").length, [active]);

  useEffect(() => {
    if (!loading && active.length === 0 && open.length > 0) setTab("inquiries");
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

  const pendingBooking = pending && "booking" in pending ? pending.booking : null;
  const revisionsLeft = pendingBooking?.package?.revisions != null ? pendingBooking.package.revisions - revisionsUsed(pendingBooking) : null;

  return (
    <main className="min-h-screen mesh-bg px-4 py-10 md:px-10">
      <div className="max-w-5xl mx-auto">
        <button
          type="button"
          onClick={() => navigate("/brand/campaigns")}
          className="flex items-center gap-2 text-sm text-muted-foreground mb-6 hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Campaigns
        </button>
        <header className="mb-6 flex items-end justify-between gap-4 flex-wrap">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/15 text-primary text-xs font-semibold mb-3">
              <Sparkles className="w-3.5 h-3.5" /> Brand Workspace
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight">Collaborations</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Track your inquiries and bookings.
              {awaitingReview > 0 && <span className="font-semibold text-foreground"> {awaitingReview} delivery awaiting your review.</span>}
            </p>
          </div>
          <Button onClick={() => navigate("/")} className="rounded-2xl">Find creators</Button>
        </header>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-4 flex-wrap h-auto">
            <TabsTrigger value="active">Bookings{active.length > 0 && ` (${active.length})`}</TabsTrigger>
            <TabsTrigger value="inquiries">Sent inquiries{open.length > 0 && ` (${open.length})`}</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>

          <TabsContent value="active" className="space-y-4">
            {active.length === 0 ? (
              <Empty icon={Handshake} title="No active bookings" text="When a creator accepts your inquiry, the booking appears here so you can follow it to delivery." />
            ) : (
              active.map((b) => {
                const s = normaliseStatus(b.status);
                return (
                  <BookingCard key={b.id} booking={b} creator={creators[b.influencer_id]} deliverable={deliverables[b.id]}>
                    {(s === "confirmed" || s === "in_progress") && (
                      <>
                        <p className="text-xs text-muted-foreground sm:mr-auto">
                          {s === "confirmed" ? "The creator will start work soon." : "The creator is working on your content."}
                        </p>
                        <Button variant="ghost" className="rounded-2xl" onClick={() => setPending({ kind: "cancel", booking: b })}>Cancel booking</Button>
                      </>
                    )}
                    {s === "delivered" && (
                      <>
                        <Button variant="ghost" className="rounded-2xl" onClick={() => setPending({ kind: "revision", booking: b })}>Request revision</Button>
                        <Button className="rounded-2xl" onClick={() => setPending({ kind: "approve", booking: b })}>Approve &amp; complete</Button>
                      </>
                    )}
                  </BookingCard>
                );
              })
            )}
          </TabsContent>

          <TabsContent value="inquiries" className="space-y-4">
            {open.length === 0 ? (
              <Empty icon={Inbox} title="No open inquiries" text="Send an inquiry from a creator's profile in the directory or from your AI match results." />
            ) : (
              open.map((q) => (
                <InquiryCard key={q.id} inquiry={q} creator={q.influencer_id ? creators[q.influencer_id] : undefined}>
                  <p className="text-xs text-muted-foreground sm:mr-auto">Waiting for the creator to reply.</p>
                  <Button variant="ghost" className="rounded-2xl" onClick={() => setPending({ kind: "withdraw", inquiry: q })}>Withdraw</Button>
                </InquiryCard>
              ))
            )}
          </TabsContent>

          <TabsContent value="history" className="space-y-4">
            {history.length === 0 && answered.length === 0 ? (
              <Empty icon={CalendarClock} title="Nothing here yet" text="Completed and cancelled bookings, and inquiries that were declined or withdrawn, are kept here." />
            ) : (
              <>
                {history.map((b) => <BookingCard key={b.id} booking={b} creator={creators[b.influencer_id]} deliverable={deliverables[b.id]} />)}
                {answered.map((q) => <InquiryCard key={q.id} inquiry={q} creator={q.influencer_id ? creators[q.influencer_id] : undefined} />)}
              </>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <ActionDialog
        open={pending?.kind === "withdraw"}
        onOpenChange={(v) => !v && setPending(null)}
        title="Withdraw this inquiry?"
        description="The creator will no longer be able to accept it."
        confirmLabel="Withdraw inquiry"
        destructive
        noNote
        onConfirm={() => run(() => cancelInquiry((pending as { inquiry: Inquiry }).inquiry.id), "Inquiry withdrawn")}
      />
      <ActionDialog
        open={pending?.kind === "approve"}
        onOpenChange={(v) => !v && setPending(null)}
        title="Approve the delivery?"
        description="The booking is marked completed."
        confirmLabel="Approve & complete"
        noteLabel="Feedback for the creator (optional)"
        onConfirm={({ note }) => run(() => updateBookingStatus(pendingBooking!.id, "completed", { note }), "Booking completed")}
      />
      <ActionDialog
        open={pending?.kind === "revision"}
        onOpenChange={(v) => !v && setPending(null)}
        title="Request a revision"
        description={
          revisionsLeft == null ? "The booking goes back to In progress." :
          revisionsLeft > 0 ? `The booking goes back to In progress. ${revisionsLeft} revision(s) left in this package.` :
          "All revisions included in this package have been used."
        }
        confirmLabel="Request revision"
        noteLabel="What should change?"
        noteRequired
        onConfirm={({ note }) => run(() => updateBookingStatus(pendingBooking!.id, "in_progress", { note }), "Revision requested")}
      />
      <ActionDialog
        open={pending?.kind === "cancel"}
        onOpenChange={(v) => !v && setPending(null)}
        title="Cancel this booking?"
        description="This can't be undone. The creator will see the cancellation and your reason."
        confirmLabel="Cancel booking"
        destructive
        noteLabel="Reason"
        noteRequired
        onConfirm={({ note }) => run(() => updateBookingStatus(pendingBooking!.id, "cancelled", { note }), "Booking cancelled")}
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

const CreatorLine = ({ creator }: { creator?: InfluencerCard }) => (
  <div className="flex items-center gap-2 mt-1">
    {creator?.avatar_url ? (
      <img src={creator.avatar_url} alt="" className="w-6 h-6 rounded-full object-cover" />
    ) : (
      <span className="w-6 h-6 rounded-full bg-primary/15 text-primary text-[10px] font-bold flex items-center justify-center">{creator?.name?.[0] ?? "?"}</span>
    )}
    <p className="text-xs text-muted-foreground truncate">
      with <span className="font-semibold text-foreground">{creator?.name ?? "Creator"}</span>
      {creator?.niche && <> · {creator.niche}</>}
      {creator?.follower_count != null && <> · {formatFollowers(creator.follower_count)} followers</>}
    </p>
  </div>
);

const InquiryCard = ({ inquiry: q, creator, children }: { inquiry: Inquiry; creator?: InfluencerCard; children?: React.ReactNode }) => {
  const message = inquiryMessage(q);
  return (
    <article className="tile p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-bold text-lg leading-tight">{inquiryTitle(q)}</h2>
          <CreatorLine creator={creator} />
        </div>
        <StatusBadge status={q.status} label={inquiryStatusLabel(q.status)} />
      </div>
      {message && <p className="text-sm text-muted-foreground whitespace-pre-wrap line-clamp-4">{message}</p>}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {q.package && <Meta icon={PackageIcon}><span className="capitalize">{q.package.tier}</span> package · {formatPKR(q.package.price)}</Meta>}
        {q.budget_range && <Meta icon={Wallet}>Budget {q.budget_range}</Meta>}
        {q.timeline && <Meta icon={CalendarClock}>Timeline {q.timeline}</Meta>}
        <Meta icon={Inbox}>Sent {formatDate(q.created_at)}</Meta>
      </div>
      {q.response_note && <p className="text-xs text-muted-foreground">Creator's reply: “{q.response_note}”</p>}
      {children && <div className="flex flex-col sm:flex-row gap-2 sm:justify-end sm:items-center">{children}</div>}
    </article>
  );
};

const BookingCard = ({
  booking: b, creator, deliverable, children,
}: { booking: Booking; creator?: InfluencerCard; deliverable?: Deliverable; children?: React.ReactNode }) => (
  <article className="tile p-5 space-y-4">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-bold text-lg leading-tight">{b.title ?? "Collaboration"}</h2>
        <CreatorLine creator={creator} />
      </div>
      <StatusBadge status={b.status} label={bookingStatusLabel(b.status)} />
    </div>
    <BookingStepper booking={b} />
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
      {b.package && <Meta icon={PackageIcon}><span className="capitalize">{b.package.tier}</span> · {b.package.name}</Meta>}
      <Meta icon={Wallet}>{formatPKR(b.agreed_price)}</Meta>
      {b.due_date && <Meta icon={CalendarClock}>Due {formatDate(b.due_date)}</Meta>}
      {b.package?.revisions != null && <Meta icon={Briefcase}>Revisions used {revisionsUsed(b)} of {b.package.revisions}</Meta>}
    </div>
    {deliverable && <DeliverableBox deliverable={deliverable} />}
    <details className="text-xs">
      <summary className="cursor-pointer text-muted-foreground font-semibold">Timeline</summary>
      <div className="mt-2"><BookingTimeline booking={b} /></div>
    </details>
    {children && <div className="flex flex-col sm:flex-row gap-2 sm:justify-end sm:items-center">{children}</div>}
  </article>
);

export default function BrandBookings() {
  return <ErrorBoundary><BrandBookingsInner /></ErrorBoundary>;
}
