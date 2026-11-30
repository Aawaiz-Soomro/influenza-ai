import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Copy, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

  if (claim?.status === "pending") {
    return (
      <section className="bg-card rounded-3xl border border-orange-500/30 p-6 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-orange-300" />
          <h2 className="font-bold text-lg text-foreground">Verify that {handleOf} is yours</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          This Instagram account is already on the platform. Add this code to your Instagram bio so we can confirm it is
          yours. Once confirmed, the profile, its AI match history and any brand requests waiting for you move to this account.
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <code className="px-4 py-2 rounded-xl bg-muted text-foreground font-mono text-lg tracking-wider">{claim.code}</code>
          <Button
            variant="outline"
            size="sm"
            className="rounded-xl"
            onClick={() => { void navigator.clipboard?.writeText(claim.code); toast.success("Code copied"); }}
          >
            <Copy className="w-3.5 h-3.5" /> Copy
          </Button>
          <Button variant="ghost" size="sm" className="rounded-xl ml-auto" onClick={() => void cancel()}>
            Cancel claim
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Status: waiting for verification.</p>
      </section>
    );
  }

  if (claim?.status === "approved" || hasClaimedProfile) {
    return claim?.status === "approved" ? (
      <section className="bg-card rounded-3xl border border-emerald-500/30 p-4 flex items-center gap-2 text-sm">
        <BadgeCheck className="w-5 h-5 text-emerald-300" /> {handleOf} is verified and linked to your account.
      </section>
    ) : null;
  }

  return (
    <section className="bg-card rounded-3xl border border-border p-6 space-y-3">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-primary" />
        <h2 className="font-bold text-lg text-foreground">Already on Instagram? Claim your profile</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Our AI already knows over 33,000 creators. If yours is one of them, claim it to keep its AI matches and receive the
        requests brands have sent you.
      </p>
      {claim?.status === "rejected" && <p className="text-xs text-red-300">Your last claim was not approved.</p>}
      <div className="flex gap-2 flex-wrap">
        <Input className="max-w-xs" placeholder="@yourhandle" value={handle} onChange={(e) => setHandle(e.target.value)} />
        <Button className="rounded-xl" disabled={busy || !handle.trim()} onClick={() => void start()}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Claim"}
        </Button>
      </div>
    </section>
  );
}
