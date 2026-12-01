import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/home/Navbar";
import { Footer } from "@/components/home/Footer";
import { useRole } from "@/hooks/useRole";

const FACES = ["1494790108377-be9c29b29330", "1500648767791-00dcc994a43e", "1544005313-94ddf0286df2", "1506794778202-cad84cf45f1d", "1524504388940-b1c1722653e1"]
  .map((id) => `https://images.unsplash.com/photo-${id}?w=120&h=120&fit=crop&q=70&auto=format`);

const NotFound = () => {
  useEffect(() => { document.title = "Page not found | Influenza"; }, []);
  // signed-in people get their dashboard instead of "Log in"
  const { role } = useRole();
  const second = role === "influencer" ? { to: "/influencer/dashboard", label: "Your dashboard" }
    : role === "brand" ? { to: "/brand/dashboard", label: "Your dashboard" }
    : { to: "/auth?mode=login", label: "Log in" };

  return (
    <div className="min-h-screen bg-background text-foreground font-sans flex flex-col">
      <Navbar />
      <main className="flex-1 flex flex-col items-center justify-center text-center px-4 py-16">
        <div className="flex mb-[26px]" aria-hidden>
          {FACES.map((f, i) => (
            <img key={f} src={f} alt="" className={`w-14 h-14 rounded-full object-cover border-[3px] border-background grayscale opacity-75 ${i ? "-ml-3" : ""}`} />
          ))}
        </div>
        <h1 className="font-serif font-medium text-[52px] lg:text-[72px] leading-none tracking-[-0.03em] mb-[18px]">No match here.</h1>
        <p className="text-lg text-muted-foreground max-w-[420px] leading-relaxed mb-[26px]">This page doesn't exist. The link may be old or mistyped.</p>
        <div className="flex flex-wrap justify-center gap-2.5">
          <Link to="/" className="inline-flex items-center h-[46px] px-6 rounded-full bg-foreground text-background text-[15px] font-semibold hover:bg-primary transition-colors">
            Go to home
          </Link>
          <Link to={second.to} className="inline-flex items-center h-[46px] px-6 rounded-full border-[1.5px] border-foreground text-[15px] font-semibold hover:bg-foreground hover:text-background transition-colors">
            {second.label}
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default NotFound;
