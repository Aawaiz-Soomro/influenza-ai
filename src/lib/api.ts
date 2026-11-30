/**
 * Client for the Influenza FastAPI backend (Hugging Face Space).
 *
 * Routes (from the backend's /openapi.json):
 *   POST /api/generate-brand-vector      old brand-vector job (writes to Supabase)
 *   POST /api/v2/match                   start a match job  -> { job_id }
 *   GET  /api/v2/jobs/{job_id}           job status / result
 *   POST /api/v2/jobs/{job_id}/cancel    cancel a job
 *   GET  /api/v2/health                  health ping (also wakes a sleeping Space)
 */

const RAW_BASE = import.meta.env.VITE_API_BASE_URL as string | undefined;

export const API_BASE = (RAW_BASE && RAW_BASE.trim() ? RAW_BASE.trim() : "http://localhost:8000").replace(/\/+$/, "");

export class ApiError extends Error {
  status: number; // 0 = network error or timeout (no HTTP response)
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/* ------------------------------------------------------------------ */
/* Types (shape taken from the backend's /demo page)                   */
/* ------------------------------------------------------------------ */

export interface MatchReason {
  text: string;
}

/** The Supabase influencer row the backend attaches to each "platform" result. */
export interface PlatformInfluencer {
  id: string;
  name: string | null;
  niche: string | null;
  avatar_url: string | null;
  engagement_rate: number | null;
  rate_per_post: number | null;
  instagram_handle: string | null;
  user_id: string | null;
  is_claimed: boolean | null;
  follower_tier: string | null;
  follower_count: number | null;
}

export interface MatchRow {
  username: string; // Instagram handle, NOT a Supabase id
  content_category: string;
  followers: number;
  match_score: number; // 0..1, the creator's percentile among all 33.5k (1 = best)
  reasons?: MatchReason[];
  influencer?: PlatformInfluencer; // only on "platform" rows
}

/** Business-aware filters (location is not in the data, so it is not a filter). */
export interface MatchFilters {
  max_budget?: number | null;      // basic package price must fit (PKR)
  tiers?: string[] | null;         // Nano <10k, Micro 10k-100k, Macro 100k-1M, Mega 1M+
  min_engagement?: number | null;  // engagement % = (median likes + comments) / followers
  registered_only?: boolean;       // only creators who signed up (bookable right away)
}

export interface RankedLists {
  platform?: MatchRow[]; // creators that exist on our platform
  gallery?: MatchRow[]; // the full ~33.5k dataset
}

export interface MatchResult {
  brand: { username: string; posts_analysed: number };
  classifier: RankedLists & { brand_category: string; brand_category_confidence: number };
  classifier_reranker: RankedLists & { model: string; seeds_used: string[] };
  platform_influencers_ranked?: number;
  business_filters?: { pool_before: number; pool_after: number } & Record<string, unknown>;
}

export interface JobStatus {
  /** "done" | "error" | "cancelled", anything else means still running */
  status: string;
  stage?: string;
  error?: string;
  result?: MatchResult;
}

/* ------------------------------------------------------------------ */
/* Low-level request                                                   */
/* ------------------------------------------------------------------ */

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function readError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    const detail = body?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) return detail.map((d) => d?.msg).filter(Boolean).join("; ");
  } catch {
    /* ignore, fall through */
  }
  return `Request failed (${res.status})`;
}

interface RequestOptions {
  method?: "GET" | "POST";
  body?: unknown;
  timeoutMs?: number;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 30_000);
  const hasBody = opts.body !== undefined;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? "GET",
      // No custom headers on GET, so the browser skips the CORS preflight.
      headers: hasBody ? { "Content-Type": "application/json" } : undefined,
      body: hasBody ? JSON.stringify(opts.body) : undefined,
      cache: "no-store",
      signal: ctrl.signal,
    });
  } catch {
    throw new ApiError(
      ctrl.signal.aborted ? "The matching server took too long to respond." : "Could not reach the matching server.",
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) throw new ApiError(await readError(res), res.status);

  const text = await res.text();
  return (text ? JSON.parse(text) : {}) as T;
}

/* ------------------------------------------------------------------ */
/* Wake-up (free HF Spaces sleep when idle; first call can be slow)     */
/* ------------------------------------------------------------------ */

export async function checkHealth(attempts = 5, delayMs = 5000): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    try {
      await request("/api/v2/health", { timeoutMs: 15_000 });
      return true;
    } catch {
      if (i < attempts - 1) await sleep(delayMs);
    }
  }
  return false;
}

let awakeUntil = 0;

async function ensureAwake(): Promise<void> {
  if (Date.now() < awakeUntil) return;
  if (await checkHealth()) awakeUntil = Date.now() + 5 * 60_000;
  // If still down, the real request below reports the error.
}

/* ------------------------------------------------------------------ */
/* Endpoints                                                           */
/* ------------------------------------------------------------------ */

export const normalizeHandle = (h: string) => h.trim().replace(/^@+/, "");

export interface StartMatchInput extends MatchFilters {
  instagram_username: string;
  brand_id?: string | null;
  k?: number;
  refresh?: boolean;
}

export async function startMatch(input: StartMatchInput): Promise<{ job_id: string }> {
  await ensureAwake();
  const res = await request<{ job_id?: string }>("/api/v2/match", {
    method: "POST",
    body: { k: 10, ...input, instagram_username: normalizeHandle(input.instagram_username) },
  });
  if (!res.job_id) throw new ApiError("The matching server did not return a job id.", 500);
  return { job_id: res.job_id };
}

export function getJob(jobId: string): Promise<JobStatus> {
  return request<JobStatus>(`/api/v2/jobs/${encodeURIComponent(jobId)}`, { timeoutMs: 15_000 });
}

export async function cancelJob(jobId: string): Promise<void> {
  try {
    await request(`/api/v2/jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST", timeoutMs: 15_000 });
  } catch {
    /* best effort */
  }
}

export async function generateBrandVector(brandId: string, instagramUsername: string): Promise<void> {
  await ensureAwake();
  await request("/api/generate-brand-vector", {
    method: "POST",
    body: { brand_id: brandId, instagram_username: normalizeHandle(instagramUsername) },
  });
}
