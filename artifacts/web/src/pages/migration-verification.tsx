import { useParams } from 'wouter';
import {
  useListVerificationResults,
  type VerificationStatus,
} from '@workspace/api-client-react';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/status-badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useState } from 'react';
import { AlertCircle } from 'lucide-react';

export default function MigrationVerification() {
  const params = useParams();
  const id = params.id as string;

  const [statusFilter, setStatusFilter] = useState<VerificationStatus | undefined>(undefined);

  const { data: verificationData, isLoading } = useListVerificationResults(id, {
    status: statusFilter,
    limit: 200,
  });

  const results = verificationData?.items || [];
  const failedResults = results.filter(r => r.status === 'failed_verification');

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-sm text-muted-foreground">Loading verification results...</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">Verification Results</h1>
        <p className="text-sm text-muted-foreground">
          Migration run <code className="font-mono text-xs">{id.slice(0, 8)}</code>
        </p>
      </div>

      {failedResults.length > 0 && (
        <Card className="border-destructive/50 bg-destructive/5 p-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-destructive mt-0.5" />
            <div>
              <p className="font-medium text-destructive">Verification Failures</p>
              <p className="text-sm text-destructive/90 mt-1">
                {failedResults.length} folder{failedResults.length !== 1 ? 's' : ''} failed verification
              </p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <div className="border-b p-4">
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as VerificationStatus)}>
            <SelectTrigger className="w-64" data-testid="select-status">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="verified">Verified</SelectItem>
              <SelectItem value="failed_verification">Failed Verification</SelectItem>
              <SelectItem value="in_progress">In Progress</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="error">Error</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Source Folder
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Destination Folder
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Server Count
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Copied
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Missing
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Sample
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {results.map((result) => (
                <tr
                  key={result.id}
                  className={`hover:bg-muted/50 ${
                    result.status === 'failed_verification' ? 'bg-destructive/5' : ''
                  }`}
                  data-testid={`row-verification-${result.id}`}
                >
                  <td className="px-4 py-3">
                    <span className="text-sm font-mono">{result.sourceFolder}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-mono text-muted-foreground">
                      {result.destinationFolder}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-mono">{result.serverCount}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-mono">{result.copiedCount}</span>
                  </td>
                  <td className="px-4 py-3">
                    {result.missingCount > 0 ? (
                      <span className="text-sm font-mono text-destructive font-medium">
                        {result.missingCount}
                      </span>
                    ) : (
                      <span className="text-sm font-mono text-muted-foreground">0</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-mono text-muted-foreground">
                      {result.samplePassed}/{result.sampleSize}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={result.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {results.length === 0 && (
          <div className="p-12 text-center text-muted-foreground">
            <p className="text-sm">No verification results yet</p>
          </div>
        )}
      </Card>
    </div>
  );
}
