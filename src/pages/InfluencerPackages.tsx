import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/lib/supabase";
import { useUserIds } from "@/hooks/useUserIds";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { InfluencerSidebar } from "@/components/influencer/InfluencerSidebar";

// The database keeps one package per tier (unique influencer_id + tier, lowercase tier names).
type Tier = "basic" | "standard" | "premium";
const TIERS: { key: Tier; label: string; hint: string }[] = [
  { key: "basic", label: "Basic", hint: "e.g. 1 Instagram post with caption" },
  { key: "standard", label: "Standard", hint: "e.g. 1 post + 3 stories" },
  { key: "premium", label: "Premium", hint: "e.g. 2 posts + reels + a performance report" },
];

type Pkg = {
  id: string;
  influencer_id: string;
  name: string | null;
  tier: Tier;
  description: string | null;
  price: number | null;
  delivery_days: number | null;
  revisions: number | null;
};

type Draft = { tier: Tier; id: string | null; name: string; description: string; price: string; delivery_days: string; revisions: string };

function InfluencerPackagesInner() {
  useEffect(() => { document.title = "Packages | Influenza"; }, []);
  const { influencerId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [pkgs, setPkgs] = useState<Pkg[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<Pkg | null>(null);

  // Only this creator's packages. Never query without the id: the table holds the packages of all 33.5k creators.
  const latest = useRef(0);
  const load = async (id: string | null) => {
    const ticket = ++latest.current;
    if (!id) { setPkgs([]); setLoading(false); return; }
    const { data, error } = await supabase.from("influencer_packages").select("*").eq("influencer_id", id);
    if (ticket !== latest.current) return;
    if (error) toast.error("Could not load packages", { description: error.message });
    else setPkgs((data ?? []) as Pkg[]);
    setLoading(false);
  };
  useEffect(() => { if (!idsLoading) void load(influencerId ?? null); }, [influencerId, idsLoading]);

  const byTier = (t: Tier) => pkgs.find((p) => p.tier === t);

  const openEditor = (t: Tier) => {
    const p = byTier(t);
    const label = TIERS.find((x) => x.key === t)!.label;
    setDraft({
      tier: t,
      id: p?.id ?? null,
      name: p?.name ?? `${label} package`,
      description: p?.description ?? "",
      price: p?.price != null ? String(p.price) : "",
      delivery_days: p?.delivery_days != null ? String(p.delivery_days) : t === "basic" ? "3" : t === "standard" ? "5" : "7",
      revisions: p?.revisions != null ? String(p.revisions) : t === "basic" ? "1" : t === "standard" ? "2" : "3",
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !influencerId) return;
    const price = Number(draft.price);
    if (!draft.name.trim()) return void toast.error("Give the package a name");
    if (!(price > 0)) return void toast.error("Add a price");
    setSaving(true);
    const fields = {
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      price: Math.round(price),
      delivery_days: Math.max(1, Math.round(Number(draft.delivery_days) || 1)),
      revisions: Math.max(0, Math.round(Number(draft.revisions) || 0)),
    };
    const { data, error } = draft.id
      ? await supabase.from("influencer_packages").update(fields).eq("id", draft.id).eq("influencer_id", influencerId).select().maybeSingle()
      : await supabase.from("influencer_packages").insert({ ...fields, tier: draft.tier, influencer_id: influencerId }).select().maybeSingle();
    setSaving(false);
    if (error || !data) {
      toast.error("Could not save the package", { description: error?.message ?? "Not allowed for this account." });
      return;
    }
    setPkgs((prev) => [...prev.filter((p) => p.tier !== draft.tier), data as Pkg]);
    toast.success(draft.id ? "Package updated" : "Package added");
    setDraft(null);
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setSaving(true);
    const { error } = await supabase.from("influencer_packages").delete().eq("id", toDelete.id);
    setSaving(false);
    if (error) {
      toast.error("Could not delete the package", {
        description: /foreign key|violates/i.test(error.message) ? "A booking uses this package. Change its price instead." : error.message,
      });
      return;
    }
    setPkgs((p) => p.filter((x) => x.id !== toDelete.id));
    toast.success("Package removed");
    setToDelete(null);
  };

  const field = "w-full px-3.5 rounded-xl border-[1.5px] border-border bg-white text-[14.5px] outline-none focus:border-foreground transition-colors";
  const label = "block text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground mb-1.5";

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <InfluencerSidebar />

      <main className="flex-1 min-w-0 px-4 py-7 sm:px-8 lg:px-14 lg:py-11">
        <div className="max-w-[1080px]">
          <h1 className="font-serif font-medium text-[36px] lg:text-[44px] leading-[1.05] tracking-[-0.03em] mb-2">Packages</h1>
          <p className="text-muted-foreground mb-8">This is the price list brands see on your profile. Every request starts from one of these.</p>

          <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-3 gap-3.5 items-stretch">
            {TIERS.map(({ key, label: tierLabel, hint }) => {
              const p = byTier(key);
              const dark = key === "standard";
              if (loading) return <Skeleton key={key} className="h-[330px] rounded-[24px]" />;
              if (!p) {
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => openEditor(key)}
                    className="rounded-[24px] border-2 border-dashed border-[#D9D1C4] p-[26px] text-left flex flex-col justify-center min-h-[240px] hover:border-foreground transition-colors"
                  >
                    <span className="text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground">{tierLabel}</span>
                    <span className="font-serif text-2xl tracking-[-0.02em] mt-1.5">+ Add a {tierLabel.toLowerCase()} package</span>
                    <span className="text-sm text-muted-foreground mt-1.5">{hint}</span>
                  </button>
                );
              }
              return (
                <article key={key} className={`rounded-[24px] p-[26px] flex flex-col ${dark ? "bg-foreground text-[#F3EEE6]" : "bg-white"}`}>
                  <span className={`text-xs font-bold tracking-[0.06em] uppercase ${dark ? "text-[#A59D90]" : "text-muted-foreground"}`}>{tierLabel}</span>
                  <h2 className="font-serif font-medium text-2xl tracking-[-0.02em] mt-1.5 mb-3.5">{p.name ?? tierLabel}</h2>
                  <p className="font-serif font-medium text-[42px] leading-none tracking-[-0.03em]">
                    <small className={`font-sans text-sm tracking-normal mr-1 ${dark ? "text-[#A59D90]" : "text-muted-foreground"}`}>PKR</small>
                    {Number(p.price ?? 0).toLocaleString()}
                  </p>
                  <p className="text-[14.5px] leading-relaxed mt-4 mb-[18px]">{p.description || <span className="opacity-60">No description yet</span>}</p>
                  <ul className={`text-sm border-t pt-3.5 mb-[22px] flex-1 space-y-2 ${dark ? "border-[#3A352F]" : "border-border"}`}>
                    <li className="flex gap-2"><span className={dark ? "text-[#8FC2A5]" : "text-[#2F6B4F]"}>✓</span>Delivered in {p.delivery_days ?? "—"} days</li>
                    <li className="flex gap-2"><span className={dark ? "text-[#8FC2A5]" : "text-[#2F6B4F]"}>✓</span>{p.revisions ?? 0} revision{p.revisions === 1 ? "" : "s"} included</li>
                  </ul>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openEditor(key)}
                      className={`flex-1 h-10 rounded-full border-[1.5px] text-sm font-semibold transition-colors ${
                        dark ? "border-[#F3EEE6] hover:bg-[#F3EEE6] hover:text-foreground" : "border-foreground hover:bg-foreground hover:text-background"
                      }`}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setToDelete(p)}
                      className={`h-10 px-3 text-[13.5px] font-semibold ${dark ? "text-[#A59D90] hover:text-white" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <p className="text-[13px] text-muted-foreground mt-[18px]">Brands booking from the AI shortlist get your Basic package unless they pick another.</p>
        </div>
      </main>

      {/* Add / edit */}
      <Dialog open={!!draft} onOpenChange={(o) => { if (!o && !saving) setDraft(null); }}>
        <DialogContent className="bg-background border-0 rounded-[24px] sm:rounded-[24px] p-7 max-w-[460px]">
          {draft && (
            <form onSubmit={save}>
              <DialogHeader className="text-left mb-4">
                <DialogTitle className="font-serif font-medium text-[26px] tracking-[-0.02em]">
                  {draft.id ? `Edit ${draft.name || "package"}` : `New ${TIERS.find((t) => t.key === draft.tier)!.label.toLowerCase()} package`}
                </DialogTitle>
                <DialogDescription>Brands see this on your profile and pick it when they send a request.</DialogDescription>
              </DialogHeader>
              <label className="block mb-3.5">
                <span className={label}>Name</span>
                <input className={`${field} h-11`} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
              </label>
              <label className="block mb-3.5">
                <span className={label}>What brands get</span>
                <textarea
                  className={`${field} h-[76px] py-3 resize-none`}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder={TIERS.find((t) => t.key === draft.tier)!.hint}
                />
              </label>
              <div className="grid grid-cols-[1.4fr_1fr_1fr] gap-2.5">
                <label className="block">
                  <span className={label}>Price (PKR)</span>
                  <input className={`${field} h-11`} type="number" min={1} value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} required />
                </label>
                <label className="block">
                  <span className={label}>Days</span>
                  <input className={`${field} h-11`} type="number" min={1} value={draft.delivery_days} onChange={(e) => setDraft({ ...draft, delivery_days: e.target.value })} />
                </label>
                <label className="block">
                  <span className={label}>Revisions</span>
                  <input className={`${field} h-11`} type="number" min={0} value={draft.revisions} onChange={(e) => setDraft({ ...draft, revisions: e.target.value })} />
                </label>
              </div>
              <div className="flex justify-end gap-2 mt-6">
                <button type="button" disabled={saving} onClick={() => setDraft(null)} className="h-11 px-5 rounded-full text-sm font-semibold text-muted-foreground hover:text-foreground">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="h-11 px-6 rounded-full bg-foreground text-background text-sm font-semibold inline-flex items-center hover:opacity-90 disabled:opacity-60">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save"}
                </button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete */}
      <Dialog open={!!toDelete} onOpenChange={(o) => { if (!o && !saving) setToDelete(null); }}>
        <DialogContent className="bg-background border-0 rounded-[24px] sm:rounded-[24px] p-7 max-w-[420px]">
          <DialogHeader className="text-left">
            <DialogTitle className="font-serif font-medium text-[26px] tracking-[-0.02em]">Delete {toDelete?.name ?? "this package"}?</DialogTitle>
            <DialogDescription>
              Brands won't be able to pick it any more. Past bookings keep their agreed price but no longer show the package name. To change a price, edit it instead.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 mt-4">
            <button type="button" disabled={saving} onClick={() => setToDelete(null)} className="h-11 px-5 rounded-full text-sm font-semibold text-muted-foreground hover:text-foreground">
              Keep it
            </button>
            <button type="button" disabled={saving} onClick={() => void confirmDelete()} className="h-11 px-6 rounded-full bg-destructive text-destructive-foreground text-sm font-semibold inline-flex items-center hover:opacity-90 disabled:opacity-60">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Delete"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function InfluencerPackages() {
  return <ErrorBoundary><InfluencerPackagesInner /></ErrorBoundary>;
}
