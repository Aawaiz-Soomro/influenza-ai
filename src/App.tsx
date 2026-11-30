import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { lazy, Suspense } from "react";
import { Loader2 } from "lucide-react";
import Index from "./pages/Index.tsx";
import NotFound from "./pages/NotFound.tsx";
import Auth from "./pages/Auth.tsx";

// Dashboard pages load on demand, so the home page does not download every screen up front.
const CampaignMatch = lazy(() => import("./pages/CampaignMatch.tsx"));
const BrandCampaigns = lazy(() => import("./pages/BrandCampaigns.tsx"));
const BrandProfile = lazy(() => import("./pages/BrandProfile.tsx"));
const InfluencerProfile = lazy(() => import("./pages/InfluencerProfile.tsx"));
const InfluencerProfileEdit = lazy(() => import("./pages/InfluencerProfileEdit.tsx"));
const InfluencerPackages = lazy(() => import("./pages/InfluencerPackages.tsx"));
const InfluencerDashboardPage = lazy(() => import("./pages/InfluencerDashboardPage.tsx"));
const InfluencerBookings = lazy(() => import("./pages/InfluencerBookings.tsx"));
const BrandDashboardPage = lazy(() => import("./pages/BrandDashboardPage.tsx"));
const BrandExplore = lazy(() => import("./pages/BrandExplore.tsx"));
const BrandNewCampaign = lazy(() => import("./pages/BrandNewCampaign.tsx"));
const InfoPage = lazy(() => import("./pages/InfoPage.tsx"));

const PageLoader = () => (
  <main className="min-h-screen bg-background flex items-center justify-center">
    <Loader2 className="w-8 h-8 animate-spin text-primary" />
  </main>
);

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/" element={<Index />} />
          <Route path="/campaign-match" element={<ProtectedRoute role="brand"><CampaignMatch /></ProtectedRoute>} />
          <Route path="/brand/campaigns/new" element={<ProtectedRoute role="brand"><BrandNewCampaign /></ProtectedRoute>} />
          <Route path="/brand/campaigns" element={<ProtectedRoute role="brand"><BrandCampaigns /></ProtectedRoute>} />
          <Route path="/brand/profile" element={<ProtectedRoute role="brand"><BrandProfile /></ProtectedRoute>} />
          <Route path="/influencer/profile" element={<ProtectedRoute role="influencer"><InfluencerProfile /></ProtectedRoute>} />
          <Route path="/influencer/profile/edit" element={<ProtectedRoute role="influencer"><InfluencerProfileEdit /></ProtectedRoute>} />
          <Route path="/influencer/packages" element={<ProtectedRoute role="influencer"><InfluencerPackages /></ProtectedRoute>} />
          <Route path="/influencer/dashboard" element={<ProtectedRoute role="influencer"><InfluencerDashboardPage /></ProtectedRoute>} />
          <Route path="/influencer/bookings" element={<ProtectedRoute role="influencer"><InfluencerBookings /></ProtectedRoute>} />
          <Route path="/brand/dashboard" element={<ProtectedRoute role="brand"><BrandDashboardPage /></ProtectedRoute>} />
          <Route path="/brand/explore" element={<ProtectedRoute role="brand"><BrandExplore /></ProtectedRoute>} />
          <Route path="/influencer/*" element={<Navigate to="/influencer/dashboard" replace />} />
          <Route path="/privacy" element={<InfoPage page="privacy" />} />
          <Route path="/terms" element={<InfoPage page="terms" />} />
          <Route path="/contact" element={<InfoPage page="contact" />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
