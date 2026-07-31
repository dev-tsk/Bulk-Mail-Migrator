import { useState, useEffect, useRef } from 'react';
import { useParams } from 'wouter';
import {
  useGetMigrationRun,
  usePauseMigrationRun,
  useResumeMigrationRun,
  useCancelMigrationRun,
  getGetMigrationRunQueryKey,
  type MigrationProgressEvent,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/status-badge';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import { Pause, Play, StopCircle, Activity } from 'lucide-react';
import { formatBytes, formatNumber, formatDuration, formatRate } from '@/lib/format';

interface AccountProgressState {
  sourceAccountId: string;
  username: string;
  stage: string;
  status: string;
  currentFolder: string | null;
  copiedMessages: number;
  totalMessages: number;
  copiedBytes: number;
  totalBytes: number;
  errorCount: number;
  retryCount: number;
}

export default function MigrationLive() {
  const params = useParams();
  const id = params.id as string;
  const { data: run } = useGetMigrationRun(id);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [overallProgress, setOverallProgress] = useState<MigrationProgressEvent['overallProgress']>(null);
  const [accountProgressMap, setAccountProgressMap] = useState<Map<string, AccountProgressState>>(new Map());
  const eventSourceRef = useRef<EventSource | null>(null);

  const pauseMutation = usePauseMigrationRun({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetMigrationRunQueryKey(id) });
        toast({ title: 'Migration paused' });
      },
    },
  });

  const resumeMutation = useResumeMigrationRun({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetMigrationRunQueryKey(id) });
        toast({ title: 'Migration resumed' });
      },
    },
  });

  const cancelMutation = useCancelMigrationRun({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetMigrationRunQueryKey(id) });
        toast({ title: 'Migration cancelled' });
      },
    },
  });

  useEffect(() => {
    if (!id) return;

    const es = new EventSource(`/api/migrations/${id}/progress`);
    eventSourceRef.current = es;

    es.onmessage = (e) => {
      try {
        const event = JSON.parse(e.data) as MigrationProgressEvent;

        if (event.overallProgress) {
          setOverallProgress(event.overallProgress);
        }

        if (event.accountProgress) {
          const ap = event.accountProgress;
          if (ap.sourceAccountId) {
            setAccountProgressMap((prev) => {
              const newMap = new Map(prev);
              newMap.set(ap.sourceAccountId!, {
                sourceAccountId: ap.sourceAccountId!,
                username: ap.username || '',
                stage: ap.stage || 'pending',
                status: ap.status || 'pending',
                currentFolder: ap.currentFolder || null,
                copiedMessages: ap.copiedMessages || 0,
                totalMessages: ap.totalMessages || 0,
                copiedBytes: ap.copiedBytes || 0,
                totalBytes: ap.totalBytes || 0,
                errorCount: ap.errorCount || 0,
                retryCount: ap.retryCount || 0,
              });
              return newMap;
            });
          }
        }

        if (event.error && event.error.message) {
          toast({
            title: 'Migration error',
            description: event.error.message,
            variant: 'destructive',
          });
        }
      } catch (err) {
        console.error('Failed to parse SSE event:', err);
      }
    };

    es.onerror = () => {
      es.close();
    };

    return () => {
      es.close();
    };
  }, [id, toast]);

  if (!run) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-sm text-muted-foreground">Loading migration...</div>
      </div>
    );
  }

  const accountProgressList = Array.from(accountProgressMap.values());
  const messageProgress = run.totalMessages > 0
    ? (run.copiedMessages / run.totalMessages) * 100
    : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Live Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Migration run <code className="font-mono text-xs">{id.slice(0, 8)}</code>
          </p>
        </div>
        <div className="flex gap-2">
          {run.status === 'running' && (
            <Button
              variant="outline"
              onClick={() => pauseMutation.mutate({ id })}
              disabled={pauseMutation.isPending}
              data-testid="button-pause"
            >
              <Pause className="h-4 w-4 mr-2" />
              Pause
            </Button>
          )}
          {run.status === 'paused' && (
            <Button
              onClick={() => resumeMutation.mutate({ id })}
              disabled={resumeMutation.isPending}
              data-testid="button-resume"
            >
              <Play className="h-4 w-4 mr-2" />
              Resume
            </Button>
          )}
          {(run.status === 'running' || run.status === 'paused') && (
            <Button
              variant="destructive"
              onClick={() => cancelMutation.mutate({ id })}
              disabled={cancelMutation.isPending}
              data-testid="button-cancel"
            >
              <StopCircle className="h-4 w-4 mr-2" />
              Cancel
            </Button>
          )}
        </div>
      </div>

      {/* Overall Progress Strip */}
      <Card className="border-primary/50 bg-primary/5">
        <div className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                <Activity className="h-5 w-5 text-primary" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-lg font-semibold">Overall Progress</span>
                  <StatusBadge status={run.status} />
                </div>
                <p className="text-sm text-muted-foreground">
                  {run.completedAccounts} / {run.totalAccounts} accounts completed
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-2xl font-mono font-bold">
                {formatNumber(run.copiedMessages)} / {formatNumber(run.totalMessages)}
              </p>
              <p className="text-xs text-muted-foreground">messages</p>
            </div>
          </div>

          <Progress value={messageProgress} className="h-3" />

          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">Data Transferred</p>
              <p className="font-mono text-sm font-medium">{formatBytes(run.copiedBytes)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Errors</p>
              <p className={`font-mono text-sm font-medium ${run.errorCount > 0 ? 'text-destructive' : ''}`}>
                {run.errorCount}
              </p>
            </div>
            {overallProgress?.emailsPerSecond && (
              <div>
                <p className="text-xs text-muted-foreground">Throughput</p>
                <p className="font-mono text-sm font-medium">
                  {formatRate(overallProgress.emailsPerSecond, 'msg/s')}
                </p>
              </div>
            )}
            {overallProgress?.etaMs && (
              <div>
                <p className="text-xs text-muted-foreground">ETA</p>
                <p className="font-mono text-sm font-medium">
                  {formatDuration(overallProgress.etaMs)}
                </p>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Per-Account Job Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {accountProgressList.map((ap) => {
          const progress = ap.totalMessages > 0 ? (ap.copiedMessages / ap.totalMessages) * 100 : 0;

          return (
            <Card key={ap.sourceAccountId} className="p-4" data-testid={`card-account-${ap.sourceAccountId}`}>
              <div className="mb-3 flex items-start justify-between">
                <div className="flex-1 min-w-0">
                  <p className="truncate text-sm font-mono font-medium">{ap.username}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <StatusBadge status={ap.stage} />
                    <StatusBadge status={ap.status} />
                  </div>
                </div>
              </div>

              {ap.currentFolder && (
                <p className="mb-2 truncate text-xs text-muted-foreground">
                  Folder: <span className="font-mono">{ap.currentFolder}</span>
                </p>
              )}

              <Progress value={progress} className="mb-2 h-2" />

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="text-muted-foreground">Messages</p>
                  <p className="font-mono font-medium">
                    {formatNumber(ap.copiedMessages)}/{formatNumber(ap.totalMessages)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Data</p>
                  <p className="font-mono font-medium">{formatBytes(ap.copiedBytes)}</p>
                </div>
                {ap.errorCount > 0 && (
                  <div>
                    <p className="text-muted-foreground">Errors</p>
                    <p className="font-mono font-medium text-destructive">{ap.errorCount}</p>
                  </div>
                )}
                {ap.retryCount > 0 && (
                  <div>
                    <p className="text-muted-foreground">Retries</p>
                    <p className="font-mono font-medium text-amber-600">{ap.retryCount}</p>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {accountProgressList.length === 0 && (
        <Card className="p-12">
          <div className="text-center text-muted-foreground">
            <Activity className="mx-auto h-12 w-12 opacity-50" />
            <p className="mt-2 text-sm">Waiting for account progress updates...</p>
          </div>
        </Card>
      )}
    </div>
  );
}
