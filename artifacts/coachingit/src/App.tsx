import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { storage } from "@/lib/storage";
import Onboarding from "@/pages/Onboarding";
import Home from "@/pages/Home";
import Session from "@/pages/Session";
import Journal from "@/pages/Journal";
import Profile from "@/pages/Profile";
import Admin from "@/pages/Admin";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient();

export function applyCoachBranding() {
  const coach = storage.getCoach();
  if (coach?.brand_color) {
    document.documentElement.style.setProperty("--ci-accent", coach.brand_color);
    document.documentElement.style.setProperty("--ci-gold", coach.brand_color);
  } else {
    document.documentElement.style.removeProperty("--ci-accent");
    document.documentElement.style.removeProperty("--ci-gold");
  }
}

function BrandingApplier() {
  useEffect(() => {
    applyCoachBranding();
  }, []);
  return null;
}

function AuthGuard({ component: Component }: { component: () => React.ReactElement | null }) {
  const [, setLocation] = useLocation();
  const license = storage.getLicense();
  const client = storage.getClient();

  if (!license || !client) {
    setLocation("/");
    return null;
  }

  return <Component />;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Onboarding} />
      <Route path="/home">
        {() => <AuthGuard component={Home} />}
      </Route>
      <Route path="/session/:agent">
        {() => <AuthGuard component={Session} />}
      </Route>
      <Route path="/journal">
        {() => <AuthGuard component={Journal} />}
      </Route>
      <Route path="/profile">
        {() => <AuthGuard component={Profile} />}
      </Route>
      <Route path="/admin" component={Admin} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <BrandingApplier />
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
