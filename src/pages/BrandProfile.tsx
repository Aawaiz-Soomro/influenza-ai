import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/lib/supabase";
import { useUserIds } from "@/hooks/useUserIds";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { BrandSidebar } from "@/components/brand/BrandSidebar";

type Form = {
  company_name: string;
  full_name: string;
  industry: string;
  description: string;
  website: string;
  budget_range: string;
  instagram_handle: string;
};

const empty: Form = { company_name: "", full_name: "", industry: "", description: "", website: "", budget_range: "", instagram_handle: "" };

/** "@zara", "zara" or "https://instagram.com/zara/" -> "zara" */
const cleanHandle = (s: string) =>
  s.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@+/, "").replace(/[/?#].*$/, "");

function BrandProfileInner() {
  useEffect(() => { document.title = "Profile | Influenza"; }, []);
  const { authId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Form>(empty);
  const [saved, setSaved] = useState<Form>(empty);
  const [stats, setStats] = useState<{ campaigns: number; completed: number; joined: string | null }>({ campaigns: 0, completed: 0, joined: null });

  const update = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (idsLoading) return;
    (async () => {
      if (!authId) { setLoading(false); return; }
      const [profileRes, campaignsRes, completedRes] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", authId).maybeSingle(),
        supabase.from("campaigns").select("id", { count: "exact", head: true }).eq("brand_id", authId),
        supabase.from("bookings").select("id", { count: "exact", head: true }).eq("brand_id", authId).eq("status", "completed"),
      ]);
      const row = (profileRes.data ?? {}) as Record<string, unknown>;
      const str = (k: string) => ((row[k] as string | null) ?? "").toString();
      const loaded: Form = {
        company_name: str("company_name"),
        full_name: str("full_name"),
        industry: str("industry"),
        description: str("description"),
        website: str("website"),
        budget_range: str("budget_range"),
        instagram_handle: cleanHandle(str("instagram_handle")) ? `@${cleanHandle(str("instagram_handle"))}` : "",
      };
      setForm(loaded);
      setSaved(loaded);
      setStats({ campaigns: campaignsRes.count ?? 0, completed: completedRes.count ?? 0, joined: (row.created_at as string) ?? null });
      setLoading(false);
    })();
  }, [idsLoading, authId]);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authId) { toast.error("Not signed in"); return; }
    if (!form.company_name.trim()) { toast.error("Add your company name"); return; }
    setSaving(true);
    const next: Form = {
      company_name: form.company_name.trim(),
      full_name: form.full_name.trim(),
      industry: form.industry.trim(),
      description: form.description.trim(),
      website: form.website.trim(),
      budget_range: form.budget_range.trim(),
      instagram_handle: cleanHandle(form.instagram_handle),
    };
    const { error } = await supabase.from("profiles").update(next).eq("id", authId);
    setSaving(false);
    if (error) { toast.error("Could not save profile", { description: error.message }); return; }
    const shown = { ...next, instagram_handle: next.instagram_handle ? `@${next.instagram_handle}` : "" };
    setForm(shown);
    setSaved(shown);
    toast.success("Profile saved", {
      description: next.instagram_handle ? "Your Instagram is filled in on every new campaign." : undefined,
    });
  };

  const name = form.company_name.trim() || "Your company";
  const joined = stats.joined ? new Date(stats.joined).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "—";
  const hasIg = !!cleanHandle(form.instagram_handle);

  const label = "block text-[13.5px] font-semibold mb-1.5";
  const hint = "font-medium text-muted-foreground";
  const field = "w-full px-3.5 rounded-xl border-[1.5px] border-border bg-white text-[14.5px] outline-none focus:border-foreground transition-colors";

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <BrandSidebar />

      <main className="flex-1 min-w-0 px-4 py-7 sm:px-8 lg:px-14 lg:py-11">
        <div className="max-w-[1120px] grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[360px_minmax(0,1fr)] gap-8 lg:gap-10 items-start">
          {/* How creators see you */}
          <div className="lg:sticky lg:top-7 order-2 lg:order-1">
            <p className="text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground">How creators see you</p>
            <div className="bg-white rounded-[24px] overflow-hidden mt-3">
              <div className="h-[110px] bg-[linear-gradient(120deg,#E9D6C8,#F3E5D7_60%,#E2EADF)]" />
              <div className="px-6 pb-6">
                <div className="w-[76px] h-[76px] -mt-[38px] rounded-[22px] border-4 border-white bg-foreground text-background font-serif text-[34px] flex items-center justify-center">
                  {name[0]?.toUpperCase()}
                </div>
                <h2 className="font-serif font-medium text-[28px] leading-[1.15] tracking-[-0.03em] mt-3.5 break-words">{name}</h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  {[form.industry.trim(), hasIg ? `@${cleanHandle(form.instagram_handle)}` : null].filter(Boolean).join(" · ") || "Industry not set"}
                </p>
                <p className={`text-[14.5px] leading-relaxed my-3.5 whitespace-pre-line ${form.description.trim() ? "" : "text-muted-foreground"}`}>
                  {form.description.trim() || "Add a line about your brand so creators know who you are."}
                </p>
                <div className="flex gap-6 border-t border-border pt-4">
                  {([[loading ? "…" : String(stats.campaigns), "campaigns"], [loading ? "…" : String(stats.completed), "completed"], [loading ? "…" : joined, "joined"]] as const).map(([v, l]) => (
                    <div key={l}>
                      <b className="block font-serif font-medium text-[22px] tracking-[-0.02em]">{v}</b>
                      <span className="text-xs text-muted-foreground">{l}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <p className="text-[12.5px] text-muted-foreground mt-3 leading-relaxed">Shown to a creator when you send them a request.</p>
          </div>

          {/* Form */}
          <form onSubmit={handleSave} className="order-1 lg:order-2">
            <h1 className="font-serif font-medium text-[34px] lg:text-[40px] leading-[1.05] tracking-[-0.03em] mb-6">Your profile</h1>

            {loading ? (
              <div className="space-y-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[70px] rounded-xl" />)}</div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3.5">
                  <label className="block mb-4">
                    <span className={label}>Company name</span>
                    <input className={`${field} h-[46px]`} value={form.company_name} onChange={(e) => update("company_name", e.target.value)} required />
                  </label>
                  <label className="block mb-4">
                    <span className={label}>Industry</span>
                    <input className={`${field} h-[46px]`} value={form.industry} onChange={(e) => update("industry", e.target.value)} placeholder="e.g. Beauty & Skincare" />
                  </label>
                </div>

                <label className="block mb-4">
                  <span className={label}>About <span className={hint}>· one or two lines</span></span>
                  <textarea
                    className={`${field} h-[100px] py-3 resize-none`}
                    value={form.description}
                    onChange={(e) => update("description", e.target.value)}
                    placeholder="What you make and who it's for."
                  />
                </label>

                <div className={`rounded-[18px] px-[18px] py-4 mb-[18px] ${hasIg ? "bg-white" : "bg-primary/10"}`}>
                  <label className="block">
                    <span className={label}>Instagram <span className={hint}>· the AI reads it to find creators</span></span>
                    <input className={`${field} h-[46px]`} value={form.instagram_handle} onChange={(e) => update("instagram_handle", e.target.value)} placeholder="@yourbrand" />
                  </label>
                  <p className={`text-[12.5px] mt-2 font-semibold ${hasIg ? "text-muted-foreground font-medium" : "text-primary"}`}>
                    {hasIg ? "Filled in on every new campaign." : "Add it and every new campaign can start matching straight away."}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3.5">
                  <label className="block mb-4">
                    <span className={label}>Website <span className={hint}>· optional</span></span>
                    <input className={`${field} h-[46px]`} value={form.website} onChange={(e) => update("website", e.target.value)} placeholder="https://" />
                  </label>
                  <label className="block mb-4">
                    <span className={label}>Usual budget per creator <span className={hint}>· PKR</span></span>
                    <input className={`${field} h-[46px]`} value={form.budget_range} onChange={(e) => update("budget_range", e.target.value)} placeholder="e.g. 25k – 100k" />
                  </label>
                </div>

                <label className="block mb-6">
                  <span className={label}>Contact name</span>
                  <input className={`${field} h-[46px]`} value={form.full_name} onChange={(e) => update("full_name", e.target.value)} placeholder="Who creators will talk to" />
                </label>

                <div className="flex items-center gap-4">
                  <button
                    type="submit"
                    disabled={saving || !dirty}
                    className="h-11 px-6 rounded-full bg-foreground text-background text-[14.5px] font-semibold inline-flex items-center justify-center hover:opacity-90 disabled:opacity-40"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save profile"}
                  </button>
                  {dirty && !saving && (
                    <button type="button" onClick={() => setForm(saved)} className="text-sm font-semibold text-muted-foreground hover:text-foreground">
                      Undo changes
                    </button>
                  )}
                </div>
              </>
            )}
          </form>
        </div>
      </main>
    </div>
  );
}

export default function BrandProfile() {
  return <ErrorBoundary><BrandProfileInner /></ErrorBoundary>;
}
