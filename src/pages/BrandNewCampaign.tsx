import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useUserIds } from "@/hooks/useUserIds";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { BrandSidebar } from "@/components/brand/BrandSidebar";

// same values the AI matching page uses, so a campaign opens there with its choices ticked
const AUDIENCES = ["Gen Z", "Millennials", "Parents", "Tech Enthusiasts", "Fitness Lovers", "Foodies"];
const TIERS = ["Nano", "Micro", "Macro", "Mega"];

const cleanHandle = (s: string) => s.trim().replace(/^@+/, "");

function BrandNewCampaignInner() {
  useEffect(() => { document.title = "New campaign | Influenza"; }, []);
  const navigate = useNavigate();
  const { brandId } = useUserIds();

  const [name, setName] = useState("");
  // the Instagram saved on the brand's profile; matching always uses it (null = loading, "" = none saved)
  const [instagram, setInstagram] = useState<string | null>(null);
  const [budget, setBudget] = useState("");
  const [tier, setTier] = useState<string | null>(null);
  const [audience, setAudience] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState<"match" | "save" | null>(null);

  // start with the brand's Instagram from their profile
  useEffect(() => {
    if (!brandId) return;
    supabase.from("profiles").select("instagram_handle").eq("id", brandId).maybeSingle()
      .then(({ data }) => setInstagram(cleanHandle(data?.instagram_handle ?? "")));
  }, [brandId]);

  const toggleAudience = (a: string) => setAudience((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  const create = async (then: "match" | "save") => {
    if (!brandId) { toast.error("Please sign in as a brand first"); return; }
    if (!name.trim()) { toast.error("Give the campaign a name"); return; }
    setSaving(then);
    const { data, error } = await supabase
      .from("campaigns")
      .insert({
        brand_id: brandId,
        name: name.trim(),
        brand_instagram: cleanHandle(instagram ?? "") || null,
        description: description.trim() || null,
        max_budget: Number(budget) > 0 ? Math.round(Number(budget)) : null,
        target_audience: audience,
        preferred_tier: tier,
        status: "active",
      })
      .select("id")
      .single();
    setSaving(null);
    if (error || !data) {
      toast.error("Could not create the campaign", { description: error?.message });
      return;
    }
    if (then === "match") {
      navigate(`/campaign-match?campaign=${data.id}&run=1`);
    } else {
      toast.success("Campaign saved", { description: "Run AI matching for it from Campaigns when you're ready." });
      navigate("/brand/campaigns");
    }
  };

  const section = "bg-white rounded-[22px] p-5 sm:p-6 mb-3.5";
  const h2 = "text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground mb-4";
  const label = "block text-[13.5px] font-semibold mb-1.5";
  const hint = "font-medium text-muted-foreground";
  const field = "w-full px-3.5 rounded-xl border-[1.5px] border-border bg-background text-[14.5px] outline-none focus:border-foreground transition-colors";
  const chip = (on: boolean) =>
    `h-9 px-4 rounded-full border-[1.5px] text-[13.5px] font-semibold transition-colors ${
      on ? "bg-foreground border-foreground text-background" : "bg-white border-border text-muted-foreground hover:text-foreground"
    }`;

  const handle = cleanHandle(instagram ?? "");
  const facts: [string, string][] = [
    ["Instagram", handle ? `@${handle}` : "—"],
    ["Budget", Number(budget) > 0 ? `PKR ${Math.round(Number(budget)).toLocaleString()}` : "No limit"],
    ["Size", tier ?? "Any"],
    ["Audience", audience.length ? audience.join(", ") : "Any"],
  ];

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <BrandSidebar />

      <main className="flex-1 min-w-0 px-4 py-7 sm:px-8 lg:px-14 lg:py-11">
        <div className="max-w-[1120px] grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_340px] gap-8 lg:gap-10 items-start">
          <form onSubmit={(e) => { e.preventDefault(); void create("match"); }}>
            <Link to="/brand/campaigns" className="text-sm font-semibold text-muted-foreground hover:text-foreground">← Campaigns</Link>
            <h1 className="font-serif font-medium text-[36px] lg:text-[44px] leading-[1.05] tracking-[-0.03em] mt-2.5 mb-1.5">New campaign</h1>
            <p className="text-muted-foreground mb-7">Tell us what you're launching. The AI uses this to find creators.</p>

            <section className={section}>
              <h2 className={h2}>The basics</h2>
              <label className="block mb-4">
                <span className={label}>Campaign name</span>
                <input className={`${field} h-[46px]`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Winter Repair launch" autoFocus required />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className={label}>Your Instagram <span className={hint}>· the AI reads it</span></span>
                  {instagram === "" ? (
                    <span className="block text-[13px] rounded-xl bg-primary/10 px-3.5 py-3 leading-snug">
                      Not set yet. <Link to="/brand/profile" className="font-semibold underline underline-offset-2">Add it in your profile</Link>
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <input className={`${field} h-[46px] bg-muted text-muted-foreground cursor-not-allowed`} readOnly aria-readonly
                        value={instagram ? `@${instagram}` : "Loading…"} />
                      <Link to="/brand/profile" className="shrink-0 text-[12.5px] font-semibold underline underline-offset-2 text-muted-foreground hover:text-foreground">Change</Link>
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className={label}>Budget per creator <span className={hint}>· PKR</span></span>
                  <input className={`${field} h-[46px]`} type="number" min={0} value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="No limit" />
                </label>
              </div>
            </section>

            <section className={section}>
              <h2 className={h2}>Who you want</h2>
              <p className={label}>Creator size</p>
              <div className="flex flex-wrap gap-1.5 mb-4" role="radiogroup" aria-label="Creator size">
                {TIERS.map((t) => (
                  <button key={t} type="button" role="radio" aria-checked={tier === t} onClick={() => setTier(tier === t ? null : t)} className={chip(tier === t)}>{t}</button>
                ))}
              </div>
              <p className={label}>Audience</p>
              <div className="flex flex-wrap gap-1.5">
                {AUDIENCES.map((a) => (
                  <button key={a} type="button" aria-pressed={audience.includes(a)} onClick={() => toggleAudience(a)} className={chip(audience.includes(a))}>{a}</button>
                ))}
              </div>
            </section>

            <section className={section}>
              <h2 className={h2}>The brief</h2>
              <label className="block">
                <span className={label}>What should creators make? <span className={hint}>· optional</span></span>
                <textarea
                  className={`${field} h-[110px] py-3 resize-none`}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. One reel showing the product in a night routine, plus 2 stories."
                />
              </label>
            </section>
          </form>

          {/* Live summary */}
          <aside className="lg:sticky lg:top-7 bg-foreground text-[#F3EEE6] rounded-[24px] p-6 sm:p-[26px]">
            <p className="text-xs font-bold tracking-[0.06em] uppercase text-[#A59D90]">Your brief</p>
            <h3 className="font-serif font-medium text-[28px] leading-[1.15] tracking-[-0.02em] text-white mt-2 mb-5 break-words">
              {name.trim() || "Untitled campaign"}
            </h3>
            <dl className="grid grid-cols-[90px_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-sm mb-6">
              {facts.map(([k, v]) => (
                <div key={k} className="contents"><dt className="text-[#A59D90]">{k}</dt><dd className="break-words">{v}</dd></div>
              ))}
            </dl>
            <button
              type="button"
              disabled={!!saving || !name.trim() || !handle}
              onClick={() => void create("match")}
              className="w-full h-11 rounded-full bg-primary text-primary-foreground font-semibold text-[14.5px] inline-flex items-center justify-center hover:opacity-90 disabled:opacity-50"
            >
              {saving === "match" ? <Loader2 className="w-4 h-4 animate-spin" /> : "Create and find creators"}
            </button>
            <button
              type="button"
              disabled={!!saving || !name.trim()}
              onClick={() => void create("save")}
              className="w-full h-11 mt-2 rounded-full border-[1.5px] border-[#4A443D] font-semibold text-[14.5px] inline-flex items-center justify-center hover:border-[#F3EEE6] disabled:opacity-50"
            >
              {saving === "save" ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save for later"}
            </button>
            <p className="text-[12.5px] text-[#A59D90] mt-3.5 leading-relaxed">
              {!name.trim()
                ? "Give the campaign a name to continue."
                : !handle
                  ? "Add your brand's Instagram in your profile so the AI can read your style. You can still save it for later."
                  : "The first match for a new brand can take up to 15 minutes; after that it takes seconds. You can leave this page and come back."}
            </p>
          </aside>
        </div>
      </main>
    </div>
  );
}

export default function BrandNewCampaign() {
  return <ErrorBoundary><BrandNewCampaignInner /></ErrorBoundary>;
}
