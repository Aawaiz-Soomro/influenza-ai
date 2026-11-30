import { useState } from "react";
import { CalendarDays, Check, ExternalLink, FolderKanban, Loader2, MessageSquare, Package, RotateCcw, Send, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  advanceBooking,
  bookingStatusLabel,
  bookingStatusTone,
  cancelBooking,
  type Collab,
  formatDate,
  formatPKR,
  replyToReview,
  respondToBooking,
  STAGES,
  submitReview,
} from "@/lib/bookings";

type Role = "brand" | "influencer";
type Action = "accept" | "decline" | "start" | "deliver" | "approve" | "revision" | "cancel" | "review" | "reply";

const ACTION_TEXT: Record<Action, { title: string; desc: string; button: string; note?: string; link?: boolean; required?: "note" | "link-or-note" }> = {
  accept: { title: "Accept this request?", desc: "A booking is created with the selected package.", button: "Accept", note: "Message to the brand (optional)" },
  decline: { title: "Decline this request?", desc: "The brand will see that you declined.", button: "Decline", note: "Reason (optional)" },
  start: { title: "Start working?", desc: "The brand sees the booking as in progress. The due date is set from the package's delivery time.", button: "Start work", note: "Note (optional)" },
  deliver: { title: "Submit your deliverable", desc: "Add a link to the post or files, or describe what you delivered.", button: "Submit", note: "Notes", link: true, required: "link-or-note" },
  approve: { title: "Approve the delivery?", desc: "The booking is marked completed and you can review the creator.", button: "Approve", note: "Note (optional)" },
  revision: { title: "Ask for a revision", desc: "The booking goes back to in progress. Explain what should change.", button: "Request revision", note: "What should change?", required: "note" },
  cancel: { title: "Cancel?", desc: "This cannot be undone.", button: "Cancel booking", note: "Reason (optional)" },
  review: { title: "Review the creator", desc: "Your rating appears on the creator's profile.", button: "Submit review", note: "Comment (optional)" },
  reply: { title: "Reply to this review", desc: "Your reply is shown under the review.", button: "Post reply", note: "Your reply", required: "note" },
};

export function CollabCard({ c, role, onChanged }: { c: Collab; role: Role; onChanged: () => void }) {
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState("");
  const [link, setLink] = useState("");
  const [rating, setRating] = useState(5);
  const [busy, setBusy] = useState(false);

  const counterpart = role === "brand" ? c.influencer_name ?? (c.influencer_handle ? `@${c.influencer_handle}` : "Creator") : c.brand_name ?? "A brand";
  const stageIndex = STAGES.findIndex((s) => s.key === (c.status === "awaiting_creator" ? "pending" : c.status));
  const closed = c.status === "declined" || c.status === "cancelled";
  const revisionsLeft = c.package?.revisions != null ? Math.max(0, c.package.revisions - c.revisions_used) : null;

  const actions: Action[] = [];
  if (role === "influencer") {
    if (c.status === "pending" && c.inquiry_id) actions.push("accept", "decline");
    if (c.status === "confirmed") actions.push("start", "cancel");
    if (c.status === "in_progress") actions.push("deliver", "cancel");
    if (c.review && !c.review.influencer_reply) actions.push("reply");
  } else {
    if (c.status === "pending" || c.status === "awaiting_creator") actions.push("cancel");
    if (c.status === "confirmed" || c.status === "in_progress") actions.push("cancel");
    if (c.status === "delivered") actions.push("approve", ...(revisionsLeft === 0 ? [] : (["revision"] as Action[])));
    if (c.status === "completed" && !c.review) actions.push("review");
  }

  const open = (a: Action) => { setNote(""); setLink(""); setRating(5); setAction(a); };

  const run = async () => {
    if (!action) return;
    const spec = ACTION_TEXT[action];
    if (spec.required === "note" && !note.trim()) return toast.error("Please write a note first");
    if (spec.required === "link-or-note" && !note.trim() && !link.trim()) return toast.error("Add a link or a note");
    setBusy(true);
    let err: string | null = null;
    if (action === "accept" || action === "decline") {
      const res = await respondToBooking(c.inquiry_id as string, action === "accept", note);
      err = "error" in res ? res.error : null;
    } else if (action === "cancel") err = await cancelBooking(c, note);
    else if (action === "start") err = await advanceBooking(c.booking_id as string, "in_progress", { note });
    else if (action === "deliver") err = await advanceBooking(c.booking_id as string, "delivered", { note, link });
    else if (action === "approve") err = await advanceBooking(c.booking_id as string, "completed", { note });
    else if (action === "revision") err = await advanceBooking(c.booking_id as string, "in_progress", { note });
    else if (action === "review") err = await submitReview(c.booking_id as string, rating, note);
    else if (action === "reply") err = await replyToReview(c.review!.id, note);
    setBusy(false);
    if (err) return toast.error("Could not update", { description: err });
    toast.success(spec.button === "Cancel booking" ? "Cancelled" : `${spec.button}: done`);
    setAction(null);
    onChanged();
  };

  const btn = (a: Action) => {
    const primary = ["accept", "start", "deliver", "approve", "review", "reply"].includes(a);
    const label =
      a === "cancel" ? (c.status === "pending" || c.status === "awaiting_creator" ? "Withdraw" : "Cancel")
      : a === "revision" ? `Request revision${revisionsLeft != null ? ` (${revisionsLeft} left)` : ""}`
      : ACTION_TEXT[a].button;
    const Icon = { accept: Check, decline: X, start: Send, deliver: Send, approve: Check, revision: RotateCcw, cancel: X, review: Star, reply: MessageSquare }[a];
    return (
      <Button key={a} size="sm" variant={primary ? "default" : a === "cancel" ? "ghost" : "outline"} className="rounded-xl h-8" onClick={() => open(a)}>
        <Icon className="w-3.5 h-3.5" /> {label}
      </Button>
    );
  };

  return (
    <li className="bg-card rounded-2xl border border-border p-4 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          {role === "brand" && c.influencer_avatar ? (
            <img src={c.influencer_avatar} alt={counterpart} className="w-10 h-10 rounded-full object-cover shrink-0" />
          ) : (
            <div className="w-10 h-10 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <FolderKanban className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <p className="font-semibold truncate text-sm text-foreground">{c.title}</p>
            <p className="text-xs text-muted-foreground truncate">
              {role === "brand" ? "Creator" : "Brand"}: {counterpart}
            </p>
            {c.message && <p className="text-xs text-muted-foreground mt-1 line-clamp-3 max-w-xl whitespace-pre-line">{c.message}</p>}
          </div>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${bookingStatusTone(c.status)}`}>{bookingStatusLabel(c.status)}</span>
      </div>

      <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
        {c.package && (
          <span className="inline-flex items-center gap-1">
            <Package className="w-3.5 h-3.5" /> {c.package.name ?? c.package.tier} · {formatPKR(c.agreed_price ?? c.package.price)}
            {!c.influencer_claimed && role === "brand" ? " (estimated)" : ""}
          </span>
        )}
        <span className="inline-flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" /> Sent {formatDate(c.created_at)}</span>
        {c.due_date && <span className="inline-flex items-center gap-1 text-foreground">Due {formatDate(c.due_date)}</span>}
        {c.timeline && <span>Timeline: {c.timeline}</span>}
        {c.budget_range && <span>Budget: {c.budget_range}</span>}
      </div>

      {c.status === "awaiting_creator" && (
        <p className="text-xs rounded-xl border border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-200 px-3 py-2">
          This creator is not on the platform yet. Your request is saved and reaches them as soon as they join and claim their profile.
        </p>
      )}

      {!closed && stageIndex >= 0 && (
        <ol className="flex items-center gap-1.5">
          {STAGES.map((s, i) => (
            <li key={s.key} className="flex-1">
              <div className={`h-1.5 rounded-full ${i <= stageIndex ? "bg-primary" : "bg-muted"}`} />
              <p className={`text-[10px] mt-1 ${i <= stageIndex ? "text-foreground" : "text-muted-foreground"}`}>{s.label}</p>
            </li>
          ))}
        </ol>
      )}

      {c.response_note && <p className="text-xs text-muted-foreground">Creator's note: {c.response_note}</p>}

      {c.deliverables.length > 0 && (
        <div className="rounded-xl border border-border/60 bg-background/40 p-3 space-y-2">
          <p className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground">Deliverables</p>
          {c.deliverables.map((d) => (
            <div key={d.id} className="text-xs">
              {d.file_url && (
                <a href={d.file_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline break-all">
                  <ExternalLink className="w-3 h-3" /> {d.file_url}
                </a>
              )}
              {d.notes && <p className="text-muted-foreground whitespace-pre-line">{d.notes}</p>}
              <p className="text-[10px] text-muted-foreground">{formatDate(d.created_at)}</p>
            </div>
          ))}
        </div>
      )}

      {c.milestones.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">History ({c.milestones.length})</summary>
          <ul className="mt-2 space-y-1">
            {c.milestones.map((m, i) => (
              <li key={i} className="text-muted-foreground">
                <span className="text-foreground">{bookingStatusLabel(m.status === "revision_requested" ? "in_progress" : m.status)}</span>
                {m.status === "revision_requested" ? " (revision requested)" : ""} · {m.by} · {formatDate(m.at)}
                {m.note ? ` · "${m.note}"` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}

      {c.review && (
        <div className="rounded-xl border border-border/60 bg-background/40 p-3 text-xs space-y-1">
          <p className="inline-flex items-center gap-0.5 text-amber-500">
            {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`w-3.5 h-3.5 ${n <= c.review!.rating ? "fill-current" : "opacity-30"}`} />)}
          </p>
          {c.review.comment && <p className="text-foreground">{c.review.comment}</p>}
          {c.review.influencer_reply && <p className="text-muted-foreground">Creator's reply: {c.review.influencer_reply}</p>}
        </div>
      )}

      {actions.length > 0 && <div className="flex items-center gap-2 flex-wrap justify-end">{actions.map(btn)}</div>}

      <Dialog open={!!action} onOpenChange={(o) => { if (!o && !busy) setAction(null); }}>
        <DialogContent className="tile border-border/50 backdrop-blur-xl">
          {action && (
            <>
              <DialogHeader>
                <DialogTitle>{ACTION_TEXT[action].title}</DialogTitle>
                <DialogDescription>{ACTION_TEXT[action].desc}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                {action === "review" && (
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} stars`} className="text-amber-500">
                        <Star className={`w-6 h-6 ${n <= rating ? "fill-current" : "opacity-30"}`} />
                      </button>
                    ))}
                  </div>
                )}
                {ACTION_TEXT[action].link && (
                  <div className="space-y-1.5">
                    <Label htmlFor="link">Link</Label>
                    <Input id="link" placeholder="https://instagram.com/p/..." value={link} onChange={(e) => setLink(e.target.value)} />
                  </div>
                )}
                {ACTION_TEXT[action].note && (
                  <div className="space-y-1.5">
                    <Label htmlFor="note">{ACTION_TEXT[action].note}</Label>
                    <Textarea id="note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="ghost" disabled={busy} onClick={() => setAction(null)}>Back</Button>
                <Button disabled={busy} onClick={() => void run()} className="rounded-2xl">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : ACTION_TEXT[action].button}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </li>
  );
}
