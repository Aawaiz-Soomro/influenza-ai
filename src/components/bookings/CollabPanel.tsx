import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ExternalLink, Star, X } from "lucide-react";
import { collabStatusLabel, type Collab, formatDate, formatPKR, STAGES } from "@/lib/bookings";
import { CollabActions, type Role } from "./CollabActions";

/** Where a collaboration is on the Requested → Completed path (-1 when declined or cancelled). */
export const stageOf = (c: Collab) =>
  c.status === "declined" || c.status === "cancelled"
    ? -1
    : STAGES.findIndex((s) => s.key === (c.status === "awaiting_creator" ? "pending" : c.status));

type Step = { label: string; date: string | null; note: string | null; done: boolean };

/** The five stages with the date and note of the last time each was reached. */
function timeline(c: Collab): Step[] {
  const at = stageOf(c);
  const last = (status: string) => [...c.milestones].reverse().find((m) => m.status === status);
  return STAGES.map((s, i) => {
    if (i === 0) {
      return { label: "Requested", date: c.created_at, note: c.status === "awaiting_creator" ? "Waiting for the creator to join Influenza" : null, done: at >= 0 };
    }
    const m = last(s.key);
    const note = s.key === "confirmed" ? c.response_note ?? m?.note ?? null : m?.note ?? null;
    return { label: s.label, date: m?.at ?? null, note, done: at >= i };
  });
}

/** Slide-in panel with everything about one collaboration and the actions you can take on it. */
export function CollabPanel({ c, role, onClose, onChanged }: { c: Collab; role: Role; onClose: () => void; onChanged: () => void }) {
  const [open, setOpen] = useState(true);
  const name = role === "brand" ? (c.influencer_handle ? `@${c.influencer_handle}` : c.influencer_name ?? "Creator") : c.brand_name ?? "Brand";
  const closed = stageOf(c) < 0;
  const h3 = "text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground mb-2";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // leave Esc to an action form if one is open on top
      if (e.key === "Escape" && !document.querySelector("[role=dialog][data-state=open]")) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <AnimatePresence onExitComplete={onClose}>
      {open && (
        <>
          <motion.div key="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/15" onClick={() => setOpen(false)} />
          <motion.aside
            key="panel"
            role="complementary"
            aria-label={`Collaboration with ${name}`}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", duration: 0.25, ease: "easeOut" }}
            className="fixed top-0 right-0 bottom-0 z-50 w-full sm:w-[440px] bg-background shadow-[-30px_0_60px_-30px_rgba(0,0,0,0.3)] overflow-y-auto p-6 sm:p-7"
          >
            <button aria-label="Close" onClick={() => setOpen(false)}
              className="absolute right-5 top-5 inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
              Close <X className="w-4 h-4" />
            </button>

            <div className="mt-8">
              {role === "brand" && c.influencer_avatar ? (
                <img src={c.influencer_avatar} alt="" className="w-[72px] h-[72px] rounded-full object-cover bg-muted" />
              ) : (
                <span className="w-[72px] h-[72px] rounded-full bg-muted flex items-center justify-center text-2xl font-bold text-muted-foreground">
                  {name.replace("@", "")[0]?.toUpperCase()}
                </span>
              )}
              <h2 className="font-serif font-medium text-[28px] leading-[1.1] tracking-[-0.03em] mt-4 truncate">{name}</h2>
              <p className="text-sm text-muted-foreground mt-1">
                {c.title}
                {c.package && <> · {c.package.name ?? c.package.tier} · {formatPKR(c.agreed_price ?? c.package.price)}</>}
                {c.package && role === "brand" && !c.influencer_claimed && " (estimate)"}
              </p>
            </div>

            {closed ? (
              <p className="mt-6 rounded-2xl bg-white px-4 py-3 text-sm">
                <b className="font-semibold">{collabStatusLabel(c)}.</b>{" "}
                {c.response_note ? `“${c.response_note}”` : c.booking_id ? "This collaboration is closed." : "The creator won't receive it."}
              </p>
            ) : (
              <ol className="my-6">
                {timeline(c).map((s, i, all) => (
                  <li key={s.label} className="relative pl-7 pb-[18px] last:pb-0 text-sm">
                    {i < all.length - 1 && <span className="absolute left-[5px] top-[15px] bottom-0 w-[2px] bg-border" />}
                    <i className={`absolute left-0 top-[3px] w-3 h-3 rounded-full ${s.done ? "bg-[#2F6B4F]" : "bg-white border-2 border-border"}`} />
                    <b className={`font-semibold ${s.done ? "" : "text-muted-foreground"}`}>{s.label}</b>
                    {(s.date || s.note) && (
                      <small className="block text-[12.5px] text-muted-foreground">
                        {s.done && s.date ? formatDate(s.date) : ""}
                        {s.done && s.date && s.note ? " · " : ""}
                        {s.note ? `“${s.note}”` : ""}
                      </small>
                    )}
                  </li>
                ))}
              </ol>
            )}

            {c.due_date && (c.status === "confirmed" || c.status === "in_progress") && (
              <p className="text-sm mb-4">Due <b className="font-semibold">{formatDate(c.due_date)}</b></p>
            )}

            {c.message && (
              <div className="bg-white rounded-2xl px-4 py-3.5 text-sm mb-3">
                <p className={h3}>{role === "brand" ? "Your brief" : "The brief"}</p>
                <p className="whitespace-pre-line">{c.message}</p>
              </div>
            )}

            {c.deliverables.length > 0 && (
              <div className="bg-white rounded-2xl px-4 py-3.5 text-sm mb-3">
                <p className={h3}>Delivered</p>
                {c.deliverables.map((d) => (
                  <div key={d.id} className="mb-2 last:mb-0">
                    {d.notes && <p className="whitespace-pre-line">{d.notes}</p>}
                    {d.file_url && (
                      <a href={d.file_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 break-all">
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" /> Open link
                      </a>
                    )}
                    <small className="block text-xs text-muted-foreground">{formatDate(d.created_at)}</small>
                  </div>
                ))}
              </div>
            )}

            {c.review && (
              <div className="bg-white rounded-2xl px-4 py-3.5 text-sm mb-3">
                <p className={h3}>{role === "brand" ? "Your review" : "Brand's review"}</p>
                <span className="inline-flex gap-0.5 text-amber-500 align-middle mr-1.5">
                  {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`w-3.5 h-3.5 ${n <= c.review!.rating ? "fill-current" : "opacity-30"}`} />)}
                </span>
                {c.review.comment && <span>“{c.review.comment}”</span>}
                {c.review.influencer_reply && <p className="text-xs text-muted-foreground mt-1.5">Reply: {c.review.influencer_reply}</p>}
              </div>
            )}

            <CollabActions c={c} role={role} onChanged={onChanged} className="mt-5" />
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
