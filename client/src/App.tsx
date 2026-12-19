import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import Landing from "@/pages/landing";
import AdminDashboard from "@/pages/admin-dashboard";
import ClientPortal from "@/pages/client-portal";
import PartnerPortal from "@/pages/partner-portal";
import EndUserPortal from "@/pages/end-user-portal";
import NotFound from "@/pages/not-found";
import ImpersonationBanner from "@/components/impersonation-banner";

function Router() {
  const { isAuthenticated, isLoading, effectiveRole } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Switch>
        <Route path="/" component={Landing} />
        <Route component={Landing} />
      </Switch>
    );
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      <ImpersonationBanner />
      <Switch>
        {effectiveRole === "admin" && (
          <>
            <Route path="/" component={AdminDashboard} />
            <Route path="/dashboard" component={AdminDashboard} />
          </>
        )}
        {effectiveRole === "partner" && (
          <>
            <Route path="/" component={PartnerPortal} />
            <Route path="/partner" component={PartnerPortal} />
          </>
        )}
        {effectiveRole === "direct_client" && (
          <>
            <Route path="/">{() => <ClientPortal variant="direct_client" />}</Route>
            <Route path="/portal">{() => <ClientPortal variant="direct_client" />}</Route>
          </>
        )}
        {effectiveRole === "partner_client" && (
          <>
            <Route path="/">{() => <ClientPortal variant="partner_client" />}</Route>
            <Route path="/portal">{() => <ClientPortal variant="partner_client" />}</Route>
          </>
        )}
        {effectiveRole === "end_user" && (
          <>
            <Route path="/" component={EndUserPortal} />
            <Route path="/end-user" component={EndUserPortal} />
          </>
        )}
        <Route component={NotFound} />
      </Switch>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
