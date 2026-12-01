import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";

/**
 * "Claim your profile": the AI's 33.5k creators are on the platform as unclaimed profiles.
 * A creator who signs up with one of those Instagram handles gets a claim code (the database opens the claim at
 * sign-up), puts it in their Instagram bio, and the profile, with any brand requests waiting for it, becomes theirs
 * once the claim is approved. Approval is done with the service key (backend or admin), never from the browser.
 */
type Claim = { id: string; code: string; status: string; created_at: string; influencer: { instagram_handle: string | null } | null };

export function ClaimProfileCard({ userId, hasClaimedProfile }: { userId: string; hasClaimedProfile: boolean }) {
  const [claim, setClaim] = useState<Claim | null>(null);
  const [loading, setLoading] = useState(true);
  const [handle, setHandle] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("profile_claims")
      .select("id, code, status, created_at, influencer:influencers(instagram_handle)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1);
    setClaim(((data ?? [])[0] as unknown as Claim) ?? null);
    setLoading(false);
  }, [userId]);

  useEffect(() => { void load(); }, [load]);

  const start = async () => {
    if (!handle.trim()) return;
    setBusy(true);
    const { error } = await supabase.rpc("start_profile_claim", { p_handle: handle });
    setBusy(false);
    if (error) return toast.error("Could not start the claim", { description: error.message });
    toast.success("Claim started", { description: "Add the code to your Instagram bio." });
    void load();
  };

  const cancel = async () => {
    if (!claim) return;
    const { error } = await supabase.rpc("cancel_profile_claim", { p_claim_id: claim.id });
    if (error) return toast.error("Could not cancel", { description: error.message });
    void load();
  };

  if (loading) return null;
  const handleOf = claim?.influencer?.instagram_handle ? `@${claim.influencer.instagram_handle}` : "your profile";

  const pill = "inline-flex items-center gap-1.5 h-10 px-5 rounded-full text-sm font-semibold transition-colors disabled:opacity-50";

  if (claim?.status === "pending") {
    return (
      <section className="bg-white rounded-[22px] p-6">
        <p className="text-xs font-bold tracking-[0.06em] uppercase text-primary">Waiting for verification</p>
        <h2 className="font-serif font-medium text-[26px] tracking-[-0.02em] mt-1.5 mb-2">Show us that {handleOf} is yours</h2>
        <p className="text-[14.5px] text-muted-foreground leading-relaxed max-w-[620px]">
          Add this code to your Instagram bio. Once we confirm it, the profile, its AI match history and any brand requests
          waiting for you move to this account.
        </p>
        <div className="flex items-center gap-2 flex-wrap mt-4">
          <code className="px-4 h-10 inline-flex items-center rounded-xl bg-muted font-mono text-lg tracking-wider">{claim.code}</code>
          <button type="button" className={`${pill} border-[1.5px] border-foreground hover:bg-foreground hover:text-background`}
            onClick={() => { void navigator.clipboard?.writeText(claim.code); toast.success("Code copied"); }}>
            <Copy className="w-3.5 h-3.5" /> Copy
          </button>
          <button type="button" className={`${pill} ml-auto text-muted-foreground hover:text-foreground`} onClick={() => void cancel()}>
            Cancel claim
          </button>
        </div>
      </section>
    );
  }

  if (claim?.status === "approved" || hasClaimedProfile) {
    return claim?.status === "approved" ? (
      <section className="bg-white rounded-[22px] px-5 py-4 flex items-center gap-2.5 text-sm">
        <BadgeCheck className="w-5 h-5 text-[#2F6B4F]" /> {handleOf} is verified and linked to your account.
      </section>
    ) : null;
  }

  return (
    <section className="bg-white rounded-[22px] p-6">
      <h2 className="font-serif font-medium text-[26px] tracking-[-0.02em] mb-2">Already on Instagram? Claim your profile</h2>
      <p className="text-[14.5px] text-muted-foreground leading-relaxed max-w-[620px]">
        Our AI already knows over 33,000 creators. If yours is one of them, claim it to keep its AI matches and receive the
        requests brands have sent you.
      </p>
      {claim?.status === "rejected" && <p className="text-sm text-destructive mt-2">Your last claim was not approved.</p>}
      <div className="flex gap-2 flex-wrap mt-4">
        <input
          className="w-full max-w-[280px] h-10 px-3.5 rounded-xl border-[1.5px] border-border bg-background text-[14.5px] outline-none focus:border-foreground"
          placeholder="@yourhandle" value={handle} onChange={(e) => setHandle(e.target.value)} aria-label="Your Instagram handle"
        />
        <button type="button" className={`${pill} bg-foreground text-background hover:opacity-90`} disabled={busy || !handle.trim()} onClick={() => void start()}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Claim"}
        </button>
      </div>
    </section>
  );
}
