import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  influencerId: string;
  influencerName: string;
}

export const InquiryFormDialog = ({ open, onOpenChange, influencerId, influencerName }: Props) => {
  const navigate = useNavigate();
  const [campaignName, setCampaignName] = useState("");
  const [message, setMessage] = useState("");
  const [budget, setBudget] = useState("");
  const [timeline, setTimeline] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setCampaignName("");
    setMessage("");
    setBudget("");
    setTimeline("");
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const brandId = sessionData.session?.user.id ?? null;
      if (!brandId) {
        toast.error("Please log in to send an inquiry");
        onOpenChange(false);
        navigate("/auth?mode=login");
        return;
      }

      // cheapest (basic) package of the creator, so the booking has a price if they accept
      const { data: pkg } = await supabase
        .from("influencer_packages")
        .select("id")
        .eq("influencer_id", influencerId)
        .order("price", { ascending: true })
        .limit(1);

      const { data: sent, error } = await supabase
        .from("inquiries")
        .insert({
          influencer_id: influencerId,
          brand_id: brandId,
          campaign_name: campaignName,
          campaign_description: message,
          budget_range: budget,
          timeline: timeline || null,
          package_id: (pkg?.[0] as { id: string } | undefined)?.id ?? null,
          status: "pending", // the database turns this into "awaiting_creator" for profiles nobody has claimed yet
        })
        .select("status")
        .single();

      if (error) throw error;

      if (sent?.status === "awaiting_creator") {
        toast.success("Request saved", {
          description: `${influencerName} is not on the platform yet. Your request reaches them as soon as they join and claim their profile.`,
        });
      } else {
        toast.success(`Request sent to ${influencerName}`, { description: "Follow it under Campaigns → Bookings." });
      }
      reset();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to send inquiry");
    } finally {
      setSubmitting(false);
    }
  };

  const field = "w-full px-3.5 rounded-xl border-[1.5px] border-border bg-white text-[14.5px] outline-none focus:border-foreground transition-colors";
  const label = "block text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground mb-1.5";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-background border-0 rounded-[24px] sm:rounded-[24px] p-7 max-w-[480px]">
        <DialogHeader className="text-left">
          <DialogTitle className="font-serif font-medium text-[26px] leading-tight tracking-[-0.02em]">Send a request to {influencerName}</DialogTitle>
          <DialogDescription>They'll see your message and can accept or decline. Their Basic package is used unless you agree on another.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3.5 mt-1">
          <label className="block">
            <span className={label}>Campaign</span>
            <input className={`${field} h-11`} required value={campaignName} onChange={(e) => setCampaignName(e.target.value)} placeholder="e.g. Winter Repair launch" />
          </label>
          <label className="block">
            <span className={label}>Message</span>
            <textarea className={`${field} h-[100px] py-3 resize-none`} required value={message} onChange={(e) => setMessage(e.target.value)}
              placeholder="What you'd like them to make, and anything they should know." />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className={label}>Budget</span>
              <input className={`${field} h-11`} placeholder="e.g. PKR 15,000" value={budget} onChange={(e) => setBudget(e.target.value)} />
            </label>
            <label className="block">
              <span className={label}>Timeline</span>
              <input className={`${field} h-11`} placeholder="e.g. 2 weeks" value={timeline} onChange={(e) => setTimeline(e.target.value)} />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => onOpenChange(false)} className="h-11 px-5 rounded-full text-sm font-semibold text-muted-foreground hover:text-foreground">Cancel</button>
            <button type="submit" disabled={submitting} className="h-11 px-6 rounded-full bg-foreground text-background text-sm font-semibold inline-flex items-center hover:opacity-90 disabled:opacity-60">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Send request"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
