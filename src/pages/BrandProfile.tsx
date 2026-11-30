import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { generateBrandVector } from "@/lib/api";
import { useUserIds } from "@/hooks/useUserIds";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { BrandSidebar } from "@/components/brand/BrandSidebar";
import { BrandNavbar } from "@/components/brand/BrandNavbar";

type Form = {
  company_name: string;
  full_name: string;
  industry: string;
  description: string;
  website: string;
  budget_range: string;
  instagram_handle: string;
};

const empty: Form = {
  company_name: "",
  full_name: "",
  industry: "",
  description: "",
  website: "",
  budget_range: "",
  instagram_handle: "",
};

function BrandProfileInner() {
  useEffect(() => { document.title = "Brand Profile | MatchEngine"; }, []);
  const navigate = useNavigate();
  const { authId, loading: idsLoading } = useUserIds();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Form>(empty);

  const update = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (idsLoading) return;
    (async () => {
      if (!authId) {
        setLoading(false);
        return;
      }
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", authId)
        .maybeSingle();
      if (data) {
        const row = data as Record<string, unknown>;
        setForm({
          company_name: (row.company_name as string) ?? "",
          full_name: (row.full_name as string) ?? "",
          industry: (row.industry as string) ?? "",
          description: (row.description as string) ?? "",
          website: (row.website as string) ?? "",
          budget_range: (row.budget_range as string) ?? "",
          instagram_handle: (row.instagram_handle as string) ?? "",
        });
      }
      setLoading(false);
    })();
  }, [idsLoading, authId]);

  // Stop any running vector poll when leaving the page.
  const pollRef = useRef<number | null>(null);
  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };
  useEffect(() => stopPolling, []);

  // pgvector can come back from PostgREST as a string like "[0.1,0.2,...]" or as an array.
  const parseEmbedding = (raw: unknown): number[] | null => {
    if (raw == null) return null;
    if (Array.isArray(raw)) return raw as number[];
    if (typeof raw === "string") {
      try {
        const v = JSON.parse(raw);
        return Array.isArray(v) ? v : null;
      } catch {
        return null;
      }
    }
    return null;
  };

  const handleSave = async () => {
    if (!authId) {
      toast.error("Not signed in");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("profiles").update({
      company_name: form.company_name,
      full_name: form.full_name,
      industry: form.industry,
      description: form.description,
      website: form.website,
      budget_range: form.budget_range,
      instagram_handle: form.instagram_handle,
    }).eq('id', authId);

    if (error) {
      setSaving(false);
      toast.error("Could not save profile", { description: error.message });
      return;
    }

    if (!form.instagram_handle) {
      toast.success("Profile saved");
      setSaving(false);
      return;
    }

    stopPolling();
    toast.loading("Generating brand vector... (this can take a few minutes)", { id: "vector-gen" });
    try {
      // Remember the current vector so we only stop when a NEW one is written.
      const { data: before } = await supabase.from("profiles").select("embedding").eq("id", authId).single();
      const beforeKey = JSON.stringify(parseEmbedding(before?.embedding));

      await generateBrandVector(authId, form.instagram_handle);

      const startedAt = Date.now();
      const MAX_WAIT_MS = 10 * 60 * 1000;

      pollRef.current = window.setInterval(async () => {
        if (Date.now() - startedAt > MAX_WAIT_MS) {
          stopPolling();
          toast.error("Vector generation is taking too long", {
            id: "vector-gen",
            description: "Profile is saved. Check back later or try again.",
          });
          return;
        }

        const { data, error: pollErr } = await supabase.from("profiles").select("embedding").eq("id", authId).single();
        if (pollErr) {
          console.error("Polling error:", pollErr);
          return;
        }

        const vec = parseEmbedding(data?.embedding);
        if (!vec || JSON.stringify(vec) === beforeKey) return; // not updated yet

        stopPolling();
        // The backend writes a vector of all -1.0 when scraping fails.
        if (vec[0] === -1) {
          toast.error("Vector generation failed (check your Instagram session)", { id: "vector-gen" });
        } else {
          toast.success("Profile saved and vector generation complete!", { id: "vector-gen" });
        }
      }, 5000);
    } catch (err: any) {
      toast.error("Profile saved, but vector generation failed", {
        id: "vector-gen",
        description: err.message,
      });
    }

    setSaving(false);
  };

  return (
    <div className="flex min-h-screen bg-background">
    <BrandSidebar />
    <main className="flex-1 flex flex-col">
    <BrandNavbar />
    <div className="flex-1 px-4 py-10 md:px-10">
      <div className="max-w-3xl mx-auto">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-sm text-muted-foreground mb-6 hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <header className="mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/15 text-primary text-xs font-semibold mb-3">
            <Sparkles className="w-3.5 h-3.5" /> Brand Profile
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">My Profile</h1>
        </header>

        {loading || idsLoading ? (
          <div className="tile p-10 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className="tile p-6 md:p-8 space-y-5">
            <Field label="Company name">
              <Input value={form.company_name} onChange={(e) => update("company_name", e.target.value)} />
            </Field>
            <Field label="Full name">
              <Input value={form.full_name} onChange={(e) => update("full_name", e.target.value)} placeholder="Primary contact name" />
            </Field>
            <Field label="Industry">
              <Input value={form.industry} onChange={(e) => update("industry", e.target.value)} />
            </Field>
            <Field label="Description">
              <Textarea rows={5} value={form.description} onChange={(e) => update("description", e.target.value)} />
            </Field>
            <Field label="Website">
              <Input value={form.website} onChange={(e) => update("website", e.target.value)} placeholder="https://example.com" />
            </Field>
            <Field label="Budget range">
              <Input value={form.budget_range} onChange={(e) => update("budget_range", e.target.value)} placeholder="e.g. $2,000 - $10,000" />
            </Field>
            <div className="pt-4 border-t border-border">
              <Field label="Brand Instagram Profile Link / Username">
                <Input 
                  value={form.instagram_handle} 
                  onChange={(e) => update("instagram_handle", e.target.value)} 
                  placeholder="e.g. @zara or https://instagram.com/zara" 
                />
                <p className="text-xs text-muted-foreground mt-1">
                  When updated, our servers will automatically generate an AI vector to match you with top influencers.
                </p>
              </Field>
            </div>

            <Button onClick={handleSave} disabled={saving} className="rounded-2xl w-full h-11">
              {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</> : "Save profile"}
            </Button>
          </div>
        )}
      </div>
    </div>
    </main>
    </div>
  );
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="space-y-2">
    <Label>{label}</Label>
    {children}
  </div>
);

export default function BrandProfile() {
  return <ErrorBoundary><BrandProfileInner /></ErrorBoundary>;
}
