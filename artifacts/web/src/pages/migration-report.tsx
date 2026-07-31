import { useParams } from 'wouter';
import {
  useGetMigrationRunReport,
  useGetMigrationRun,
  useListMigrationJobs,
} from '@workspace/api-client-react';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/stat-card';
import { StatusBadge } from '@/components/status-badge';
import { Database, CheckCircle2, AlertCircle, Clock } from 'lucide-react';
import { formatBytes, formatNumber, formatDuration, formatPercentage } from '@/lib/format';
import { format } from 'date-fns';

export default function MigrationReport() {
  const params = useParams();
  const id = params.id as string;

  const { data: report, isLoading: reportLoading } = useGetMigrationRunReport(id);
  const { data: run } = useGetMigrationRun(id);
  const { data: jobsData } = useListMigrationJobs(id, { limit: 200 });

  const jobs = jobsData?.items || [];

  if (reportLoading || !report || !run) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-sm text-muted-foreground">Loading report...</div>
      </div>
    );
  }

  const duration = report.elapsedMs;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">Migration Report</h1>
        <p className="text-sm text-muted-foreground">
          Run <code className="font-mono text-xs">{id.slice(0, 8)}</code> • 
          <StatusBadge status={report.status} className="ml-2" />
        </p>
      </div>

      {/* Summary Stats */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Messages"
          value={formatNumber(report.copiedMessages)}
          subtitle={`of ${formatNumber(report.totalMessages)}`}
          icon={Database}
        />
        <StatCard
          title="Data Transferred"
          value={formatBytes(report.copiedBytes)}
          icon={CheckCircle2}
        />
        <StatCard
          title="Accounts Completed"
          value={`${report.completedAccounts}/${report.totalAccounts}`}
          icon={CheckCircle2}
        />
        <StatCard
          title="Duration"
          value={formatDuration(duration)}
          icon={Clock}
        />
      </div>

      {/* Verification Pass Rate */}
      {report.verificationPassRate !== null && (
        <Card className="p-6">
          <h2 className="font-display font-semibold mb-4">Verification Pass Rate</h2>
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <div className="h-4 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full transition-all ${
                    report.verificationPassRate >= 0.95
                      ? 'bg-emerald-500'
                      : report.verificationPassRate >= 0.8
                      ? 'bg-amber-500'
                      : 'bg-destructive'
                  }`}
                  style={{ width: `${report.verificationPassRate * 100}%` }}
                />
              </div>
            </div>
            <span className="text-2xl font-mono font-bold">
              {formatPercentage(report.verificationPassRate)}
            </span>
          </div>
        </Card>
      )}

      {/* Retry Recommendations */}
      {report.retryRecommendations.length > 0 && (
        <Card className="border-amber-500/50 bg-amber-500/5">
          <div className="border-b p-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-amber-600" />
              <h2 className="font-display font-semibold text-amber-900 dark:text-amber-100">
                Retry Recommendations
              </h2>
            </div>
          </div>
          <div className="p-4 space-y-3">
            {report.retryRecommendations.map((rec, idx) => (
              <div
                key={idx}
                className="rounded-md border border-amber-500/30 bg-background p-3"
                data-testid={`retry-recommendation-${idx}`}
              >
                <p className="text-sm font-mono font-medium">{rec.username}</p>
                <p className="text-xs text-muted-foreground mt-1">{rec.reason}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Per-Account Results */}
      <Card>
        <div className="border-b p-4">
          <h2 className="font-display font-semibold">Per-Account Results</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Account ID
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Stage
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Folders
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Messages
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Data
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Started
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Completed
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {jobs.map((job) => (
                <tr key={job.id} className="hover:bg-muted/50" data-testid={`row-job-${job.id}`}>
                  <td className="px-4 py-3">
                    <code className="text-xs font-mono">{job.sourceAccountId.slice(0, 8)}</code>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={job.stage} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={job.status} />
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-mono">
                      {job.completedFolders}/{job.totalFolders}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-mono">
                      {formatNumber(job.copiedMessages)}/{formatNumber(job.totalMessages)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-mono">{formatBytes(job.copiedBytes)}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs text-muted-foreground">
                      {job.startedAt ? format(new Date(job.startedAt), 'MMM d, HH:mm') : '--'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs text-muted-foreground">
                      {job.completedAt ? format(new Date(job.completedAt), 'MMM d, HH:mm') : '--'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
