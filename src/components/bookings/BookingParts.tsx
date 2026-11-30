import { useEffect, useState } from "react";
import { Check, ExternalLink } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  BOOKING_STAGES,
  type Booking,
  type Deliverable,
  bookingStatusLabel,
  formatDate,
  normaliseStatus,
  statusTone,
} from "@/lib/bookings";

export const StatusBadge = ({ status, label }: { status: string; label: string }) => (
  <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border whitespace-nowrap ${statusTone(status)}`}>{label}</span>
);

/** Confirmed → In progress → Delivered → Completed, with the current stage highlighted. */
export const BookingStepper = ({ booking }: { booking: Booking }) => {
  const status = normaliseStatus(booking.status);
  if (status === "cancelled") {
    return <p className="text-xs text-muted-foreground">This booking was cancelled.</p>;
  }
  const current = BOOKING_STAGES.findIndex((s) => s.key === status);
  return (
    <ol className="flex items-center gap-1.5" aria-label={`Stage: ${bookingStatusLabel(booking.status)}`}>
      {BOOKING_STAGES.map((s, i) => {
        const done = i < current || status === "completed";
        const active = i === current && status !== "completed";
        return (
          <li key={s.key} className="flex items-center gap-1.5 min-w-0 flex-1">
            <span
              className={`w-5 h-5 shrink-0 rounded-full flex items-center justify-center text-[10px] font-bold border ${
                done ? "bg-primary text-primary-foreground border-primary"
                  : active ? "bg-primary/15 text-primary border-primary"
                  : "bg-muted text-muted-foreground border-border"
              }`}
            >
              {done ? <Check className="w-3 h-3" /> : i + 1}
            </span>
            <span className={`text-[11px] truncate ${active || done ? "text-foreground font-semibold" : "text-muted-foreground"}`}>
              {s.label}
            </span>
            {i < BOOKING_STAGES.length - 1 && <span className={`h-px flex-1 min-w-2 ${done ? "bg-primary" : "bg-border"}`} />}
          </li>
        );
      })}
    </ol>
  );
};

const EVENT_TEXT: Record<string, string> = {
  confirmed: "Inquiry accepted, booking confirmed",
  in_progress: "Work started",
  delivered: "Content delivered",
  revision_requested: "Revision requested",
  completed: "Delivery approved, booking completed",
  cancelled: "Booking cancelled",
};

/** The booking's own history (bookings.milestones), newest first. */
export const BookingTimeline = ({ booking }: { booking: Booking }) => {
  const events = [...(booking.milestones ?? [])].reverse();
  if (events.length === 0) return null;
  return (
    <ul className="space-y-2 border-l border-border pl-3">
      {events.map((e, i) => (
        <li key={i} className="text-xs">
          <span className="font-semibold">{EVENT_TEXT[e.status] ?? e.status}</span>
          <span className="text-muted-foreground"> · by {e.by} · {formatDate(e.at)}</span>
          {e.note && <p className="text-muted-foreground mt-0.5 whitespace-pre-wrap">“{e.note}”</p>}
        </li>
      ))}
    </ul>
  );
};

export const DeliverableBox = ({ deliverable }: { deliverable: Deliverable }) => (
  <div className="rounded-2xl bg-muted/40 border border-border/50 p-3 text-xs space-y-1">
    <div className="flex items-center justify-between gap-2">
      <span className="font-semibold">Latest delivery · {formatDate(deliverable.created_at)}</span>
      <span className="text-muted-foreground capitalize">{deliverable.status.replace("_", " ")}</span>
    </div>
    {deliverable.file_url && (
      <a
        href={/^https?:\/\//i.test(deliverable.file_url) ? deliverable.file_url : `https://${deliverable.file_url}`}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex items-center gap-1 text-primary font-semibold break-all hover:underline"
      >
        <ExternalLink className="w-3.5 h-3.5 shrink-0" /> {deliverable.file_url}
      </a>
    )}
    {deliverable.notes && <p className="text-muted-foreground whitespace-pre-wrap">{deliverable.notes}</p>}
  </div>
);

type ActionDialogProps = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: string;
  confirmLabel: string;
  destructive?: boolean;
  /** Show a link field (used when delivering content). */
  withLink?: boolean;
  noteLabel?: string;
  noteRequired?: boolean;
  /** Hide the note field (for steps that don't record one). */
  noNote?: boolean;
  onConfirm: (values: { note: string; link: string }) => Promise<void>;
};

/** Confirmation dialog with an optional note (and link) for any workflow step. */
export const ActionDialog = ({
  open, onOpenChange, title, description, confirmLabel, destructive, withLink, noteLabel = "Note (optional)", noteRequired, noNote, onConfirm,
}: ActionDialogProps) => {
  const [note, setNote] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (open) { setNote(""); setLink(""); } }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onConfirm({ note: note.trim(), link: link.trim() });
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  const canSubmit = !busy && (!noteRequired || note.trim().length > 0) && (!withLink || link.trim().length > 0 || note.trim().length > 0);

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="tile border-border/50">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {withLink && (
            <div className="space-y-2">
              <Label htmlFor="action-link">Link to the content</Label>
              <Input
                id="action-link"
                type="text"
                inputMode="url"
                placeholder="https://www.instagram.com/p/…"
                value={link}
                onChange={(e) => setLink(e.target.value)}
              />
            </div>
          )}
          {!noNote && (
            <div className="space-y-2">
              <Label htmlFor="action-note">{noteLabel}</Label>
              <Textarea id="action-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Back</Button>
            <Button type="submit" disabled={!canSubmit} variant={destructive ? "destructive" : "default"} className="rounded-2xl">
              {busy ? "Saving…" : confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
