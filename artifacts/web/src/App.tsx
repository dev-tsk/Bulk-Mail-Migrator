import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Route, Switch, Router as WouterRouter } from 'wouter';
import { AppSidebar } from '@/components/app-sidebar';
import Dashboard from '@/pages/dashboard';
import Accounts from '@/pages/accounts';
import Destination from '@/pages/destination';
import Settings from '@/pages/settings';
import MigrationNew from '@/pages/migration-new';
import MigrationLive from '@/pages/migration-live';
import MigrationLogs from '@/pages/migration-logs';
import MigrationVerification from '@/pages/migration-verification';
import MigrationReport from '@/pages/migration-report';
import FolderMappings from '@/pages/folder-mappings';
import NotFound from '@/pages/not-found';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AppSidebar />
      <main className="flex-1 overflow-y-auto">
        <div className="container mx-auto p-6 max-w-7xl">
          {children}
        </div>
      </main>
    </div>
  );
}

function Router() {
  return (
    <AppLayout>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/accounts" component={Accounts} />
        <Route path="/destination" component={Destination} />
        <Route path="/folder-mappings" component={FolderMappings} />
        <Route path="/migrations/new" component={MigrationNew} />
        <Route path="/migrations/:id/live" component={MigrationLive} />
        <Route path="/migrations/:id/logs" component={MigrationLogs} />
        <Route path="/migrations/:id/verification" component={MigrationVerification} />
        <Route path="/migrations/:id/report" component={MigrationReport} />
        <Route path="/settings" component={Settings} />
        <Route component={NotFound} />
      </Switch>
    </AppLayout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
