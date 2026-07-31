import { useState } from 'react';
import { useParams } from 'wouter';
import {
  useListAuditLogs,
  type AuditLogStatus,
} from '@workspace/api-client-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { StatusBadge } from '@/components/status-badge';
import { Download } from 'lucide-react';
import { format } from 'date-fns';

export default function MigrationLogs() {
  const params = useParams();
  const id = params.id as string;

  const [statusFilter, setStatusFilter] = useState<AuditLogStatus | undefined>(undefined);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const { data: logsData, isLoading } = useListAuditLogs(id, {
    status: statusFilter,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    limit: 100,
  });

  const logs = logsData?.items || [];

  const handleExport = () => {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (fromDate) params.set('fromDate', fromDate);
    if (toDate) params.set('toDate', toDate);
    
    window.open(`/api/migrations/${id}/audit-logs/export?${params.toString()}`, '_blank');
  };

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-sm text-muted-foreground">Loading logs...</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Audit Logs</h1>
          <p className="text-sm text-muted-foreground">
            Migration run <code className="font-mono text-xs">{id.slice(0, 8)}</code>
          </p>
        </div>
        <Button onClick={handleExport} variant="outline" data-testid="button-export">
          <Download className="h-4 w-4 mr-2" />
          Export CSV
        </Button>
      </div>

      <Card>
        <div className="border-b p-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as AuditLogStatus)}>
                <SelectTrigger data-testid="select-status">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="success">Success</SelectItem>
                  <SelectItem value="failure">Failure</SelectItem>
                  <SelectItem value="warning">Warning</SelectItem>
                  <SelectItem value="info">Info</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                placeholder="From date"
                data-testid="input-from-date"
              />
            </div>
            <div>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                placeholder="To date"
                data-testid="input-to-date"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Timestamp
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Operation
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Source Folder
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Message ID
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Details
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-muted/50" data-testid={`row-log-${log.id}`}>
                  <td className="px-4 py-3">
                    <span className="text-xs font-mono text-muted-foreground">
                      {format(new Date(log.createdAt), 'MMM d, HH:mm:ss')}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-mono">{log.operation}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-mono text-muted-foreground">
                      {log.sourceFolder || '--'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-mono text-muted-foreground">
                      {log.messageId ? log.messageId.slice(0, 16) + '...' : '--'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={log.status} />
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs text-muted-foreground">
                      {log.errorMessage || log.details || '--'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {logs.length === 0 && (
          <div className="p-12 text-center text-muted-foreground">
            <p className="text-sm">No logs found</p>
          </div>
        )}
      </Card>
    </div>
  );
}
