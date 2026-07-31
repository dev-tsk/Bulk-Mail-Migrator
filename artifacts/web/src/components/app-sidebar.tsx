import { Link, useLocation } from 'wouter';
import { 
  LayoutDashboard, 
  Database, 
  Send, 
  Route as RouteIcon, 
  Settings,
  Activity,
  PlayCircle
} from 'lucide-react';

const navigation = [
  { name: 'Dashboard', href: '/', icon: LayoutDashboard },
  { name: 'Source Accounts', href: '/accounts', icon: Database },
  { name: 'Destination', href: '/destination', icon: Send },
  { name: 'Folder Mappings', href: '/folder-mappings', icon: RouteIcon },
  { name: 'New Migration', href: '/migrations/new', icon: PlayCircle },
  { name: 'Settings', href: '/settings', icon: Settings },
];

export function AppSidebar() {
  const [location] = useLocation();

  return (
    <div className="flex h-screen w-64 flex-col border-r bg-sidebar">
      <div className="flex h-14 items-center border-b px-4">
        <Activity className="h-5 w-5 text-primary" />
        <span className="ml-2 font-display text-sm font-semibold tracking-tight">
          IMAP Archive Connector
        </span>
      </div>
      
      <nav className="flex-1 space-y-1 p-3">
        {navigation.map((item) => {
          const isActive = location === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                  : 'text-sidebar-foreground hover:bg-sidebar-accent/50'
              }`}
              data-testid={`nav-link-${item.name.toLowerCase().replace(/\s+/g, '-')}`}
            >
              <item.icon className="h-4 w-4" />
              {item.name}
            </Link>
          );
        })}
      </nav>

      <div className="border-t p-3">
        <div className="rounded-md bg-muted px-3 py-2">
          <p className="text-xs font-mono text-muted-foreground">
            v0.1.0
          </p>
        </div>
      </div>
    </div>
  );
}
