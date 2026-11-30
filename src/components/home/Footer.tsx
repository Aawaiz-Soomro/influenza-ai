import { Zap } from "lucide-react";
import { Link } from "react-router-dom";

export const Footer = () => (
  <footer className="py-8 bg-background border-t border-border">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row justify-between items-center gap-4">
      <Link to="/" className="flex items-center gap-2">
        <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center">
          <Zap className="w-3 h-3 text-primary-foreground" />
        </div>
        <span className="font-bold text-foreground font-serif">MatchEngine</span>
      </Link>
      <p className="text-xs text-muted-foreground text-center">
        © 2026 MatchEngine · A FAST-NUCES Final Year Project connecting brands with creators.
      </p>
      <div className="flex items-center gap-5 text-xs text-muted-foreground">
        <Link to="/privacy" className="hover:text-foreground transition-colors">Privacy</Link>
        <Link to="/terms" className="hover:text-foreground transition-colors">Terms</Link>
        <Link to="/contact" className="hover:text-foreground transition-colors">Contact</Link>
      </div>
    </div>
  </footer>
);
