import { useEffect, useState } from "react";
import { realPhoto } from "@/lib/format";
import { Calendar, Home, LogOut, Package, User } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { MobileNav } from "@/components/MobileNav";
import { Logo } from "@/components/home/Logo";
import { useUserIds } from "@/hooks/useUserIds";

const MENU_ITEMS = [
  { label: "Home", path: "/influencer/dashboard", icon: Home },
  { label: "Bookings", path: "/influencer/bookings", icon: Calendar },
  { label: "Packages", path: "/influencer/packages", icon: Package },
  { label: "Profile", path: "/influencer/profile", icon: User },
];

/** Quiet left sidebar for creator pages, same as the brand one (phones get the bottom tab bar instead). */
export const InfluencerSidebar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { influencerId } = useUserIds();
  const [me, setMe] = useState<{ handle: string | null; avatar: string | null } | null>(null);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    if (!influencerId) return;
    supabase.from("influencers").select("instagram_handle, name, avatar_url").eq("id", influencerId).maybeSingle()
      .then(({ data }) => setMe({ handle: data?.instagram_handle || data?.name || null, avatar: realPhoto(data?.avatar_url) }));
  }, [influencerId]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    toast.success("Logged out");
    navigate("/", { replace: true });
  };

  const handle = me?.handle ? `@${me.handle.replace(/^@+/, "")}` : "Your profile";

  return (
    <>
      <aside className="hidden md:flex md:flex-col fixed left-0 top-0 h-screen w-[232px] bg-background border-r border-border px-4 py-6 z-40">
        <div className="px-3 pb-7"><Logo className="text-[23px]" /></div>

        <nav className="space-y-1 flex-1">
          {MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.path || (item.path === "/influencer/profile" && location.pathname.startsWith("/influencer/profile"));
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 h-[42px] px-3 rounded-xl text-[14.5px] font-semibold transition-colors ${
                  active
                    ? "bg-white text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.8} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 px-3 pt-3 border-t border-border">
          {me?.avatar && !broken ? (
            <img src={me.avatar} alt="" onError={() => setBroken(true)} className="w-[34px] h-[34px] rounded-full object-cover bg-muted shrink-0" />
          ) : (
            <span className="w-[34px] h-[34px] rounded-full bg-primary/15 text-primary flex items-center justify-center font-bold shrink-0">
              {handle.replace("@", "")[0]?.toUpperCase() ?? "C"}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <b className="block text-sm font-semibold truncate">{handle}</b>
            <small className="text-xs text-muted-foreground">Creator</small>
          </div>
          <button
            onClick={handleLogout}
            title="Log out"
            aria-label="Log out"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      <div className="hidden md:block w-[232px] shrink-0" />

      {/* Phones: bottom tab bar instead of the sidebar */}
      <MobileNav items={MENU_ITEMS} onLogout={handleLogout} />
    </>
  );
};
