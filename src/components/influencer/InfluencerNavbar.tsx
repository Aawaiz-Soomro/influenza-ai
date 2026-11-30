import { useNavigate } from "react-router-dom";
import { NotificationBell } from "@/components/NotificationBell";
import { useUserIds } from "@/hooks/useUserIds";
import { supabase } from "@/lib/supabase";
import { useEffect, useState } from "react";

interface UserProfile {
  avatar_url?: string;
  name?: string;
}

export const InfluencerNavbar = () => {
  const navigate = useNavigate();
  const { influencerId } = useUserIds();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (influencerId) {
        const { data } = await supabase
          .from("influencers")
          .select("avatar_url, name")
          .eq("id", influencerId)
          .maybeSingle();
        if (!cancelled && data) {
          setProfile(data);
        }
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [influencerId]);

  return (
    <header className="sticky top-0 z-30 bg-background border-b border-border">
      <div className="h-16 px-6 flex items-center justify-between gap-4">
        {/* Greeting (creators have nothing to search across the platform) */}
        <div className="flex-1 min-w-0">
          <p className="text-sm text-muted-foreground truncate">
            {profile?.name ? <>Signed in as <span className="font-semibold text-foreground">{profile.name}</span></> : "Creator dashboard"}
          </p>
        </div>

        {/* Right Section: Notifications + Avatar */}
        <div className="flex items-center gap-3">
          <NotificationBell role="influencer" />

          {/* Avatar */}
          <button
            onClick={() => navigate("/influencer/profile")}
            className="w-10 h-10 rounded-full overflow-hidden border-2 border-primary flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity"
          >
            {!loading && profile?.avatar_url ? (
              <img src={profile.avatar_url} alt="avatar" className="w-full h-full object-cover" />
            ) : (
              <span className="text-sm font-bold text-foreground">👤</span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
