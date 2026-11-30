import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { Navbar } from "@/components/home/Navbar";
import { Footer } from "@/components/home/Footer";

const NotFound = () => {
  useEffect(() => { document.title = "Page not found | MatchEngine"; }, []);

  return (
    <div className="min-h-screen bg-background text-foreground font-sans flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="text-center max-w-md space-y-4">
          <div className="mx-auto w-16 h-16 rounded-full bg-primary/15 text-primary flex items-center justify-center">
            <Compass className="w-8 h-8" />
          </div>
          <p className="text-6xl font-bold font-serif text-primary">404</p>
          <h1 className="text-2xl font-bold font-serif">This page doesn't exist</h1>
          <p className="text-sm text-muted-foreground">The link may be old or mistyped. Let's get you back on track.</p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Link to="/" className="px-5 py-2.5 rounded-full bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity">
              Go to home
            </Link>
            <Link to="/auth?mode=login" className="px-5 py-2.5 rounded-full border border-border text-sm font-semibold hover:bg-muted transition-colors">
              Log in
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default NotFound;
