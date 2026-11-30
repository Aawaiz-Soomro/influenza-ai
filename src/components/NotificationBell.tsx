import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/lib/supabase";
import { useUserIds } from "@/hooks/useUserIds";

type Item = { key: string; text: string; to: string };

const WEEK = () => new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Things that need the user's attention, worked out from their requests and bookings (no separate notification
 * table): new requests and bookings to start for creators; deliveries to approve and reviews to write for brands.
 * Refreshes every minute.
 */
export function NotificationBell({ role }: { role: "brand" | "influencer" }) {
  const navigate = useNavigate();
  const { brandId, influencerId } = useUserIds();
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const out: Item[] = [];
    const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
    if (role === "brand" && brandId) {
      const [delivered, accepted, declined, completed, reviewed] = await Promise.all([
        count(supabase.from("bookings").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("status", "delivered")),
        count(supabase.from("inquiries").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("status", "accepted").gte("responded_at", WEEK())),
        count(supabase.from("inquiries").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("status", "declined").gte("responded_at", WEEK())),
        count(supabase.from("bookings").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("status", "completed")),
        count(supabase.from("reviews").select("id", { count: "exact", head: true }).eq("brand_id", brandId)),
      ]);
      if (delivered) out.push({ key: "d", text: `${plural(delivered, "delivery is", "deliveries are")} waiting for your approval`, to: "/brand/campaigns" });
      if (completed > reviewed) out.push({ key: "r", text: `Rate ${plural(completed - reviewed, "completed collaboration", "completed collaborations")}`, to: "/brand/campaigns" });
      if (accepted) out.push({ key: "a", text: `${plural(accepted, "creator", "creators")} accepted your request this week`, to: "/brand/campaigns" });
      if (declined) out.push({ key: "x", text: `${plural(declined, "request was", "requests were")} declined this week`, to: "/brand/campaigns" });
    }
    if (role === "influencer" && influencerId) {
      const [requests, toStart, approved] = await Promise.all([
        count(supabase.from("inquiries").select("id", { count: "exact", head: true }).eq("influencer_id", influencerId).eq("status", "pending")),
        count(supabase.from("bookings").select("id", { count: "exact", head: true }).eq("influencer_id", influencerId).eq("status", "confirmed")),
        count(supabase.from("bookings").select("id", { count: "exact", head: true }).eq("influencer_id", influencerId).eq("status", "completed").gte("updated_at", WEEK())),
      ]);
      const { count: unanswered } = await supabase
        .from("reviews")
        .select("id", { count: "exact", head: true })
        .eq("influencer_id", influencerId)
        .is("influencer_reply", null);
      if (requests) out.push({ key: "q", text: `${plural(requests, "new brand request", "new brand requests")} to answer`, to: "/influencer/bookings" });
      if (toStart) out.push({ key: "s", text: `${plural(toStart, "accepted booking", "accepted bookings")} to start`, to: "/influencer/bookings" });
      if (approved) out.push({ key: "c", text: `${plural(approved, "delivery was", "deliveries were")} approved this week`, to: "/influencer/bookings" });
      if (unanswered) out.push({ key: "v", text: `${plural(unanswered, "review", "reviews")} you can reply to`, to: "/influencer/bookings" });
    }
    setItems(out);
  }, [role, brandId, influencerId]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) void load(); }}>
      <PopoverTrigger asChild>
        <button
          aria-label={items.length ? `${items.length} notifications` : "Notifications"}
          className="relative w-10 h-10 rounded-full bg-card hover:bg-muted transition-colors flex items-center justify-center border border-border"
        >
          <Bell className="w-4 h-4 text-muted-foreground" />
          {items.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
              {items.length}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2">
        <p className="px-2 py-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">Notifications</p>
        {items.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">You're all caught up.</p>
        ) : (
          <ul>
            {items.map((it) => (
              <li key={it.key}>
                <button
                  type="button"
                  onClick={() => { setOpen(false); navigate(it.to); }}
                  className="w-full text-left px-2 py-2 rounded-lg text-sm hover:bg-muted transition-colors"
                >
                  {it.text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
