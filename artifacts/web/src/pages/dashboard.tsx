import { useListMigrationRuns } from '@workspace/api-client-react';
import { StatCard } from '@/components/stat-card';
import { StatusBadge } from '@/components/status-badge';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from 'wouter';
import { Database, Activity, CheckCircle2, AlertCircle, PlayCircle, Clock } from 'lucide-react';
import { formatBytes, formatNumber, formatDuration } from '@/lib/format';
import { format } from 'date-fns';

export default function Dashboard() {
  const { data: runsData, isLoading } = useListMigrationRuns({ page: 1, limit: 10 });

  const runs = runsData?.items || [];
  const activeRun = runs.find(r => r.status === 'running');

  // Calculate aggregate stats
  const totalMessages = runs.reduce((sum, r) => sum + r.copiedMessages, 0);
  const totalBytes = runs.reduce((sum, r) => sum + r.copiedBytes, 0);
  const completedRuns = runs.filter(r => r.status === 'completed' || r.status === 'completed_with_errors').length;
  const failedRuns = runs.filter(r => r.status === 'failed').length;

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-sm text-muted-foreground">Loading dashboard...</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Migration overview and active run status</p>
        </div>
        <Link href="/migrations/new">
          <Button data-testid="button-new-migration">
            <PlayCircle className="h-4 w-4 mr-2" />
            New Migration
          </Button>
        </Link>
      </div>

      {/* Stats Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Migrated"
          value={formatNumber(totalMessages)}
          subtitle="messages"
          icon={Database}
        />
        <StatCard
          title="Data Transferred"
          value={formatBytes(totalBytes)}
          icon={Activity}
        />
        <StatCard
          title="Completed Runs"
          value={completedRuns}
          icon={CheckCircle2}
        />
        <StatCard
          title="Failed Runs"
          value={failedRuns}
          icon={AlertCircle}
        />
      </div>

      {/* Active Run Strip */}
      {activeRun && (
        <Card className="border-primary/50 bg-primary/5">
          <div className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Activity className="h-5 w-5 animate-pulse text-primary" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display font-semibold">Active Migration Run</span>
                    <StatusBadge status={activeRun.status} />
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">
                    {formatNumber(activeRun.copiedMessages)} / {formatNumber(activeRun.totalMessages)} messages
                    {' • '}
                    {activeRun.completedAccounts} / {activeRun.totalAccounts} accounts
                  </p>
                </div>
              </div>
              <Link href={`/migrations/${activeRun.id}/live`}>
                <Button variant="outline" size="sm" data-testid="button-view-live-dashboard">
                  View Live Dashboard
                </Button>
              </Link>
            </div>
            {activeRun.totalMessages > 0 && (
              <div className="mt-4">
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all duration-300"
                    style={{
                      width: `${(activeRun.copiedMessages / activeRun.totalMessages) * 100}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Recent Runs Table */}
      <Card>
        <div className="border-b p-4">
          <h2 className="font-display font-semibold">Recent Migration Runs</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  ID
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Accounts
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Messages
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Data
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Errors
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Started
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Duration
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {runs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center">
                    <Clock className="mx-auto h-12 w-12 text-muted-foreground/50" />
                    <p className="mt-2 text-sm font-medium text-muted-foreground">No migration runs yet</p>
                    <p className="mt-1 text-xs text-muted-foreground">Create your first migration to get started</p>
                  </td>
                </tr>
              ) : (
                runs.map((run) => {
                  const duration = run.startedAt && run.completedAt
                    ? new Date(run.completedAt).getTime() - new Date(run.startedAt).getTime()
                    : null;
                  
                  return (
                    <tr key={run.id} className="hover:bg-muted/50" data-testid={`row-migration-${run.id}`}>
                      <td className="px-4 py-3">
                        <code className="text-xs font-mono">{run.id.slice(0, 8)}</code>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={run.status} />
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm font-mono">
                          {run.completedAccounts}/{run.totalAccounts}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm font-mono">
                          {formatNumber(run.copiedMessages)}/{formatNumber(run.totalMessages)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm font-mono">
                          {formatBytes(run.copiedBytes)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {run.errorCount > 0 ? (
                          <span className="text-sm font-mono text-destructive">{run.errorCount}</span>
                        ) : (
                          <span className="text-sm font-mono text-muted-foreground">0</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs text-muted-foreground">
                          {run.startedAt ? format(new Date(run.startedAt), 'MMM d, HH:mm') : '--'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs font-mono text-muted-foreground">
                          {formatDuration(duration)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          {run.status === 'running' && (
                            <Link href={`/migrations/${run.id}/live`}>
                              <Button variant="ghost" size="sm" data-testid={`button-view-live-${run.id}`}>
                                Live
                              </Button>
                            </Link>
                          )}
                          <Link href={`/migrations/${run.id}/report`}>
                            <Button variant="ghost" size="sm" data-testid={`button-view-report-${run.id}`}>
                              Report
                            </Button>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
