import { CalendarDays, ExternalLink, FolderKanban, Package, Star } from "lucide-react";
import { bookingStatusLabel, bookingStatusTone, type Collab, formatDate, formatPKR, STAGES } from "@/lib/bookings";
import { CollabActions, type Role } from "./CollabActions";

export function CollabCard({ c, role, onChanged }: { c: Collab; role: Role; onChanged: () => void }) {
  const counterpart = role === "brand" ? c.influencer_name ?? (c.influencer_handle ? `@${c.influencer_handle}` : "Creator") : c.brand_name ?? "A brand";
  const stageIndex = STAGES.findIndex((s) => s.key === (c.status === "awaiting_creator" ? "pending" : c.status));
  const closed = c.status === "declined" || c.status === "cancelled";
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

      <CollabActions c={c} role={role} onChanged={onChanged} className="justify-end" />
    </li>
  );
}
