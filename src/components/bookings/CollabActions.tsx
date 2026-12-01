import { useState } from "react";
import { Loader2, Star } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  advanceBooking,
  cancelBooking,
  type Collab,
  replyToReview,
  respondToBooking,
  submitReview,
} from "@/lib/bookings";

export type Role = "brand" | "influencer";
type Action = "accept" | "decline" | "start" | "deliver" | "approve" | "revision" | "cancel" | "review" | "reply";

const ACTION_TEXT: Record<Action, { title: string; desc: string; button: string; note?: string; link?: boolean; required?: "note" | "link-or-note" }> = {
  accept: { title: "Accept this request?", desc: "A booking is created with the selected package.", button: "Accept", note: "Message to the brand (optional)" },
  decline: { title: "Decline this request?", desc: "The brand will see that you declined.", button: "Decline", note: "Reason (optional)" },
  start: { title: "Start working?", desc: "The brand sees the booking as in progress. The due date is set from the package's delivery time.", button: "Start work", note: "Note (optional)" },
  deliver: { title: "Submit your deliverable", desc: "Add a link to the post or files, or describe what you delivered.", button: "Submit delivery", note: "Notes", link: true, required: "link-or-note" },
  approve: { title: "Approve the delivery?", desc: "The booking is marked completed and you can review the creator.", button: "Approve", note: "Note (optional)" },
  revision: { title: "Ask for a revision", desc: "The booking goes back to in progress. Explain what should change.", button: "Request revision", note: "What should change?", required: "note" },
  cancel: { title: "Cancel?", desc: "This cannot be undone.", button: "Cancel booking", note: "Reason (optional)" },
  review: { title: "Review the creator", desc: "Your rating appears on the creator's profile.", button: "Submit review", note: "Comment (optional)" },
  reply: { title: "Reply to this review", desc: "Your reply is shown under the review.", button: "Post reply", note: "Your reply", required: "note" },
};

/** What the confirmation says once an action went through. */
const DONE_TEXT: Record<Exclude<Action, "cancel">, string> = {
  accept: "Request accepted",
  decline: "Request declined",
  start: "Work started",
  deliver: "Delivery submitted",
  approve: "Delivery approved",
  revision: "Changes requested",
  review: "Review posted",
  reply: "Reply posted",
};

/** Which actions each side can take on a collaboration right now. */
export function collabActions(c: Collab, role: Role): Action[] {
  const revisionsLeft = c.package?.revisions != null ? Math.max(0, c.package.revisions - c.revisions_used) : null;
  const out: Action[] = [];
  if (role === "influencer") {
    if (c.status === "pending" && c.inquiry_id) out.push("accept", "decline");
    if (c.status === "confirmed") out.push("start", "cancel");
    if (c.status === "in_progress") out.push("deliver", "cancel");
    if (c.review && !c.review.influencer_reply) out.push("reply");
  } else {
    if (c.status === "pending" || c.status === "awaiting_creator") out.push("cancel");
    if (c.status === "confirmed" || c.status === "in_progress") out.push("cancel");
    if (c.status === "delivered") out.push("approve", ...(revisionsLeft === 0 ? [] : (["revision"] as Action[])));
    if (c.status === "completed" && !c.review) out.push("review");
  }
  return out;
}

const field = "w-full rounded-xl border-[1.5px] border-border bg-white px-3.5 py-2.5 text-sm outline-none focus:border-foreground transition-colors";

/** The action buttons for one collaboration, plus the confirm form each one opens. */
export function CollabActions({ c, role, onChanged, className = "" }: { c: Collab; role: Role; onChanged: () => void; className?: string }) {
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState("");
  const [link, setLink] = useState("");
  const [rating, setRating] = useState(5);
  const [busy, setBusy] = useState(false);

  const actions = collabActions(c, role);
  const revisionsLeft = c.package?.revisions != null ? Math.max(0, c.package.revisions - c.revisions_used) : null;
  const isRequest = c.status === "pending" || c.status === "awaiting_creator";
  // a request not answered yet is withdrawn (no reason is stored), an accepted booking is cancelled
  const textOf = (a: Action) =>
    a === "cancel" && isRequest
      ? { ...ACTION_TEXT.cancel, title: "Withdraw this request?", desc: "The creator won't receive it. You can book them again later.", button: "Withdraw", note: undefined }
      : ACTION_TEXT[a];
  if (actions.length === 0) return null;

  const open = (a: Action) => { setNote(""); setLink(""); setRating(5); setAction(a); };

  const run = async () => {
    if (!action) return;
    const spec = textOf(action);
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
    toast.success(action === "cancel" ? (isRequest ? "Request withdrawn" : "Booking cancelled") : DONE_TEXT[action]);
    setAction(null);
    onChanged();
  };

  const label = (a: Action) =>
    a === "cancel" ? (c.status === "pending" || c.status === "awaiting_creator" ? "Withdraw request" : "Cancel booking")
    : a === "revision" ? `Ask for changes${revisionsLeft != null ? ` (${revisionsLeft} left)` : ""}`
    : a === "review" ? "Rate this creator"
    : ACTION_TEXT[a].button;

  const primary = (a: Action) => ["accept", "start", "deliver", "approve", "review", "reply"].includes(a);

  return (
    <>
      <div className={`flex flex-wrap gap-2 ${className}`}>
        {actions.map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => open(a)}
            className={`h-10 px-5 rounded-full text-sm font-semibold transition-colors ${
              primary(a)
                ? "bg-foreground text-background hover:opacity-90"
                : a === "cancel"
                  ? "text-muted-foreground hover:text-foreground"
                  : "border-[1.5px] border-foreground hover:bg-foreground hover:text-background"
            }`}
          >
            {label(a)}
          </button>
        ))}
      </div>

      <Dialog open={!!action} onOpenChange={(o) => { if (!o && !busy) setAction(null); }}>
        <DialogContent className="bg-background border-0 rounded-[24px] sm:rounded-[24px] p-7 max-w-[440px]">
          {action && (
            <>
              <DialogHeader className="text-left">
                <DialogTitle className="font-serif font-medium text-[26px] leading-tight tracking-[-0.02em]">{textOf(action).title}</DialogTitle>
                <DialogDescription>{textOf(action).desc}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                {action === "review" && (
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} stars`} className="text-amber-500">
                        <Star className={`w-7 h-7 ${n <= rating ? "fill-current" : "opacity-30"}`} />
                      </button>
                    ))}
                  </div>
                )}
                {textOf(action).link && (
                  <label className="block">
                    <span className="block text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground mb-1.5">Link</span>
                    <input className={field} placeholder="https://instagram.com/p/..." value={link} onChange={(e) => setLink(e.target.value)} />
                  </label>
                )}
                {textOf(action).note && (
                  <label className="block">
                    <span className="block text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground mb-1.5">{textOf(action).note}</span>
                    <textarea className={field} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
                  </label>
                )}
              </div>
              <DialogFooter className="gap-2 sm:gap-2">
                <button type="button" disabled={busy} onClick={() => setAction(null)} className="h-11 px-5 rounded-full text-sm font-semibold text-muted-foreground hover:text-foreground">
                  Back
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run()}
                  className="h-11 px-6 rounded-full bg-foreground text-background text-sm font-semibold inline-flex items-center justify-center hover:opacity-90 disabled:opacity-60"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : textOf(action).button}
                </button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
