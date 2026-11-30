import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/home/Navbar";
import { Footer } from "@/components/home/Footer";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useRole } from "@/hooks/useRole";

const img = (id: string, w: number, extra = "") =>
  `https://images.unsplash.com/photo-${id}?w=${w}&q=80&auto=format${extra}`;

// Hero photo row: tallest in the middle. `hideSm` drops the outer two on small screens.
const STRIP = [
  { id: "1534528741775-53994a69daeb", tag: "Beauty", reach: "48k", h: "h-[340px]", hideSm: true },
  { id: "1677677159237-a36fcffe4516", tag: "Fashion", reach: "163k", h: "h-[200px] sm:h-[300px] lg:h-[420px]" },
  { id: "1531123897727-8f129e1688ce", tag: "Lifestyle", reach: "66k", h: "h-[250px] sm:h-[360px] lg:h-[480px]" },
  { id: "1507003211169-0a1dd7228f2d", tag: "Fitness", reach: "9k", h: "h-[200px] sm:h-[300px] lg:h-[420px]" },
  { id: "1616639943825-e0fbad20a3d3", tag: "Beauty", reach: "3.4k", h: "h-[340px]", hideSm: true },
];

const CATS = [
  { key: "fashion", label: "Fashion", id: "1445205170230-053b83016050", big: true },
  { key: "beauty", label: "Beauty", id: "1522335789203-aabd1fc54bc9" },
  { key: "food", label: "Food", id: "1504674900247-0877df9cc836" },
  { key: "travel", label: "Travel", id: "1469854523086-cc02fe5d8800", big: true },
  { key: "fitness", label: "Fitness", id: "1517836357463-d25dfeac3438" },
  { key: "pet", label: "Pets", id: "1543466835-00a7907e9de1" },
];

const STEPS = [
  { n: "01", title: "Describe", text: "Your brand and budget." },
  { n: "02", title: "Match", text: "AI ranks the best creators." },
  { n: "03", title: "Book", text: "Send an inquiry and track it." },
];

const FACES = ["1494790108377-be9c29b29330", "1500648767791-00dcc994a43e", "1544005313-94ddf0286df2", "1506794778202-cad84cf45f1d", "1524504388940-b1c1722653e1"];

type Stats = { creators_total: number; brands: number; categories: number; median_engagement: number | null };

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));

const btn = "inline-flex items-center justify-center h-12 px-6 rounded-full text-[15px] font-semibold transition-all active:scale-[0.97]";
const btnInk = `${btn} bg-foreground text-background hover:bg-primary`;
const btnOut = `${btn} border-[1.5px] border-foreground hover:bg-foreground hover:text-background`;

const IndexInner = () => {
  useEffect(() => { document.title = "Influenza | The right creator, matched by AI"; }, []);

  const { session } = useAuth();
  const { role } = useRole();
  const startHref = !session ? "/auth?mode=signup" : role === "influencer" ? "/influencer/dashboard" : "/campaign-match";

  // Headline numbers straight from the database (totals only, safe for visitors).
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => {
    supabase.rpc("platform_stats").then(({ data }) => { if (data) setS(data as Stats); });
  }, []);

  const nums = [
    { v: s ? compact(s.creators_total) : "—", l: "Creators" },
    { v: s ? String(s.categories) : "8", l: "Categories" },
    { v: s ? String(s.brands) : "—", l: "Brands" },
    { v: s?.median_engagement != null ? `${s.median_engagement}%` : "—", l: "Avg. engagement" },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      <Navbar />

      <main className="max-w-[1200px] mx-auto px-4 sm:px-6">
        {/* Hero */}
        <div className="text-center pt-12 pb-10 sm:pt-[72px] sm:pb-14">
          <h1 className="font-serif font-medium text-[44px] sm:text-7xl lg:text-[104px] leading-none tracking-[-0.02em]">
            The right creator,<br /><span className="text-primary">matched by AI.</span>
          </h1>
          <p className="text-lg text-muted-foreground mt-6 mb-9">For Pakistani brands.</p>
          <div className="flex gap-2.5 justify-center flex-wrap">
            <Link to={startHref} className={btnInk}>Start matching</Link>
            <Link to="/brand/explore" className={btnOut}>Browse creators</Link>
          </div>
        </div>

        {/* Photo row */}
        <div className="grid grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4 items-end pb-16 sm:pb-24">
          {STRIP.map((p) => (
            <div key={p.id} className={`group relative rounded-2xl sm:rounded-[22px] overflow-hidden bg-muted ${p.h} ${p.hideSm ? "hidden lg:block" : ""}`}>
              <img src={img(p.id, 560)} alt={`${p.tag} creator`} className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
              <span className="hidden sm:inline-block absolute left-3 bottom-3 bg-white/90 backdrop-blur rounded-full px-3 py-1.5 text-[12.5px] font-semibold">
                {p.tag} <span className="text-muted-foreground font-medium">· {p.reach}</span>
              </span>
            </div>
          ))}
        </div>

        {/* Numbers */}
        <div className="grid grid-cols-2 md:grid-cols-4 border-y border-border">
          {nums.map((n, i) => (
            <div key={n.l} className={`py-8 sm:py-10 text-center ${i % 2 ? "border-l" : ""} ${i === 2 ? "md:border-l" : ""} ${i >= 2 ? "border-t md:border-t-0" : ""} border-border`}>
              <b className="block font-serif font-medium text-4xl sm:text-5xl tracking-[-0.03em] leading-none">{n.v}</b>
              <span className="block mt-2 text-sm text-muted-foreground">{n.l}</span>
            </div>
          ))}
        </div>

        {/* Categories */}
        <section className="py-20 sm:py-28">
          <div className="flex justify-between items-end gap-5 mb-8 sm:mb-11">
            <h2 className="font-serif font-medium text-[34px] sm:text-5xl lg:text-[56px] tracking-[-0.03em] leading-none">Browse by category</h2>
            <Link to="/brand/explore" className={`${btnOut} hidden sm:inline-flex h-10 px-5 text-sm`}>View all</Link>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 auto-rows-[150px] sm:auto-rows-[180px] lg:auto-rows-[220px] gap-2.5 sm:gap-4">
            {CATS.map((c) => (
              <Link
                key={c.key}
                to={`/brand/explore?category=${c.key}`}
                className={`group relative rounded-2xl sm:rounded-[20px] overflow-hidden bg-muted ${c.big ? "row-span-2" : ""}`}
              >
                <img src={img(c.id, 700)} alt="" className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" />
                <span className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                <span className="absolute left-4 sm:left-5 bottom-3 sm:bottom-4 text-white font-serif text-xl sm:text-[26px] tracking-[-0.02em]">{c.label}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="pb-20 sm:pb-28">
          <h2 className="font-serif font-medium text-[34px] sm:text-5xl lg:text-[56px] tracking-[-0.03em] leading-none mb-8 sm:mb-11">How it works</h2>
          <div className="grid md:grid-cols-3 gap-4">
            {STEPS.map((st) => (
              <div key={st.n} className="bg-card rounded-[20px] px-8 pt-9 pb-10">
                <b className="font-serif font-medium text-6xl leading-none text-primary tracking-[-0.04em]">{st.n}</b>
                <h3 className="text-[22px] font-semibold mt-7 mb-1.5">{st.title}</h3>
                <p className="text-muted-foreground text-[15px]">{st.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Closing banner */}
        <div className="bg-foreground text-background rounded-[28px] px-5 py-16 sm:py-[88px] text-center mb-14">
          <div className="flex justify-center mb-7">
            {FACES.map((f, i) => (
              <img
                key={f}
                src={img(f, 120, "&h=120&fit=crop")}
                alt=""
                className={`w-[52px] h-[52px] rounded-full border-[3px] border-foreground object-cover ${i ? "-ml-3" : ""}`}
              />
            ))}
          </div>
          <h2 className="font-serif font-medium text-[34px] sm:text-5xl lg:text-[56px] tracking-[-0.03em] leading-none mb-8">Find your creator today.</h2>
          <Link to={startHref} className={`${btn} bg-white text-foreground hover:bg-primary hover:text-white`}>
            {session ? "Go to dashboard" : "Get started free"}
          </Link>
        </div>
      </main>

      <Footer />
    </div>
  );
};

const Index = () => (
  <ErrorBoundary>
    <IndexInner />
  </ErrorBoundary>
);

export default Index;
