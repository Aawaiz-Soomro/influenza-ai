import { useState, useEffect, useRef } from "react";
import { Check, Loader2 } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "@/components/ui/use-toast";
import { supabase } from "@/lib/supabase";
import { ranksOf, realPhoto } from "@/lib/format";
import { useUserIds } from "@/hooks/useUserIds";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { BrandSidebar } from "@/components/brand/BrandSidebar";
import { InfluencerProfileModal } from "@/components/dashboard/InfluencerProfileModal";
import { useMatchJob } from "@/hooks/useMatchJob";
import { explainMatch, normalizeHandle, type MatchRow } from "@/lib/api";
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
  match_score: number; // 0-100: AI rows = percentile among all creators; quick-match rows = similarity
  rank?: number; // exact place among all 33.5k creators, from the AI server
  similarity?: boolean; // quick database matches (AI server down): match_score is a similarity, not a rank
  reason?: string;
  reasons?: string[];
  explanation?: string; // LLM-written explanation (from the facts in `reasons`)
  username?: string; // Instagram handle, as the backend knows the creator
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

/** Baseline reason in one line. The backend's first reason repeats the brand's own confidence on every row,
 *  so this keeps the parts that differ per creator: how sure the classifier is about them, and how close
 *  their photos and captions are to the brand's. */
const baselineWhy = (r: { niche?: string | null; reasons?: string[]; reason?: string }): string | undefined => {
  const all = (r.reasons ?? []).join(" ");
  const conf = /influencer (\d+)%/.exec(all)?.[1];
  const sim = /similarity(?: to your brand)?:? (-?[\d.]+)/.exec(all)?.[1];
  if (!conf && !sim) return r.reasons?.[0] ?? r.reason;
  const simText = sim ? `content similarity ${Math.round(Number(sim) * 100)}%` : null;
  if (/Outside your category/i.test(all)) return ["Outside your category", simText].filter(Boolean).join(" · ");
  return [
    r.niche ? `Same category as your brand (${r.niche})` : "Same category as your brand",
    conf ? `classifier ${conf}% sure` : null,
    simText,
  ].filter(Boolean).join(" · ");
};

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
      avatar_url: realPhoto(inf?.avatar_url),
      engagement_rate: inf ? Number(inf.engagement_rate ?? 0) : null,
      rate_per_post: inf?.rate_per_post ? Number(inf.rate_per_post) : null,
      match_score: toPercent(row.match_score),
      rank: row.rank ?? undefined,
      reason: row.llm_explanation ?? row.reasons?.[0]?.text,
      reasons: (row.reasons ?? []).map((r) => r.text).filter(Boolean),
      explanation: row.llm_explanation,
      username: row.username,
      tier: inf?.follower_tier ?? null,
      claimed: inf ? !!inf.is_claimed : null,
    };
  });
}

function CampaignMatchInner() {
  useEffect(() => { document.title = "AI matching | Influenza"; }, []);
  const { brandId, loading: idsLoading } = useUserIds();
  const [form, setForm] = useState<FormState>(initial);
  const [submitting, setSubmitting] = useState(false);
  const [results, setResults] = useState<MatchResult[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null); // why no matches could be shown
  const savedId = useRef<string | null>(null);
  // The backend ranks two ways: the classifier alone (category + embedding similarity) and the full re-ranker
  // (classifier + partnership history + business signals). Both are shown so the difference can be compared.
  const [classifierResults, setClassifierResults] = useState<MatchResult[] | null>(null);
  const [mode, setMode] = useState<"reranker" | "classifier">("reranker");
  // Option B: explanations asked for on click, by creator id (when they weren't written right after ranking)
  const [explained, setExplained] = useState<Record<string, string>>({});
  const [explaining, setExplaining] = useState<string | null>(null);
  const explainOne = async (r: MatchResult) => {
    const jobId = job.result?.job_id;
    if (!jobId || !r.username) return;
    setExplaining(r.id);
    try {
      const res = await explainMatch(jobId, r.username);
      setExplained((m) => ({ ...m, [r.id]: res.text }));
    } catch (e) {
      // results expired or the server is busy: show the model's own reasons instead
      setExplained((m) => ({ ...m, [r.id]: (r.reasons ?? []).slice(0, 3).join(" ") || r.reason || "" }));
      toast({ title: "Showing the model's reasons", description: e instanceof Error ? e.message : undefined });
    } finally {
      setExplaining(null);
    }
  };

  const update = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  // ?campaign=<id>: open a campaign that already exists (from Home or Campaigns): fill the brief, show its
  // last saved shortlist, and re-run the AI for it instead of creating a new one.
  const [searchParams, setSearchParams] = useSearchParams();
  const existingId = searchParams.get("campaign");
  // ?run=1 (from "Create and find creators" on the New campaign page): start matching once the brief is loaded
  const autoRun = searchParams.get("run") === "1";
  const [briefLoaded, setBriefLoaded] = useState(false);
  const autoRan = useRef(false);
  const [savedAt, setSavedAt] = useState<string | null>(null); // results on screen are the saved ones from this time
  useEffect(() => {
    if (!brandId || !existingId) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("campaigns")
        .select("name, brand_instagram, max_budget, target_audience, preferred_tier, description, match_results, matched_at")
        .eq("id", existingId)
        .eq("brand_id", brandId)
        .maybeSingle();
      if (!data || cancelled) return;
      setForm((f) => ({
        ...f,
        name: data.name ?? "",
        brand_instagram: f.brand_instagram, // always the profile's Instagram, never the one saved with the campaign
        max_budget: data.max_budget ? String(data.max_budget) : "",
        target_audience: Array.isArray(data.target_audience) ? data.target_audience : [],
        preferred_tier: data.preferred_tier && data.preferred_tier !== "any" ? data.preferred_tier : "",
        description: data.description ?? "",
      }));
      setBriefLoaded(true);

      type Saved = { influencer_id: string | null; username: string; match_score: number; rank?: number | null; reason: string | null };
      const saved = (Array.isArray(data.match_results) ? data.match_results : []) as Saved[];
      if (saved.length === 0 || autoRun) return; // a fresh run is starting: don't show the old shortlist over it
      const ids = saved.map((m) => m.influencer_id).filter((x): x is string => !!x);
      const { data: rows } = ids.length
        ? await supabase
            .from("influencers")
            .select("id, name, niche, avatar_url, engagement_rate, rate_per_post, is_claimed, follower_tier, rating_avg, rating_count")
            .in("id", ids)
        : { data: [] };
      if (cancelled) return;
      type Row = InfluencerRow & { rating_avg: number | null; rating_count: number | null };
      const byId = new Map(((rows ?? []) as Row[]).map((r) => [String(r.id), r]));
      setResults((current) =>
        current ??
        saved.map((m) => {
          const inf = m.influencer_id ? byId.get(m.influencer_id) : undefined;
          return {
            id: inf ? String(inf.id) : `ext:${m.username}`,
            name: inf?.name ?? m.username,
            niche: inf?.niche ?? "",
            avatar_url: realPhoto(inf?.avatar_url),
            engagement_rate: inf ? Number(inf.engagement_rate ?? 0) : null,
            rate_per_post: inf?.rate_per_post ? Number(inf.rate_per_post) : null,
            match_score: Number(m.match_score) || 0,
            rank: m.rank ?? undefined,
            reason: m.reason ?? undefined,
            tier: inf?.follower_tier ?? null,
            claimed: inf ? !!inf.is_claimed : null,
            rating_avg: inf?.rating_avg ?? null,
            rating_count: inf?.rating_count ?? 0,
          };
        }),
      );
      setSavedAt(data.matched_at ?? null);
    })();
    return () => { cancelled = true; };
  }, [brandId, existingId]);

  // Matching always uses the Instagram saved on the brand's profile (the server enforces the same rule).
  const [profileIg, setProfileIg] = useState<string | null>(null); // null = loading, "" = none saved
  useEffect(() => {
    if (!brandId) return;
    supabase
      .from("profiles")
      .select("instagram_handle")
      .eq("id", brandId)
      .maybeSingle()
      .then(({ data }) => {
        const h = normalizeHandle(data?.instagram_handle ?? "");
        setProfileIg(h);
        update("brand_instagram", h);
      });
  }, [brandId]);

  const toggleAudience = (a: string) =>
    update(
      "target_audience",
      form.target_audience.includes(a) ? form.target_audience.filter((x) => x !== a) : [...form.target_audience, a],
    );

  const step1Valid = form.name.trim() && normalizeHandle(form.brand_instagram);
  const hasBudget = form.max_budget.trim() !== "" && Number(form.max_budget) > 0;
  const [openId, setOpenId] = useState<string | null>(null);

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
      avatar_url: realPhoto(r.avatar_url),
      engagement_rate: Number(r.engagement_rate ?? 0),
      rate_per_post: r.rate_per_post != null ? Number(r.rate_per_post) : null,
      match_score: toPercent(r.similarity),
      similarity: true,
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
          rank: m.rank ?? null,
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
      toast({ title: "Campaign launched", description: "Your shortlist is ready and saved to Campaigns." });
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
      // "no posts could be scraped" = the server was up but couldn't read this Instagram account
      const unreadable = /scrap|no posts/i.test(job.error ?? "");
      const h = normalizeHandle(form.brand_instagram);
      void runRpcFallback(
        unreadable
          ? `We couldn't read @${h}'s Instagram posts. Check that it's a public account with posts, or try another handle.`
          : job.error ?? "The matching server is unavailable, so these are database matches.",
      );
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
    setSavedAt(null);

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

  useEffect(() => {
    if (!autoRun || !briefLoaded || autoRan.current) return;
    autoRan.current = true;
    const next = new URLSearchParams(searchParams);
    next.delete("run");
    setSearchParams(next, { replace: true }); // a reload should not start another run
    void handleSubmit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, briefLoaded]);

  // Which of the three progress steps the backend is on ("waiting in queue" / "loading models" -> 0, ...).
  // The backend reports "scraping Instagram", then "embedding posts 12/50" while the AI reads each photo.
  const stageIndex = /rank|done/i.test(job.stage) ? 2 : /scrap|embed|post/i.test(job.stage) ? 1 : 0;
  const handle = normalizeHandle(form.brand_instagram);
  const postProgress = /(\d+)\s*\/\s*(\d+)/.exec(job.stage);
  const steps = [
    "Getting the AI ready",
    `Reading @${handle || "your brand"}'s Instagram${postProgress ? ` (analysing posts ${postProgress[1]}/${postProgress[2]})` : ""}`,
    "Ranking 33,546 creators",
  ];
  const shown = mode === "classifier" && classifierResults ? classifierResults : results;

  if (idsLoading) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </main>
    );
  }

  const field = "w-full h-11 rounded-xl border-[1.5px] border-border bg-background px-3.5 text-[14.5px] outline-none focus:border-foreground transition-colors";
  const chip = (on: boolean) =>
    `h-[34px] px-3.5 rounded-full border-[1.5px] text-[13px] font-semibold transition-colors ${
      on ? "bg-foreground border-foreground text-background" : "bg-white border-border text-muted-foreground hover:text-foreground"
    }`;
  const lbl = "block text-[12.5px] font-bold mb-[7px]";
  const panel = "bg-white rounded-[22px] min-h-[460px] flex flex-col items-center justify-center text-center p-10 text-muted-foreground";
  const faces = ["1534528741775-53994a69daeb", "1507003211169-0a1dd7228f2d", "1616639943825-e0fbad20a3d3", "1500648767791-00dcc994a43e", "1544005313-94ddf0286df2"];

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <BrandSidebar />
      <main className="flex-1 min-w-0 px-4 py-7 lg:px-11 lg:py-10 grid gap-8 xl:grid-cols-[340px_minmax(0,1fr)] items-start">
        {/* Brief */}
        <form
          onSubmit={(e) => { e.preventDefault(); void handleSubmit(); }}
          className="bg-white rounded-[22px] p-6 xl:sticky xl:top-6"
        >
          <h1 className="font-serif font-medium text-[30px] leading-[1.1] tracking-[-0.03em] mb-5">
            {existingId ? "Re-run matching" : "New match"}
          </h1>

          <div className="mb-4">
            <label className={lbl} htmlFor="m-name">Campaign</label>
            <input id="m-name" className={field} required value={form.name} onChange={(e) => update("name", e.target.value)} placeholder="Summer Glow 2026" />
          </div>
          <div className="mb-4">
            <label className={lbl} htmlFor="m-ig">Your Instagram</label>
            {profileIg === "" ? (
              <p className="text-[13px] rounded-xl bg-primary/10 px-3.5 py-3">
                Add your brand's Instagram to your profile first. The AI reads it to understand your style.{" "}
                <Link to="/brand/profile" className="font-semibold underline underline-offset-2">Go to profile</Link>
              </p>
            ) : (
              <div className="flex items-center gap-2">
                <input id="m-ig" className={`${field} bg-muted text-muted-foreground cursor-not-allowed`} readOnly aria-readonly
                  value={profileIg ? `@${profileIg}` : "Loading…"} />
                <Link to="/brand/profile" className="shrink-0 text-[12.5px] font-semibold underline underline-offset-2 text-muted-foreground hover:text-foreground">Change</Link>
              </div>
            )}
          </div>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <div>
              <label className={lbl} htmlFor="m-budget">Budget / creator</label>
              <input id="m-budget" className={field} type="number" min={0} value={form.max_budget} onChange={(e) => update("max_budget", e.target.value)} placeholder="PKR" />
            </div>
            <div>
              <label className={lbl} htmlFor="m-eng">Min. engagement</label>
              <input id="m-eng" className={field} type="number" min={0} step="0.1" value={form.min_engagement} onChange={(e) => update("min_engagement", e.target.value)} placeholder="%" />
            </div>
          </div>
          <div className="mb-4">
            <span className={lbl}>Creator size</span>
            <div className="flex flex-wrap gap-1.5">
              {TIERS.map((t) => (
                <button key={t} type="button" aria-pressed={form.preferred_tier === t}
                  onClick={() => update("preferred_tier", form.preferred_tier === t ? "" : t)} className={chip(form.preferred_tier === t)}>
                  {t}
                </button>
              ))}
            </div>
            <p className="text-[11.5px] text-muted-foreground mt-1.5">Nano &lt;10k · Micro 10k–100k · Macro 100k–1M · Mega 1M+</p>
          </div>
          <div className="mb-4">
            <span className={lbl}>Audience</span>
            <div className="flex flex-wrap gap-1.5">
              {AUDIENCES.map((a) => (
                <button key={a} type="button" aria-pressed={form.target_audience.includes(a)} onClick={() => toggleAudience(a)} className={chip(form.target_audience.includes(a))}>
                  {a}
                </button>
              ))}
            </div>
          </div>
          <div className="mb-4">
            <label className={lbl} htmlFor="m-notes">Notes <span className="font-medium text-muted-foreground">(optional)</span></label>
            <textarea id="m-notes" rows={2} className={`${field} h-auto py-2.5 resize-none`} value={form.description}
              onChange={(e) => update("description", e.target.value)} placeholder="Goals, deliverables, creative direction" />
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={form.registered_only}
            onClick={() => update("registered_only", !form.registered_only)}
            className="w-full flex items-center justify-between text-[13.5px] font-semibold py-1"
          >
            Only creators on Influenza
            <span className={`relative w-10 h-6 rounded-full transition-colors ${form.registered_only ? "bg-foreground" : "bg-border"}`}>
              <span className={`absolute top-[3px] w-[18px] h-[18px] rounded-full bg-white transition-all ${form.registered_only ? "right-[3px]" : "left-[3px]"}`} />
            </span>
          </button>
          <button
            type="submit"
            disabled={busy || !step1Valid}
            className="w-full h-12 mt-4 rounded-full bg-primary text-primary-foreground font-semibold text-[15px] hover:bg-foreground active:scale-[0.98] transition-all disabled:opacity-50 disabled:pointer-events-none"
          >
            {busy ? "Finding creators…" : results ? "Run again" : "Find creators"}
          </button>
        </form>

        {/* Results side */}
        <section className={`min-w-0 ${results ? "order-first xl:order-none" : ""}`}>
          {busy && !results ? (
            <div className={panel}>
              <h3 className="font-serif font-medium text-[26px] text-foreground tracking-[-0.02em]">Finding your creators…</h3>
              <p className="mt-1">The first match for a new brand reads its Instagram and can take up to 15 minutes. After that it takes seconds.</p>
              <ul className="mt-6 grid gap-3 text-left">
                {steps.map((label, i) => {
                  const state = job.status === "starting" ? (i === 0 ? "now" : "") : i < stageIndex ? "done" : i === stageIndex ? "now" : "";
                  return (
                    <li key={i} className={`flex items-center gap-3 text-[14.5px] ${state ? "text-foreground" : ""} ${state === "now" ? "font-semibold" : ""}`}>
                      {state === "done" ? (
                        <span className="w-[22px] h-[22px] rounded-full bg-[#2F6B4F] text-white flex items-center justify-center"><Check className="w-3.5 h-3.5" /></span>
                      ) : state === "now" ? (
                        <span className="w-[22px] h-[22px] rounded-full border-2 border-primary border-t-transparent animate-spin" />
                      ) : (
                        <span className="w-[22px] h-[22px] rounded-full border-2 border-border" />
                      )}
                      {label}
                    </li>
                  );
                })}
              </ul>
              {/queue/i.test(job.stage) && <p className="text-xs mt-4">{job.stage}</p>}
              {(job.status === "starting" || job.status === "running") && (
                <button type="button" onClick={() => void job.cancel()} className="mt-6 text-sm font-semibold underline underline-offset-4 hover:text-foreground">
                  Cancel
                </button>
              )}
            </div>
          ) : !results && notice ? (
            <div className={panel}>
              <h3 className="font-serif font-medium text-[26px] text-foreground tracking-[-0.02em]">No matches yet</h3>
              <p className="mt-2 max-w-md">{notice}</p>
              <p className="text-xs mt-2 max-w-md">
                {/couldn't read/.test(notice)
                  ? "Your campaign is saved. Change the Instagram handle on the left, then try again."
                  : "The AI server sleeps when nobody uses it and can take a minute or two to wake up. Your campaign is saved, so you can try again now or later."}
              </p>
              <button type="button" onClick={() => void handleSubmit()}
                className="mt-5 h-11 px-6 rounded-full bg-foreground text-background font-semibold text-sm hover:bg-primary transition-colors">
                Try again
              </button>
            </div>
          ) : !results ? (
            <div className={panel}>
              <div className="flex">
                {faces.map((id, i) => (
                  <img key={id} src={`https://images.unsplash.com/photo-${id}?w=104&h=104&fit=crop&q=70&auto=format`} alt=""
                    className={`w-[52px] h-[52px] rounded-full object-cover border-[2.5px] border-white ${i ? "-ml-2.5" : ""}`} />
                ))}
              </div>
              <h3 className="font-serif font-medium text-[26px] text-foreground tracking-[-0.02em] mt-5 mb-1.5">Your shortlist appears here.</h3>
              <p>Fill in the brief and press Find creators.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-1.5">
                <h2 className="font-serif font-medium text-[32px] leading-[1.1] tracking-[-0.03em]">
                  {shown?.length ?? 0} match{shown?.length === 1 ? "" : "es"}
                </h2>
                {classifierResults && classifierResults.length > 0 && (
                  <div className="inline-flex self-start bg-muted rounded-full p-1" role="group" aria-label="Ranking method">
                    {(["reranker", "classifier"] as const).map((m) => (
                      <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
                        className={`h-8 px-3.5 rounded-full text-[13px] font-semibold transition-all ${
                          mode === m ? "bg-white text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]" : "text-muted-foreground"
                        }`}>
                        {m === "reranker" ? "AI re-ranker" : "Baseline"}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-muted-foreground text-sm mb-5">
                {savedAt
                  ? `Saved shortlist from ${new Date(savedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}. Press Run again for a fresh ranking.`
                  : mode === "reranker"
                  ? "Content style, past brand partnerships and business fit, learned from real collaborations."
                  : "Baseline: same content category, ordered by visual and caption similarity only."}
                {job.result?.business_filters &&
                  ` Ranked from ${job.result.business_filters.pool_after.toLocaleString()} creators that pass your filters.`}
              </p>

              <div className="space-y-2.5">
                {(shown ?? []).map((r, i, list) => {
                  const rank = r.similarity ? 0 : r.rank ?? ranksOf(list.map((x) => x.match_score))[i];
                  const inDb = !r.id.startsWith("ext:");
                  const overBudget = hasBudget && r.rate_per_post != null && r.rate_per_post > Number(form.max_budget);
                  const why = mode === "classifier" ? baselineWhy(r) : explained[r.id] ?? r.explanation ?? r.reasons?.[0] ?? r.reason;
                  const canExplain = mode === "reranker" && !r.explanation && !explained[r.id] && !!job.result?.job_id && !!r.username;
                  return (
                    <article key={r.id} className="bg-white rounded-[18px] px-4 sm:px-5 py-4 grid grid-cols-[44px_minmax(0,1fr)] sm:grid-cols-[52px_minmax(0,1fr)_auto] gap-3 sm:gap-4 items-center">
                      {r.avatar_url ? (
                        <img src={r.avatar_url} alt="" className="w-11 h-11 sm:w-[52px] sm:h-[52px] rounded-full object-cover bg-muted"
                          onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
                      ) : (
                        <span className="w-11 h-11 sm:w-[52px] sm:h-[52px] rounded-full bg-muted flex items-center justify-center font-bold text-muted-foreground">
                          {r.name?.[0]?.toUpperCase() ?? "?"}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <b className="font-semibold truncate">@{r.name}</b>
                          {!!r.rating_count && <RatingStars avg={r.rating_avg} count={r.rating_count} size="xs" />}
                        </div>
                        <p className="text-[13px] text-muted-foreground mt-0.5">
                          <span className="capitalize">{r.niche}</span>
                          {r.tier ? ` · ${r.tier}` : ""}
                          {r.engagement_rate != null ? ` · ${r.engagement_rate}% eng.` : ""}
                          {r.rate_per_post != null && (
                            <>
                              {" · "}
                              <span className={overBudget ? "text-red-600 font-semibold" : ""}>
                                PKR {r.rate_per_post.toLocaleString()}{r.claimed === false ? " (est.)" : ""}{overBudget ? " · over budget" : ""}
                              </span>
                            </>
                          )}
                        </p>
                        {why && <p className={`text-[12.5px] text-muted-foreground mt-1.5 leading-snug ${explained[r.id] || r.explanation ? "" : "line-clamp-2"}`}>{why}</p>}
                        {canExplain && (
                          <button type="button" onClick={() => explainOne(r)} disabled={explaining === r.id}
                            className="mt-1 text-[12.5px] font-semibold text-primary hover:underline disabled:opacity-60 inline-flex items-center gap-1">
                            {explaining === r.id && <Loader2 className="w-3 h-3 animate-spin" />}
                            {explaining === r.id ? "Explaining…" : "Explain this match"}
                          </button>
                        )}
                      </div>
                      <div className="col-span-2 sm:col-span-1 flex sm:flex-col items-center sm:items-end justify-between gap-2">
                        <span className="sm:text-right">
                          <b className="font-serif font-medium text-2xl tracking-[-0.02em] sm:block mr-1.5">{r.similarity ? `${Math.round(r.match_score)}%` : `#${rank.toLocaleString()}`}</b>
                          <small className="text-xs text-muted-foreground">{r.similarity ? "similarity" : "of 33.5k creators"}</small>
                        </span>
                        {inDb && (
                          <button type="button" onClick={() => setOpenId(r.id)}
                            className="h-[34px] px-3.5 rounded-full border-[1.5px] border-foreground text-[13px] font-semibold hover:bg-foreground hover:text-background transition-colors">
                            {r.claimed === false ? "View profile" : "Send inquiry"}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </main>

      {openId && <InfluencerProfileModal influencerId={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

export default function CampaignMatch() {
  return <ErrorBoundary><CampaignMatchInner /></ErrorBoundary>;
}
