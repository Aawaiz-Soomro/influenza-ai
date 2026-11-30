import { Link } from "react-router-dom";
import { Logo } from "@/components/home/Logo";

export const Footer = () => (
  <footer className="pb-10 pt-2 bg-background">
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row justify-between items-center gap-4 text-sm text-muted-foreground">
      <Logo className="text-xl" />
      <div className="flex items-center gap-6">
        <Link to="/brand/explore" className="hover:text-foreground transition-colors">Creators</Link>
        <Link to="/privacy" className="hover:text-foreground transition-colors">Privacy</Link>
        <Link to="/terms" className="hover:text-foreground transition-colors">Terms</Link>
        <Link to="/contact" className="hover:text-foreground transition-colors">Contact</Link>
      </div>
      <span>© 2026 · FAST-NUCES FYP</span>
    </div>
  </footer>
);
