import { useEffect } from "react";
import type { LucideIcon } from "lucide-react";
import { LogOut } from "lucide-react";
import { Link, useLocation } from "react-router-dom";

/** Bottom tab bar for phones (the sidebar is hidden below the md breakpoint). */
export function MobileNav({ items, onLogout }: { items: { label: string; path: string; icon: LucideIcon }[]; onLogout: () => void }) {
  const location = useLocation();

  // keep page content clear of the fixed bar on phones
  useEffect(() => {
    document.body.classList.add("pb-16", "md:pb-0");
    return () => document.body.classList.remove("pb-16", "md:pb-0");
  }, []);

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-card border-t border-border flex items-stretch">
      {items.map((item) => {
        const Icon = item.icon;
        const active = location.pathname === item.path;
        return (
          <Link
            key={item.path}
            to={item.path}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              active ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <Icon className="w-5 h-5" />
            {item.label}
          </Link>
        );
      })}
      <button type="button" onClick={onLogout} className="flex-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-muted-foreground">
        <LogOut className="w-5 h-5" />
        Logout
      </button>
    </nav>
  );
}
