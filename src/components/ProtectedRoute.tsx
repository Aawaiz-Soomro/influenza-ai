import { Navigate, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useRole, type Role } from "@/hooks/useRole";

const home = (role: Role | null) => (role === "influencer" ? "/influencer/dashboard" : "/brand/dashboard");

/**
 * Signed-in users only. With `role`, also the right kind of account: a brand opening an influencer page (or the
 * other way round) is sent to their own dashboard. The database enforces the same rules (row-level security).
 */
export const ProtectedRoute = ({ children, role }: { children: JSX.Element; role?: Role }) => {
  const { session, loading } = useAuth();
  const { role: userRole, loading: roleLoading } = useRole();
  const location = useLocation();

  if (loading || (session && role && roleLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  // remember where they were going, so logging in brings them back there
  if (!session) return <Navigate to={`/auth?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (role && userRole !== role) return <Navigate to={home(userRole)} replace />;
  return children;
};
