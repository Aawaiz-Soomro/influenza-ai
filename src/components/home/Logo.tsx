import { Link } from "react-router-dom";

/** Wordmark: "influenza." in the serif face with an accent full stop. */
export const Logo = ({ className = "text-[25px]" }: { className?: string }) => (
  <Link to="/" className={`font-serif font-semibold tracking-[-0.03em] text-foreground ${className}`}>
    influenza<span className="text-primary">.</span>
  </Link>
);
