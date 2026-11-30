import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";
import { formatPKR, type PackageInfo } from "@/lib/bookings";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  influencerId: string;
  influencerName: string;
  /** When sent from AI match results, the campaign that produced the match. */
  campaign?: { id: string | null; name: string } | null;
}

type CampaignOption = { id: string; name: string | null };

const TIER_ORDER: Record<string, number> = { basic: 0, standard: 1, premium: 2 };

export const InquiryFormDialog = ({ open, onOpenChange, influencerId, influencerName, campaign }: Props) => {
  const [campaignName, setCampaignName] = useState("");
  const [campaignId, setCampaignId] = useState<string>("");
  const [message, setMessage] = useState("");
  const [budget, setBudget] = useState("");
  const [timeline, setTimeline] = useState("");
  const [packageId, setPackageId] = useState<string>("");
  const [packages, setPackages] = useState<PackageInfo[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCampaignName(campaign?.name ?? "");
    setCampaignId(campaign?.id ?? "");
    setMessage("");
    setBudget("");
    setTimeline("");
    setPackageId("");
    let cancelled = false;
    (async () => {
      const [{ data: pkgs }, { data: sessionData }] = await Promise.all([
        influencerId
          ? supabase.from("influencer_packages").select("id, tier, name, price, delivery_days, revisions").eq("influencer_id", influencerId)
          : Promise.resolve({ data: [] as PackageInfo[] }),
        supabase.auth.getSession(),
      ]);
      const uid = sessionData.session?.user.id;
      const { data: camps } = uid
        ? await supabase.from("campaigns").select("id, name").eq("brand_id", uid).order("created_at", { ascending: false }).limit(20)
        : { data: [] as CampaignOption[] };
      if (cancelled) return;
      const sorted = ((pkgs ?? []) as PackageInfo[]).sort((a, b) => (TIER_ORDER[a.tier ?? ""] ?? 9) - (TIER_ORDER[b.tier ?? ""] ?? 9));
      setPackages(sorted);
      setPackageId(sorted[0]?.id ?? "");
      setCampaigns((camps ?? []) as CampaignOption[]);
    })();
    return () => { cancelled = true; };
  }, [open, influencerId, campaign?.id, campaign?.name]);

  const pickCampaign = (id: string) => {
    setCampaignId(id);
    const c = campaigns.find((x) => x.id === id);
    if (c?.name) setCampaignName(c.name);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!influencerId) { toast.error("This creator can't receive inquiries yet"); return; }
    setSubmitting(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const brandId = sessionData.session?.user.id ?? null;
      if (!brandId) throw new Error("Please sign in again");

      const { error } = await supabase.from("inquiries").insert({
        influencer_id: influencerId,
        brand_id: brandId,
        campaign_name: campaignName.trim(),
        // kept in the old "name, blank line, message" form so older screens still read it
        campaign_description: `${campaignName.trim()}\n\n${message.trim()}`,
        budget_range: budget.trim(),
        timeline: timeline.trim() || null,
        package_id: packageId || null,
        campaign_id: campaignId || null,
        status: "pending",
      });

      if (error) throw error;

      toast.success("Inquiry sent", { description: `Track it under Collaborations. ${influencerName} can accept or decline.` });
      onOpenChange(false);
    } catch (err: unknown) {
      toast.error((err as Error | undefined)?.message ?? "Failed to send inquiry");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="tile border-border/50 backdrop-blur-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Send inquiry to {influencerName}</DialogTitle>
          <DialogDescription>If {influencerName} accepts, a booking is created with the package you choose.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          {campaigns.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="campaign-select">For campaign (optional)</Label>
              <select
                id="campaign-select"
                value={campaignId}
                onChange={(e) => pickCampaign(e.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Not linked to a campaign</option>
                {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name ?? "Untitled campaign"}</option>)}
              </select>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="campaign">Campaign name</Label>
            <Input id="campaign" required value={campaignName} onChange={(e) => setCampaignName(e.target.value)} />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium mb-2">Package</legend>
            {packages.length === 0 ? (
              <p className="text-xs text-muted-foreground">This creator has no packages yet. Describe what you need below.</p>
            ) : (
              <div className="grid gap-2">
                {[...packages, null].map((p) => {
                  const id = p?.id ?? "";
                  const selected = packageId === id;
                  return (
                    <label
                      key={id || "custom"}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 cursor-pointer text-sm transition-colors ${
                        selected ? "border-primary bg-primary/10" : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input type="radio" name="package" value={id} checked={selected} onChange={() => setPackageId(id)} className="accent-primary" />
                        {p ? (
                          <span className="min-w-0">
                            <span className="font-semibold capitalize">{p.tier}</span>
                            <span className="text-muted-foreground"> · {p.name}</span>
                            <span className="block text-xs text-muted-foreground">
                              {p.delivery_days ?? "?"} day delivery · {p.revisions ?? 0} revision(s)
                            </span>
                          </span>
                        ) : (
                          <span className="font-semibold">Custom request <span className="font-normal text-muted-foreground">(describe below)</span></span>
                        )}
                      </span>
                      {p && <span className="font-bold whitespace-nowrap">{formatPKR(p.price)}</span>}
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor="message">Message</Label>
            <Textarea id="message" required rows={4} value={message} onChange={(e) => setMessage(e.target.value)}
              placeholder="What you'd like them to create, key messages, where it will be posted…" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="budget">Budget</Label>
              <Input id="budget" placeholder="e.g. PKR 50k–100k" value={budget} onChange={(e) => setBudget(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="timeline">Timeline</Label>
              <Input id="timeline" placeholder="e.g. 2 weeks" value={timeline} onChange={(e) => setTimeline(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting || !influencerId} className="rounded-2xl">
              {submitting ? "Sending…" : "Send inquiry"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
