import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, ChevronLeft, ChevronRight, Loader2, Sparkles, Trophy } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import { supabase } from "@/lib/supabase";
import { useUserIds } from "@/hooks/useUserIds";
import { formatFollowers } from "@/lib/mock-data";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { BrandSidebar } from "@/components/brand/BrandSidebar";
import { BrandNavbar } from "@/components/brand/BrandNavbar";
import { useMatchJob } from "@/hooks/useMatchJob";
import { normalizeHandle, type MatchRow } from "@/lib/api";
import { RatingStars } from "@/components/RatingStars";

const AUDIENCES = ["Gen Z", "Millennials", "Parents", "Tech Enthusiasts", "Fitness Lovers", "Foodies"];
const TIERS = ["Nano", "Micro", "Macro", "Mega"];

type FormState = {
  name: string;
  brand_instagram: string;
  max_budget: string;
  target_audience: string[];
  preferred_tier: string;
  description: string;
  min_engagement: string;
  registered_only: boolean;
};

type MatchResult = {
  id: string;
  name: string;
  niche: string;
  avatar_url: string | null;
  engagement_rate: number | null; // null = creator is not in our database
  rate_per_post: number | null;
  match_score: number; // 0-100
  reason?: string;
  reasons?: string[];
  tier?: string | null;
  claimed?: boolean | null;
  rating_avg?: number | null;
  rating_count?: number;
};

const initial: FormState = {
  name: "",
  brand_instagram: "",
  max_budget: "",
  target_audience: [],
  preferred_tier: "",
  description: "",
  min_engagement: "",
  registered_only: false,
};

type InfluencerRow = {
  id: string | number;
  name: string | null;
  niche: string | null;
  avatar_url: string | null;
  engagement_rate: number | null;
  rate_per_post: number | null;
  instagram_handle?: string | null;
  is_claimed?: boolean | null;
  follower_tier?: string | null;
};

// Campaign that the running AI job belongs to (survives a page reload while the job runs).
const CAMPAIGN_KEY = "influenza.matchCampaign";
const rememberCampaign = (id: string) => {
  try { localStorage.setItem(CAMPAIGN_KEY, id); } catch { /* ignore */ }
};
const takeCampaign = (): string | null => {
  try {
    const id = localStorage.getItem(CAMPAIGN_KEY);
    localStorage.removeItem(CAMPAIGN_KEY);
    return id;
  } catch {
    return null;
  }
};

const toPercent = (score: number) => Math.round(Math.max(0, Math.min(1, Number(score) || 0)) * 10000) / 100;

const cleanName = (s: string) => String(s ?? "").trim().replace(/^@+/, "").toLowerCase();

/**
 * "platform" rows from the backend carry their Supabase influencer row. For any row without it,
 * look the creator up by Instagram handle (only those handles, never the whole 33k table).
 */
async function mapBackendRows(rows: MatchRow[]): Promise<MatchResult[]> {
  const missing = rows.filter((r) => !r.influencer).map((r) => cleanName(r.username));
  const byHandle = new Map<string, InfluencerRow>();
  if (missing.length > 0) {
    const { data } = await supabase
      .from("influencers")
      .select("id, name, niche, avatar_url, engagement_rate, rate_per_post, instagram_handle, is_claimed, follower_tier")
      .in("instagram_handle", missing);
    ((data ?? []) as InfluencerRow[]).forEach((r) => {
      if (r?.instagram_handle) byHandle.set(cleanName(r.instagram_handle), r);
    });
  }

  // star ratings of the matched creators (reputation from completed bookings)
  const ids = rows
    .map((r) => (r.influencer as InfluencerRow | undefined)?.id ?? byHandle.get(cleanName(r.username))?.id)
    .filter((x): x is string | number => x != null)
    .map(String);
  const ratings = new Map<string, { avg: number | null; count: number }>();
  if (ids.length > 0) {
    const { data } = await supabase.from("influencers").select("id, rating_avg, rating_count").in("id", ids);
    ((data ?? []) as { id: string; rating_avg: number | null; rating_count: number | null }[]).forEach((r) =>
      ratings.set(String(r.id), { avg: r.rating_avg, count: r.rating_count ?? 0 }),
    );
  }

  return rows.map((row) => {
    const inf = (row.influencer as InfluencerRow | undefined) ?? byHandle.get(cleanName(row.username));
    const rating = inf ? ratings.get(String(inf.id)) : undefined;
    return {
      rating_avg: rating?.avg ?? null,
      rating_count: rating?.count ?? 0,
      id: inf ? String(inf.id) : `ext:${row.username}`,
      name: inf?.name ?? row.username,
      niche: inf?.niche ?? row.content_category,
      avatar_url: inf?.avatar_url ?? null,
      engagement_rate: inf ? Number(inf.engagement_rate ?? 0) : null,
      rate_per_post: inf?.rate_per_post ? Number(inf.rate_per_post) : null,
      match_score: toPercent(row.match_score),
      reason: row.reasons?.[0]?.text,
      reasons: (row.reasons ?? []).map((r) => r.text).filter(Boolean),
      tier: inf?.follower_tier ?? null,
      claimed: inf ? !!inf.is_claimed : null,
    };
  });
}

function CampaignMatchInner() {
  useEffect(() => { document.title = "Campaign Match | MatchEngine"; }, []);
  const { brandId, loading: idsLoading } = useUserIds();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormState>(initial);
  const [submitting, setSubmitting] = useState(false);
  const [results, setResults] = useState<MatchResult[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null); // why no matches could be shown
  const savedId = useRef<string | null>(null);
  // The backend ranks two ways: the classifier alone (category + embedding similarity) and the full re-ranker
  // (classifier + partnership history + business signals). Both are shown so the difference can be compared.
  const [classifierResults, setClassifierResults] = useState<MatchResult[] | null>(null);
  const [mode, setMode] = useState<"reranker" | "classifier">("reranker");

  const update = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  // ?campaign=<id>: run the AI for a campaign that already exists (from My Campaigns) instead of creating a new one
  const [searchParams] = useSearchParams();
  const existingId = searchParams.get("campaign");
  useEffect(() => {
    if (!brandId || !existingId) return;
    supabase
      .from("campaigns")
      .select("name, brand_instagram, max_budget, target_audience, preferred_tier, description")
      .eq("id", existingId)
      .eq("brand_id", brandId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        setForm((f) => ({
          ...f,
          name: data.name ?? "",
          brand_instagram: data.brand_instagram || f.brand_instagram,
          max_budget: data.max_budget ? String(data.max_budget) : "",
          target_audience: Array.isArray(data.target_audience) ? data.target_audience : [],
          preferred_tier: data.preferred_tier && data.preferred_tier !== "any" ? data.preferred_tier : "",
          description: data.description ?? "",
        }));
      });
  }, [brandId, existingId]);

  useEffect(() => {
    if (brandId && !existingId) {
      supabase
        .from("profiles")
        .select("instagram_handle")
        .eq("id", brandId)
        .maybeSingle()
        .then(({ data }) => {
          if (data && data.instagram_handle) {
            update("brand_instagram", data.instagram_handle);
          }
        });
    }
  }, [brandId]);

  const toggleAudience = (a: string) =>
    update(
      "target_audience",
      form.target_audience.includes(a) ? form.target_audience.filter((x) => x !== a) : [...form.target_audience, a],
    );

  const step1Valid = form.name.trim() && normalizeHandle(form.brand_instagram);
  const hasBudget = form.max_budget.trim() !== "" && Number(form.max_budget) > 0;
  const step2Valid = true;

  const next = () => setStep((s) => Math.min(3, s + 1));

  const job = useMatchJob();
  const busy = submitting || job.status === "starting" || job.status === "running";

  // Instant fallback: the old Supabase RPC (uses the brand vector already stored in profiles).
  const runRpcFallback = async (why: string) => {
    const { data: rows, error: rpcErr } = await supabase.rpc(
      "match_influencers_for_brand",
      { p_brand_id: brandId, p_match_count: 10 },
    );

    if (rpcErr) {
      toast({ title: "Could not load matches", description: rpcErr.message, variant: "destructive" });
      setSubmitting(false);
      return;
    }

    type QuickRow = { id: string; name: string; niche: string; avatar_url: string | null; engagement_rate: number | null; rate_per_post: number | null; similarity: number };
    const matches: MatchResult[] = ((rows ?? []) as QuickRow[]).map((r) => ({
      id: String(r.id),
      name: r.name,
      niche: r.niche,
      avatar_url: r.avatar_url,
      engagement_rate: Number(r.engagement_rate ?? 0),
      rate_per_post: r.rate_per_post != null ? Number(r.rate_per_post) : null,
      match_score: toPercent(r.similarity),
    }));
    if (matches.length === 0) {
      // nothing to show: say why instead of an empty "Top 0 matches"
      setResults(null);
      setNotice(why);
    } else {
      setResults(matches);
      toast({ title: "Showing quick matches", description: why });
    }
    setSubmitting(false);
  };

  // Backend job finished: map platform creators to our database and show them.
  useEffect(() => {
    if (job.status !== "done" || !job.result) return;
    let cancelled = false;
    (async () => {
      const rows = (job.result?.classifier_reranker.platform ?? []).slice(0, 10);
      if (rows.length === 0) {
        await runRpcFallback("The matching server found no platform creators, so these are database matches.");
        return;
      }
      const [mapped, basic] = await Promise.all([
        mapBackendRows(rows),
        mapBackendRows((job.result?.classifier.platform ?? []).slice(0, 10)),
      ]);
      if (cancelled) return;
      setResults(mapped);
      setClassifierResults(basic);
      setMode("reranker");
      setSubmitting(false);

      // Save the list with the campaign so My Campaigns can show it again later.
      const campaignId = takeCampaign();
      if (campaignId) {
        const snapshot = mapped.map((m) => ({
          influencer_id: m.id.startsWith("ext:") ? null : m.id,
          username: m.name,
          match_score: m.match_score,
          reason: m.reason ?? null,
        }));
        const { error: saveErr } = await supabase
          .from("campaigns")
          .update({ match_results: snapshot, matched_at: new Date().toISOString() })
          .eq("id", campaignId);
        if (saveErr) {
          toast({ title: "Matches shown but not saved", description: saveErr.message, variant: "destructive" });
          return;
        }
      }
      toast({ title: "Campaign launched", description: "Top creator matches are ready below and saved to My Campaigns." });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.status, job.result]);

  // Backend failed or was cancelled.
  useEffect(() => {
    if (job.status === "error") {
      takeCampaign();
      void runRpcFallback(job.error ?? "The matching server is unavailable, so these are database matches.");
    } else if (job.status === "cancelled") {
      takeCampaign();
      setSubmitting(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.status]);

  const handleSubmit = async () => {
    if (busy) return;
    setSubmitting(true);
    setResults(null);
    setClassifierResults(null);
    setNotice(null);

    const maxBudget = form.max_budget.trim() ? Number(form.max_budget) : null;

    const fields = {
      name: form.name,
      brand_id: brandId,
      brand_instagram: normalizeHandle(form.brand_instagram),
      max_budget: maxBudget,
      target_audience: form.target_audience,
      preferred_tier: form.preferred_tier,
      description: form.description,
      status: "active",
    };
    // an existing campaign (from My Campaigns, or saved by an earlier try on this page) is updated, never duplicated
    const targetId = existingId ?? savedId.current;
    const { data: created, error: insertErr } = targetId
      ? await supabase.from("campaigns").update(fields).eq("id", targetId).eq("brand_id", brandId).select("id").single()
      : await supabase.from("campaigns").insert(fields).select("id").single();

    if (insertErr) {
      toast({ title: "Could not save campaign", description: insertErr.message, variant: "destructive" });
    } else if (created?.id) {
      savedId.current = String(created.id);
      rememberCampaign(String(created.id));
    }

    if (!normalizeHandle(form.brand_instagram)) {
      takeCampaign(); // no AI job will run, so do not leave this campaign id behind
      await runRpcFallback("No Instagram handle set, so these are database matches.");
      return;
    }

    // Business-aware filters go to the backend; the result arrives through the effects above.
    await job.start(form.brand_instagram, {
      max_budget: maxBudget && maxBudget > 0 ? maxBudget : null,
      tiers: form.preferred_tier ? [form.preferred_tier] : null,
      min_engagement: form.min_engagement.trim() ? Number(form.min_engagement) : null,
      registered_only: form.registered_only,
    });
  };

  const scoreColor = (s: number) =>
    s > 80 ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
      : s >= 60 ? "bg-yellow-500/20 text-yellow-300 border-yellow-500/40"
      : "bg-red-500/20 text-red-300 border-red-500/40";

  if (idsLoading) {
    return (
      <main className="min-h-screen mesh-bg flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </main>
    );
  }

  return (
    <div className="flex min-h-screen bg-background">
    <BrandSidebar />
    <main className="flex-1 flex flex-col">
    <BrandNavbar />
    <div className="flex-1 px-4 py-10 md:px-10">
      <div className="max-w-4xl mx-auto">
        <header className="mb-8 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/15 text-primary text-xs font-semibold mb-3">
            <Sparkles className="w-3.5 h-3.5" /> Campaign Match
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">Find your perfect creators</h1>
          <p className="text-muted-foreground mt-2 text-sm">Tell us about your campaign and we'll match the top influencers.</p>
        </header>

        {/* Progress */}
        <div className="tile p-5 mb-6">
          <div className="flex items-center justify-between mb-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="flex-1 flex items-center">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-colors ${
                    step >= n ? "bg-primary text-primary-foreground border-primary" : "bg-muted text-muted-foreground border-border"
                  }`}
                >
                  {step > n ? <Check className="w-4 h-4" /> : n}
                </div>
                {n < 3 && (
                  <div className={`flex-1 h-1 mx-2 rounded-full ${step > n ? "bg-primary" : "bg-muted"}`} />
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-between text-xs text-muted-foreground font-medium">
            <span>Basics</span>
            <span>Targeting</span>
            <span>Review</span>
          </div>
        </div>

        {/* Form */}
        <div className="tile p-6 md:p-8">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div key="s1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <h2 className="text-xl font-bold">Campaign Basics</h2>
                <div className="space-y-2">
                  <Label>Campaign name</Label>
                  <Input value={form.name} onChange={(e) => update("name", e.target.value)} placeholder="Summer Glow 2026" />
                </div>
                <div className="space-y-2">
                  <Label>Brand Instagram handle (prefilled from Profile)</Label>
                  <Input value={form.brand_instagram} onChange={(e) => update("brand_instagram", e.target.value)} placeholder="@yourbrand" />
                  <p className="text-xs text-muted-foreground">The AI match scrapes this account. Changing it here does not change your Profile.</p>
                </div>
                <div className="space-y-2">
                  <Label>Max budget per creator (PKR, optional)</Label>
                  <Input type="number" min={0} value={form.max_budget} onChange={(e) => update("max_budget", e.target.value)} placeholder="20000" />
                  <p className="text-xs text-muted-foreground">Only creators whose basic package fits this budget are matched.</p>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div key="s2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <h2 className="text-xl font-bold">Targeting</h2>
                <div className="space-y-2">
                  <Label>Target audience</Label>
                  <div className="flex flex-wrap gap-2">
                    {AUDIENCES.map((a) => {
                      const on = form.target_audience.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleAudience(a)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                            on
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-muted/40 text-muted-foreground border-border hover:border-primary/50"
                          }`}
                        >
                          {a}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Preferred influencer tier</Label>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                    {TIERS.map((t) => {
                      const on = form.preferred_tier === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          aria-pressed={on}
                          onClick={() => update("preferred_tier", on ? "" : t)}
                          className={`px-3 py-2 rounded-2xl text-sm font-semibold border transition-colors ${
                            on
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-muted/40 text-foreground border-border hover:border-primary/50"
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground -mt-3">
                  Nano under 10k followers · Micro 10k–100k · Macro 100k–1M · Mega 1M+
                </p>
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Minimum engagement % (optional)</Label>
                    <Input
                      type="number"
                      min={0}
                      step="0.1"
                      value={form.min_engagement}
                      onChange={(e) => update("min_engagement", e.target.value)}
                      placeholder="e.g. 3"
                    />
                    <p className="text-xs text-muted-foreground">(median likes + comments) ÷ followers. Platform median ≈ 3.1%.</p>
                  </div>
                  <div className="space-y-2">
                    <Label>Who to match</Label>
                    <button
                      type="button"
                      aria-pressed={form.registered_only}
                      onClick={() => update("registered_only", !form.registered_only)}
                      className={`w-full px-3 py-2 rounded-2xl text-sm font-semibold border text-left transition-colors ${
                        form.registered_only
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-muted/40 text-foreground border-border hover:border-primary/50"
                      }`}
                    >
                      {form.registered_only ? "Only creators on the platform (bookable now)" : "All 33.5k creators (incl. not yet on the platform)"}
                    </button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Campaign description</Label>
                  <Textarea
                    rows={5}
                    value={form.description}
                    onChange={(e) => update("description", e.target.value)}
                    placeholder="Describe your goals, deliverables, and creative direction..."
                  />
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div key="s3" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <h2 className="text-xl font-bold">Review</h2>
                <div className="bg-muted/30 rounded-2xl p-5 space-y-3 border border-border/40">
                  <SummaryRow label="Campaign" value={form.name} />
                  <SummaryRow label="Brand IG" value={form.brand_instagram} />
                  <SummaryRow label="Max budget" value={hasBudget ? `PKR ${Number(form.max_budget).toLocaleString()}` : "No limit"} />
                  <SummaryRow label="Audience" value={form.target_audience.join(", ") || "—"} />
                  <SummaryRow label="Tier" value={form.preferred_tier || "Any"} />
                  <SummaryRow label="Min engagement" value={form.min_engagement.trim() ? `${form.min_engagement}%` : "Any"} />
                  <SummaryRow label="Creators" value={form.registered_only ? "Only on the platform" : "All (incl. not yet on the platform)"} />
                  <SummaryRow label="Description" value={form.description || "—"} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Nav */}
          <div className="flex items-center justify-between mt-8">
            <Button
              variant="ghost"
              disabled={submitting}
              className="rounded-2xl"
              onClick={() => (step > 1 ? setStep(step - 1) : navigate(-1))}
            >
              <ChevronLeft className="w-4 h-4" /> Back
            </Button>
            {step < 3 ? (
              <Button
                onClick={next}
                disabled={(step === 1 && !step1Valid) || (step === 2 && !step2Valid)}
                className="rounded-2xl"
              >
                Next <ChevronRight className="w-4 h-4" />
              </Button>
            ) : (
              <Button onClick={handleSubmit} disabled={submitting} className="rounded-2xl">
                {submitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Matching...</> : <>Launch & Match <Sparkles className="w-4 h-4" /></>}
              </Button>
            )}
          </div>
        </div>

        {/* Results */}
        {busy && !results && (
          <div className="tile p-10 mt-8 flex flex-col items-center text-center">
            <Loader2 className="w-8 h-8 animate-spin text-primary mb-3" />
            <p className="text-sm font-medium">{job.stage || "Finding your top creator matches..."}</p>
            <p className="text-xs text-muted-foreground mt-1">
              First run for a brand can take a few minutes. You can leave this page and come back.
            </p>
            {(job.status === "starting" || job.status === "running") && (
              <Button variant="ghost" size="sm" className="mt-4 rounded-2xl" onClick={() => void job.cancel()}>
                Cancel
              </Button>
            )}
          </div>
        )}

        {!busy && !results && notice && (
          <div className="tile p-8 mt-8 flex flex-col items-center text-center gap-2">
            <p className="font-semibold">No matches yet</p>
            <p className="text-sm text-muted-foreground max-w-md">{notice}</p>
            <p className="text-xs text-muted-foreground max-w-md">
              The AI server sleeps when it is not used and can take a minute or two to wake up. Your campaign is saved, so
              you can try again now or later from My Campaigns.
            </p>
            <Button className="rounded-2xl mt-2" onClick={() => void handleSubmit()}>
              <Sparkles className="w-4 h-4" /> Try again
            </Button>
          </div>
        )}

        {results && (
          <section className="mt-10">
            <div className="flex items-center justify-between gap-3 flex-wrap mb-1">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-primary" />
                <h2 className="text-xl font-bold">Top {(mode === "classifier" && classifierResults ? classifierResults : results).length} matches</h2>
              </div>
              {classifierResults && classifierResults.length > 0 && (
                <div className="inline-flex rounded-2xl border border-border bg-muted/40 p-1 text-xs font-semibold">
                  <button
                    type="button"
                    aria-pressed={mode === "reranker"}
                    onClick={() => setMode("reranker")}
                    className={`px-3 py-1.5 rounded-xl transition-colors ${mode === "reranker" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    AI re-ranker (recommended)
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === "classifier"}
                    onClick={() => setMode("classifier")}
                    className={`px-3 py-1.5 rounded-xl transition-colors ${mode === "classifier" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    Classifier only
                  </button>
                </div>
              )}
            </div>
            <p className="text-xs text-muted-foreground mb-1">
              {mode === "reranker"
                ? "Re-ranker: content category and style, past brand partnerships and business fit, learned from real collaborations."
                : "Classifier only: same content category, ordered by visual and caption similarity (the baseline the re-ranker improves on)."}
            </p>
            {job.result?.business_filters && (
              <p className="text-xs text-muted-foreground mb-4">
                Ranked by the AI out of {job.result.business_filters.pool_after.toLocaleString()} creators that pass your filters
                {job.result.business_filters.pool_after !== job.result.business_filters.pool_before
                  ? ` (from ${job.result.business_filters.pool_before.toLocaleString()} in total)`
                  : ""}
                . Location is not used.
              </p>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {(mode === "classifier" && classifierResults ? classifierResults : results).map((r, i) => {
                const overBudget = hasBudget && r.rate_per_post != null && r.rate_per_post > Number(form.max_budget);
                return (
                  <motion.article
                    key={r.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.06 }}
                    className="tile p-5 flex items-center gap-4"
                  >
                    <div className="relative shrink-0">
                      {r.avatar_url ? (
                        <img src={r.avatar_url} alt={r.name} className="w-14 h-14 rounded-full object-cover" />
                      ) : (
                        <div className="w-14 h-14 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">
                          {r.name?.[0] ?? "?"}
                        </div>
                      )}
                      <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-[10px] font-bold rounded-full w-6 h-6 flex items-center justify-center border-2 border-card">
                        #{i + 1}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-bold truncate">{r.name}</h3>
                      <p className="text-xs text-muted-foreground truncate">
                        {r.niche}{r.tier ? ` · ${r.tier}` : ""}
                      </p>
                      {r.claimed === false && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold border bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30">
                          Not on the platform yet
                        </span>
                      )}
                      {!!r.rating_count && (
                        <div className="mt-1"><RatingStars avg={r.rating_avg} count={r.rating_count} size="xs" /></div>
                      )}
                      {(r.reasons?.length ? r.reasons.slice(0, 3) : r.reason ? [r.reason] : []).map((t, j) => (
                        <p key={j} className="text-[11px] text-muted-foreground mt-1 line-clamp-2">• {t}</p>
                      ))}
                      <p className="text-xs mt-1">
                        {r.engagement_rate != null && (
                          <>Engagement <span className="font-semibold text-foreground">{r.engagement_rate}%</span></>
                        )}
                        {r.rate_per_post != null && (
                          <>
                            {r.engagement_rate != null ? " · " : ""}Basic package{" "}
                            <span className="font-semibold text-foreground">PKR {formatFollowers(r.rate_per_post)}</span>
                            {r.claimed === false && <span className="text-muted-foreground"> (est.)</span>}
                          </>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${scoreColor(r.match_score)}`}>
                        {r.match_score.toFixed(2)}% match
                      </span>
                      {hasBudget && r.rate_per_post != null && (
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                            overBudget
                              ? "bg-red-500/15 text-red-300 border-red-500/30"
                              : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          }`}
                        >
                          {overBudget ? "Over Budget" : "Within Budget"}
                        </span>
                      )}
                    </div>
                  </motion.article>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
    </main>
    </div>
  );
}

const SummaryRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-4 text-sm">
    <span className="sm:w-32 shrink-0 text-muted-foreground uppercase text-[11px] tracking-wider font-semibold">{label}</span>
    <span className="font-medium break-words">{value || "—"}</span>
  </div>
);

export default function CampaignMatch() {
  return <ErrorBoundary><CampaignMatchInner /></ErrorBoundary>;
}
