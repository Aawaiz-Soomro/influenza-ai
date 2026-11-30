import { Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useRole } from "@/hooks/useRole";

const scrollTo = (id: string) =>
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

export const Navbar = () => {
  const { session } = useAuth();
  const { role } = useRole();
  const dashboard = role === "influencer" ? "/influencer/dashboard" : "/brand/dashboard";

  return (
    <header className="sticky top-0 z-50 bg-background/90 backdrop-blur-md border-b border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 relative flex items-center justify-between gap-3">
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-muted-foreground">
          <button onClick={() => scrollTo("categories")} className="hover:text-foreground transition-colors whitespace-nowrap">
            Categories
          </button>
          <button onClick={() => scrollTo("influencers")} className="hover:text-foreground transition-colors">
            Browse
          </button>
          <button onClick={() => scrollTo("how-it-works")} className="hover:text-foreground transition-colors whitespace-nowrap">
            How It Works
          </button>
        </nav>

        {/* Centered on desktop; on phones it sits on the left so it never overlaps the buttons */}
        <Link to="/" className="flex items-center gap-2 md:absolute md:left-1/2 md:-translate-x-1/2 shrink-0">
          <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shadow-sm">
            <Zap className="w-4 h-4 text-primary-foreground" />
          </div>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-foreground font-serif">MatchEngine</span>
        </Link>

        <div className="flex items-center gap-3 shrink-0">
          {session ? (
            <Link
              to={dashboard}
              className="px-4 py-2 rounded-full bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity shadow-sm"
            >
              Dashboard
            </Link>
          ) : (
            <>
              <Link to="/auth?mode=login" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
                Log in
              </Link>
              <Link
                to="/auth?mode=signup"
                className="px-4 py-2 rounded-full bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity shadow-sm whitespace-nowrap"
              >
                Get Started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
