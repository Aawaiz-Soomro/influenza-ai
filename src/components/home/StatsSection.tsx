import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Stats = {
  creators_total: number;
  creators_on_platform: number;
  brands: number;
  categories: number;
  median_engagement: number | null;
  collaborations: number;
};

/** Headline numbers from the database (totals only, safe for signed-out visitors). */
export const StatsSection = () => {
  const [s, setS] = useState<Stats | null>(null);

  useEffect(() => {
    supabase.rpc("platform_stats").then(({ data }) => {
      if (data) setS(data as Stats);
    });
  }, []);

  const stats = [
    { value: s ? s.creators_total.toLocaleString() : "—", label: "Creators analysed by our AI" },
    { value: s ? String(s.categories) : "8", label: "Content categories" },
    { value: s ? String(s.brands) : "—", label: "Brands on the platform" },
    { value: s?.median_engagement != null ? `${s.median_engagement}%` : "—", label: "Median engagement rate" },
  ];

  return (
    <section className="bg-stats border-y border-border py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
        {stats.map((st) => (
          <div key={st.label} className="flex flex-col items-center gap-1">
            <span className="text-3xl lg:text-4xl font-bold text-primary font-serif">{st.value}</span>
            <span className="text-sm text-muted-foreground font-medium">{st.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
};
