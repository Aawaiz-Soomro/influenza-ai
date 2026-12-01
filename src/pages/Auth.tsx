import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { toast } from "@/hooks/use-toast";
import { Logo } from "@/components/home/Logo";

type Role = "brand" | "influencer";

const FACES = [
  "1494790108377-be9c29b29330",
  "1500648767791-00dcc994a43e",
  "1544005313-94ddf0286df2",
  "1506794778202-cad84cf45f1d",
  "1524504388940-b1c1722653e1",
];

// Underline-style field used throughout this page.
const field =
  "w-full h-[54px] bg-transparent border-0 border-b-[1.5px] border-border px-0.5 text-base text-foreground " +
  "placeholder:text-[#A39D93] outline-none focus:border-foreground transition-colors";

const Auth = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { session, loading: authLoading } = useAuth();
  const signup = searchParams.get("mode") === "signup";
  // ?next=/brand/explore?category=beauty (set by protected pages): where to go after logging in. Same-site paths only.
  const nextRaw = searchParams.get("next");
  const next = nextRaw && nextRaw.startsWith("/") && !nextRaw.startsWith("//") && !nextRaw.startsWith("/auth") ? nextRaw : null;
  const setSignup = (on: boolean) =>
    setSearchParams({ mode: on ? "signup" : "login", ...(next ? { next } : {}) }, { replace: true });

  useEffect(() => {
    document.title = signup ? "Sign up | Influenza" : "Log in | Influenza";
  }, [signup]);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [role, setRole] = useState<Role>("brand");
  const [companyName, setCompanyName] = useState("");
  const [socialHandle, setSocialHandle] = useState("");
  const [loading, setLoading] = useState(false);

  const redirectByRole = async (uid: string) => {
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", uid)
      .maybeSingle();
    const r = (data?.role as Role) ?? "brand";
    // a page of the wrong kind (e.g. a brand page for a creator) is redirected again by ProtectedRoute
    navigate(next ?? (r === "influencer" ? "/influencer/dashboard" : "/brand/dashboard"), { replace: true });
  };

  // already signed in → skip auth page
  useEffect(() => {
    if (!authLoading && session?.user?.id) redirectByRole(session.user.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, session]);

  const handleLogin = async () => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      toast({ title: "Login failed", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Welcome back" });
    if (data.user?.id) await redirectByRole(data.user.id);
  };

  const handleRegister = async () => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/`,
        data: {
          full_name: fullName,
          role,
          ...(role === "brand" ? { company_name: companyName } : { social_handle: socialHandle }),
        },
      },
    });
    if (error) {
      toast({ title: "Registration failed", description: error.message, variant: "destructive" });
      return;
    }

    // The handle_new_user() trigger creates the profile, user_roles, and (for
    // influencers) an influencers row from raw_user_meta_data — no client-side
    // bootstrap needed.

    if (!data.session) {
      toast({ title: "Check your email", description: "Confirm your email to finish signing up." });
      setSignup(false);
      return;
    }
    toast({ title: "Account created" });
    if (data.user?.id) await redirectByRole(data.user.id);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await (signup ? handleRegister() : handleLogin());
    } finally {
      setLoading(false);
    }
  };

  const roleBtn = (r: Role, label: string) => (
    <button
      type="button"
      aria-pressed={role === r}
      onClick={() => setRole(r)}
      className={`h-[38px] px-[22px] rounded-full text-sm font-semibold transition-all ${
        role === r ? "bg-white text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-screen bg-background text-foreground font-sans flex flex-col">
      <header className="flex justify-between items-center px-4 sm:px-8 py-5 sm:py-6">
        <Logo />
        <Link to="/" className="text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors">
          ← Back to home
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 pt-6 pb-16">
        <form onSubmit={onSubmit} className="w-full max-w-[400px] text-center">
          <div className="flex justify-center mb-7">
            {FACES.map((f, i) => (
              <img
                key={f}
                src={`https://images.unsplash.com/photo-${f}?w=120&h=120&fit=crop&q=70&auto=format`}
                alt=""
                className={`w-12 h-12 rounded-full object-cover border-[3px] border-background ${i ? "-ml-3" : ""}`}
              />
            ))}
          </div>

          <h1 className="font-serif font-medium text-[38px] sm:text-5xl tracking-[-0.03em] leading-[1.05]">
            {signup ? "Join Influenza." : "Welcome back."}
          </h1>
          <p className="text-muted-foreground text-[15px] mt-2.5 mb-8">
            {signup ? "Takes less than a minute." : "Log in to your account."}
          </p>

          {signup && (
            <div className="inline-flex bg-[#EEE9E1] rounded-full p-1 mb-6" role="group" aria-label="Account type">
              {roleBtn("brand", "I'm a brand")}
              {roleBtn("influencer", "I'm a creator")}
            </div>
          )}

          <div className="text-left">
            {signup && (
              <>
                <input className={field} placeholder="Full name" aria-label="Full name" required
                  value={fullName} onChange={(e) => setFullName(e.target.value)} />
                {role === "brand" ? (
                  <input className={field} placeholder="Company name" aria-label="Company name" required
                    value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
                ) : (
                  <input className={field} placeholder="Instagram handle" aria-label="Instagram handle" required
                    value={socialHandle} onChange={(e) => setSocialHandle(e.target.value)} />
                )}
              </>
            )}
            <input className={field} type="email" placeholder="Email" aria-label="Email" required autoComplete="email"
              value={email} onChange={(e) => setEmail(e.target.value)} />
            <div className="relative">
              <input
                className={`${field} pr-14`}
                type={showPw ? "text" : "password"}
                placeholder="Password"
                aria-label="Password"
                required
                minLength={signup ? 6 : undefined}
                autoComplete={signup ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                className="absolute right-0 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
              >
                {showPw ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-[54px] rounded-full bg-primary text-primary-foreground font-semibold text-[15px] mt-8 hover:bg-foreground active:scale-[0.98] transition-all disabled:opacity-60"
          >
            {loading ? (signup ? "Creating account…" : "Logging in…") : signup ? "Create account" : "Log in"}
          </button>

          <p className="text-sm text-muted-foreground mt-[22px]">
            {signup ? "Already have an account? " : "New here? "}
            <button
              type="button"
              onClick={() => setSignup(!signup)}
              className="text-foreground font-semibold border-b-[1.5px] border-foreground hover:text-primary hover:border-primary transition-colors"
            >
              {signup ? "Log in" : "Create an account"}
            </button>
          </p>
        </form>
      </main>
    </div>
  );
};

export default Auth;
