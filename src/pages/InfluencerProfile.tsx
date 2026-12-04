import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/lib/supabase";
import { formatFollowers, realPhoto } from "@/lib/format";
import { useUserIds } from "@/hooks/useUserIds";
import { CATEGORIES } from "@/lib/categories";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { InfluencerSidebar } from "@/components/influencer/InfluencerSidebar";

type Row = {
  id: string;
  name: string | null;
  niche: string | null;
  bio: string | null;
  avatar_url: string | null;
  follower_count: number | null;
  engagement_rate: number | null;
  post_count: number | null;
  instagram_handle: string | null;
  twitter_handle: string | null;
  rating_avg: number | null;
  rating_count: number | null;
  created_at: string | null;
  follower_tier: string | null;
};
type Pkg = { id: string; name: string | null; tier: string | null; description: string | null; price: number | null; delivery_days: number | null };
type Review = { id: string; rating: number; comment: string | null; influencer_reply: string | null; brand_name: string | null; booking_title: string | null; created_at: string };

type Form = { name: string; niche: string; bio: string; instagram_handle: string; twitter_handle: string; follower_count: string; engagement_rate: string; avatar_url: string | null };

const handleOf = (s: string) => s.trim().replace(/^https?:\/\/(www\.)?(instagram|x|twitter)\.com\//i, "").replace(/^@+/, "").replace(/[/?#].*$/, "");


const categoryLabel = (niche: string | null) => CATEGORIES.find((c) => c.key === (niche ?? "").toLowerCase())?.label ?? (niche || null);

/**
 * Followers and engagement feed the AI ranking, so creators can't change them when they came from the Instagram dataset.
 * A dataset profile already has numbers and was imported (it has a post count, or it was created by the dataset import,
 * which finished on 30 Nov 2026). Creators who signed up fresh still enter their own numbers.
 */
const DATASET_IMPORT_END = "2026-12-01T00:00:00Z";
export const statsFromDataset = (r: Pick<Row, "follower_count" | "post_count" | "created_at"> | null) =>
  !!r && (r.follower_count ?? 0) > 0 && (r.post_count != null || (!!r.created_at && r.created_at < DATASET_IMPORT_END));

function InfluencerProfileInner({ startEditing = false }: { startEditing?: boolean }) {
  useEffect(() => { document.title = "Profile | Influenza"; }, []);
  const navigate = useNavigate();
  const { authId, influencerId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<Row | null>(null);
  const [pkgs, setPkgs] = useState<Pkg[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [editing, setEditing] = useState(startEditing);
  const [broken, setBroken] = useState(false);

  const load = useCallback(async () => {
    if (!influencerId) { setLoading(false); return; }
    const [rowRes, pkgRes, revRes] = await Promise.all([
      supabase.from("influencers")
        .select("id, name, niche, bio, avatar_url, follower_count, engagement_rate, post_count, instagram_handle, twitter_handle, rating_avg, rating_count, follower_tier, created_at")
        .eq("id", influencerId).maybeSingle(),
      supabase.from("influencer_packages").select("id, name, tier, description, price, delivery_days").eq("influencer_id", influencerId).order("price", { ascending: true }),
      supabase.rpc("influencer_reviews", { p_influencer_id: influencerId, p_limit: 3 }),
    ]);
    setMe((rowRes.data as Row) ?? null);
    setPkgs((pkgRes.data as Pkg[]) ?? []);
    setReviews((revRes.data as Review[]) ?? []);
    setBroken(false);
    setLoading(false);
  }, [influencerId]);

  useEffect(() => { if (!idsLoading) void load(); }, [idsLoading, load]);

  const closeEditor = () => {
    setEditing(false);
    if (startEditing) navigate("/influencer/profile", { replace: true }); // came in through /influencer/profile/edit
  };

  const handle = me?.instagram_handle || me?.name || "";
  const cat = categoryLabel(me?.niche ?? null);
  const rating = me?.rating_count ? Number(me.rating_avg ?? 0).toFixed(1) : null;
  const h2 = "flex justify-between items-baseline text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground mb-3";

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <InfluencerSidebar />

      <main className="flex-1 min-w-0 px-4 py-6 sm:px-8 lg:px-14 lg:py-10">
        <div className="max-w-[1000px]">
          {loading || idsLoading ? (
            <div className="space-y-6">
              <div className="flex items-center gap-9"><Skeleton className="w-[120px] h-[120px] lg:w-[200px] lg:h-[200px] rounded-full" /><Skeleton className="h-16 flex-1 rounded-xl" /></div>
              <Skeleton className="h-24 rounded-[22px]" />
            </div>
          ) : !me ? (
            <div className="bg-white rounded-[22px] px-6 py-14 text-center">
              <p className="font-serif text-2xl">Set up your profile</p>
              <p className="text-sm text-muted-foreground mt-1.5">Add your photo, Instagram and numbers so brands and the AI can find you.</p>
              <button onClick={() => setEditing(true)} className="inline-flex items-center h-11 px-6 rounded-full bg-foreground text-background text-sm font-semibold mt-5 hover:opacity-90">
                Create profile
              </button>
            </div>
          ) : (
            <>
              {/* Header */}
              <section className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[200px_minmax(0,1fr)] gap-5 lg:gap-9 items-center mb-8">
                {realPhoto(me.avatar_url) && !broken ? (
                  <img src={realPhoto(me.avatar_url)!} alt="" onError={() => setBroken(true)} className="w-[120px] h-[120px] lg:w-[200px] lg:h-[200px] rounded-full object-cover bg-muted" />
                ) : (
                  <span className="w-[120px] h-[120px] lg:w-[200px] lg:h-[200px] rounded-full bg-muted flex items-center justify-center font-serif text-5xl text-muted-foreground">
                    {handle[0]?.toUpperCase() ?? "?"}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold tracking-[0.06em] uppercase text-primary">
                    {[cat, me.follower_tier ? `${me.follower_tier} creator` : null].filter(Boolean).join(" · ") || "Creator"}
                  </p>
                  <h1 className="font-serif font-medium text-[38px] lg:text-[56px] leading-none tracking-[-0.03em] mt-2 mb-3 break-words">@{handle}</h1>
                  <p className={`text-[17px] leading-relaxed max-w-[540px] whitespace-pre-line ${me.bio ? "" : "text-muted-foreground"}`}>
                    {me.bio || "No bio yet. Add a line or two so brands know what you make."}
                  </p>
                  <div className="flex flex-wrap gap-2 mt-[18px]">
                    <button onClick={() => setEditing(true)} className="h-11 px-5 rounded-full bg-foreground text-background text-sm font-semibold hover:opacity-90">
                      Edit profile
                    </button>
                    {me.instagram_handle && (
                      <a href={`https://instagram.com/${me.instagram_handle}`} target="_blank" rel="noreferrer"
                        className="inline-flex items-center h-11 px-5 rounded-full border-[1.5px] border-foreground text-sm font-semibold hover:bg-foreground hover:text-background transition-colors">
                        Instagram ↗
                      </a>
                    )}
                    {me.twitter_handle && (
                      <a href={`https://x.com/${me.twitter_handle}`} target="_blank" rel="noreferrer"
                        className="inline-flex items-center h-11 px-5 rounded-full border-[1.5px] border-foreground text-sm font-semibold hover:bg-foreground hover:text-background transition-colors">
                        X ↗
                      </a>
                    )}
                  </div>
                </div>
              </section>

              {/* Numbers */}
              <section className="grid grid-cols-2 md:grid-cols-4 bg-white rounded-[22px] mb-8 overflow-hidden">
                {([
                  [me.follower_count != null ? formatFollowers(me.follower_count) : "—", "followers"],
                  [me.engagement_rate != null ? `${Number(me.engagement_rate)}%` : "—", "engagement"],
                  [me.post_count != null ? me.post_count.toLocaleString() : "—", "posts"],
                  [rating ? `★ ${rating}` : "—", rating ? `${me.rating_count} review${me.rating_count === 1 ? "" : "s"}` : "no reviews yet"],
                ] as const).map(([v, l], i) => (
                  <div key={l} className={`px-[22px] py-5 border-border ${i % 2 ? "border-l" : ""} ${i === 2 ? "md:border-l" : ""} ${i > 1 ? "max-md:border-t" : ""}`}>
                    <b className="block font-serif font-medium text-[30px] tracking-[-0.02em]">{v}</b>
                    <span className="text-[12.5px] text-muted-foreground">{l}</span>
                  </div>
                ))}
              </section>

              <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-[22px] items-start">
                <section>
                  <h2 className={h2}>Packages <Link to="/influencer/packages" className="normal-case tracking-normal text-sm text-foreground hover:text-primary">Edit</Link></h2>
                  <div className="bg-white rounded-[22px] px-[22px] py-1.5">
                    {pkgs.length === 0 ? (
                      <p className="py-5 text-sm text-muted-foreground">No packages yet. <Link to="/influencer/packages" className="font-semibold text-foreground underline underline-offset-2">Add your prices</Link>.</p>
                    ) : pkgs.map((p) => (
                      <div key={p.id} className="flex justify-between gap-3 py-3.5 border-b border-border last:border-b-0 text-[14.5px]">
                        <span className="min-w-0">
                          {p.name ?? p.tier}
                          <small className="block text-[12.5px] text-muted-foreground">
                            {[p.description, p.delivery_days != null ? `${p.delivery_days} days` : null].filter(Boolean).join(" · ")}
                          </small>
                        </span>
                        <b className="font-semibold whitespace-nowrap">PKR {Number(p.price ?? 0).toLocaleString()}</b>
                      </div>
                    ))}
                  </div>
                </section>
                <section>
                  <h2 className={h2}>Reviews</h2>
                  <div className="bg-white rounded-[22px] px-[22px] py-1.5">
                    {reviews.length === 0 ? (
                      <p className="py-5 text-sm text-muted-foreground">Reviews from brands appear here after a completed booking.</p>
                    ) : reviews.map((r) => (
                      <div key={r.id} className="py-5 border-b border-border last:border-b-0">
                        <span className="text-[#D4A017] tracking-[2px]" aria-label={`${r.rating} out of 5`}>
                          {"★".repeat(r.rating)}<span className="opacity-30">{"★".repeat(5 - r.rating)}</span>
                        </span>
                        {r.comment && <p className="font-serif text-[21px] leading-[1.35] tracking-[-0.01em] mt-1 mb-2">“{r.comment}”</p>}
                        <small className="text-[13px] text-muted-foreground">{[r.brand_name, r.booking_title].filter(Boolean).join(" · ")}</small>
                        {r.influencer_reply && (
                          <p className="text-[13.5px] mt-2.5 pl-3 border-l-2 border-border text-muted-foreground">
                            <b className="font-semibold text-foreground">Your reply:</b> {r.influencer_reply}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </>
          )}
        </div>
      </main>

      <AnimatePresence>
        {editing && !idsLoading && !loading && (
          <EditPanel
            key="edit"
            row={me}
            authId={authId}
            onClose={closeEditor}
            onSaved={() => { closeEditor(); void load(); }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function EditPanel({ row, authId, onClose, onSaved }: { row: Row | null; authId: string | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<Form>({
    name: row?.name ?? "",
    niche: (row?.niche ?? "").toLowerCase(),
    bio: row?.bio ?? "",
    instagram_handle: row?.instagram_handle ? `@${row.instagram_handle}` : "",
    twitter_handle: row?.twitter_handle ? `@${row.twitter_handle}` : "",
    follower_count: row?.follower_count != null ? String(row.follower_count) : "",
    engagement_rate: row?.engagement_rate != null ? String(row.engagement_rate) : "",
    avatar_url: row?.avatar_url ?? null,
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const locked = statsFromDataset(row);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !saving) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const upload = async (file: File) => {
    if (!authId) return void toast.error("Not signed in");
    if (!file.type.startsWith("image/")) return void toast.error("Choose an image file");
    setUploading(true);
    const path = `${authId}/${Date.now()}_${file.name.replace(/[^\w.-]/g, "_")}`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
    setUploading(false);
    if (error) return void toast.error("Upload failed", { description: error.message });
    set("avatar_url", supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authId) return void toast.error("Not signed in");
    const ig = handleOf(form.instagram_handle);
    if (!ig) return void toast.error("Add your Instagram handle");
    setSaving(true);
    const payload = {
      name: form.name.trim() || ig,
      niche: form.niche || null,
      bio: form.bio.trim() || null,
      instagram_handle: ig,
      twitter_handle: handleOf(form.twitter_handle) || null,
      // dataset numbers are never sent, so they can't be changed from here
      ...(locked ? {} : {
        follower_count: form.follower_count.trim() ? Math.max(0, Math.round(Number(form.follower_count))) : null,
        engagement_rate: form.engagement_rate.trim() ? Number(form.engagement_rate) : null,
      }),
      avatar_url: form.avatar_url,
    };
    const { error } = row
      ? await supabase.from("influencers").update(payload).eq("id", row.id)
      : await supabase.from("influencers").insert({ ...payload, user_id: authId });
    setSaving(false);
    if (error) return void toast.error("Could not save", { description: error.message });
    toast.success("Profile saved");
    onSaved();
  };

  const field = "w-full px-3.5 rounded-xl border-[1.5px] border-border bg-white text-[14.5px] outline-none focus:border-foreground transition-colors";
  const label = "block text-[13px] font-semibold mb-1.5";

  return (
    <>
      <motion.div key="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-black/15" onClick={() => !saving && onClose()} />
      <motion.aside
        key="panel"
        role="dialog"
        aria-modal="true"
        aria-label="Edit profile"
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "tween", duration: 0.25, ease: "easeOut" }}
        className="fixed top-0 right-0 bottom-0 z-50 w-full sm:w-[440px] bg-background shadow-[-30px_0_60px_-30px_rgba(0,0,0,0.3)] overflow-y-auto p-6 sm:p-7"
      >
        <button aria-label="Close" onClick={onClose} className="absolute right-5 top-5 inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
          Close <X className="w-4 h-4" />
        </button>
        <form onSubmit={save}>
          <h2 className="font-serif font-medium text-[28px] tracking-[-0.02em] mt-5 mb-5">{row ? "Edit profile" : "Create your profile"}</h2>

          <div className="flex items-center gap-3.5 mb-5">
            {realPhoto(form.avatar_url) ? (
              <img src={realPhoto(form.avatar_url)!} alt="" className="w-14 h-14 rounded-full object-cover bg-muted" />
            ) : (
              <span className="w-14 h-14 rounded-full bg-muted flex items-center justify-center font-bold text-muted-foreground">
                {(form.instagram_handle || form.name).replace("@", "")[0]?.toUpperCase() ?? "?"}
              </span>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
            <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()}
              className="h-[38px] px-4 rounded-full border-[1.5px] border-foreground text-[13.5px] font-semibold inline-flex items-center gap-2 hover:bg-foreground hover:text-background transition-colors disabled:opacity-50">
              {uploading ? <><Loader2 className="w-4 h-4 animate-spin" /> Uploading</> : "Change photo"}
            </button>
          </div>

          <label className="block mb-3.5"><span className={label}>Display name</span>
            <input className={`${field} h-11`} value={form.name} onChange={(e) => set("name", e.target.value)} /></label>
          <label className="block mb-3.5"><span className={label}>Bio</span>
            <textarea className={`${field} h-24 py-3 resize-none`} value={form.bio} onChange={(e) => set("bio", e.target.value)} placeholder="What you make and who follows you." /></label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block mb-3.5"><span className={label}>Category</span>
              <select className={`${field} h-11`} value={form.niche} onChange={(e) => set("niche", e.target.value)}>
                <option value="">Choose…</option>
                {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select></label>
            <label className="block mb-3.5"><span className={label}>Instagram</span>
              <input className={`${field} h-11`} value={form.instagram_handle} onChange={(e) => set("instagram_handle", e.target.value)} placeholder="@handle" /></label>
            <label className="block mb-3.5"><span className={label}>Followers</span>
              <input className={`${field} h-11 ${locked ? "bg-muted text-muted-foreground cursor-not-allowed" : ""}`} type="number" min={0}
                readOnly={locked} aria-readonly={locked} value={form.follower_count} onChange={(e) => set("follower_count", e.target.value)} /></label>
            <label className="block mb-3.5"><span className={label}>Engagement (%)</span>
              <input className={`${field} h-11 ${locked ? "bg-muted text-muted-foreground cursor-not-allowed" : ""}`} type="number" min={0} step="0.01"
                readOnly={locked} aria-readonly={locked} value={form.engagement_rate} onChange={(e) => set("engagement_rate", e.target.value)} /></label>
          </div>
          {locked && (
            <p className="text-[12.5px] text-muted-foreground -mt-1.5 mb-3.5 leading-relaxed">
              Followers and engagement come from your Instagram data and are what the AI ranks you on, so they can't be edited here.
            </p>
          )}
          <label className="block mb-5"><span className={label}>X / Twitter <span className="font-medium text-muted-foreground">· optional</span></span>
            <input className={`${field} h-11`} value={form.twitter_handle} onChange={(e) => set("twitter_handle", e.target.value)} placeholder="@handle" /></label>

          <button type="submit" disabled={saving || uploading}
            className="w-full h-11 rounded-full bg-foreground text-background text-sm font-semibold inline-flex items-center justify-center hover:opacity-90 disabled:opacity-60">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save"}
          </button>
        </form>
      </motion.aside>
    </>
  );
}

export default function InfluencerProfile({ startEditing = false }: { startEditing?: boolean }) {
  return <ErrorBoundary><InfluencerProfileInner startEditing={startEditing} /></ErrorBoundary>;
}
