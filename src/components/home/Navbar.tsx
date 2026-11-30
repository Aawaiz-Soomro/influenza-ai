import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useRole } from "@/hooks/useRole";
import { Logo } from "@/components/home/Logo";

export const Navbar = () => {
  const { session } = useAuth();
  const { role } = useRole();
  const dashboard = role === "influencer" ? "/influencer/dashboard" : "/brand/dashboard";

  const pill = "inline-flex items-center h-11 px-6 rounded-full bg-foreground text-background text-[15px] font-semibold hover:bg-primary transition-colors whitespace-nowrap";

  return (
    <header className="sticky top-0 z-50 bg-background/90 backdrop-blur-md">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-[76px] flex items-center justify-between gap-3">
        <Logo />
        <div className="flex items-center gap-2 shrink-0">
          {session ? (
            <Link to={dashboard} className={pill}>Dashboard</Link>
          ) : (
            <>
              <Link to="/auth?mode=login" className="hidden sm:inline-flex h-11 items-center px-4 text-[15px] font-semibold hover:text-primary transition-colors">
                Log in
              </Link>
              <Link to="/auth?mode=signup" className={pill}>Get started</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
