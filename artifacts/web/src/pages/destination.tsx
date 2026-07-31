import { useState } from 'react';
import {
  useGetDestinationAccount,
  useSetDestinationAccount,
  useTestDestinationConnection,
  useListDestinationFolders,
  getGetDestinationAccountQueryKey,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StatusBadge } from '@/components/status-badge';
import { useToast } from '@/hooks/use-toast';
import { TestTube, FolderOpen, Save, Server } from 'lucide-react';
import { format } from 'date-fns';

export default function Destination() {
  const { data: destination } = useGetDestinationAccount();
  const { data: foldersData } = useListDestinationFolders();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [host, setHost] = useState(destination?.host || '');
  const [port, setPort] = useState(destination?.port.toString() || '993');
  const [username, setUsername] = useState(destination?.username || '');
  const [password, setPassword] = useState('');

  const setDestinationMutation = useSetDestinationAccount({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetDestinationAccountQueryKey() });
        toast({ title: 'Destination account saved' });
        setPassword('');
      },
      onError: () => {
        toast({
          title: 'Failed to save destination',
          variant: 'destructive',
        });
      },
    },
  });

  const testMutation = useTestDestinationConnection({
    mutation: {
      onSuccess: (result) => {
        if (result.success) {
          toast({
            title: 'Connection successful',
            description: `Latency: ${result.latencyMs}ms`,
          });
        } else {
          toast({
            title: 'Connection failed',
            description: result.error || 'Unknown error',
            variant: 'destructive',
          });
        }
      },
    },
  });

  const handleSave = () => {
    if (!host || !port || !username || !password) {
      toast({
        title: 'Missing fields',
        description: 'All fields are required',
        variant: 'destructive',
      });
      return;
    }

    setDestinationMutation.mutate({
      data: {
        host,
        port: parseInt(port),
        username,
        password,
      },
    });
  };

  const handleTest = () => {
    if (!destination) {
      toast({
        title: 'No destination configured',
        description: 'Save the destination account first',
        variant: 'destructive',
      });
      return;
    }
    testMutation.mutate();
  };

  const folders = foldersData?.folders || [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">Destination Account</h1>
        <p className="text-sm text-muted-foreground">
          Fastmail archive account configuration
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
              <Server className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-display font-semibold">Connection Settings</h2>
              <p className="text-xs text-muted-foreground">IMAP credentials for the destination</p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="host">Host</Label>
              <Input
                id="host"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="imap.fastmail.com"
                data-testid="input-host"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="port">Port</Label>
              <Input
                id="port"
                type="number"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                placeholder="993"
                data-testid="input-port"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="archive@fastmail.com"
                data-testid="input-username"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password to update"
                data-testid="input-password"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                onClick={handleSave}
                disabled={setDestinationMutation.isPending}
                className="flex-1"
                data-testid="button-save"
              >
                <Save className="h-4 w-4 mr-2" />
                Save Configuration
              </Button>
              <Button
                variant="outline"
                onClick={handleTest}
                disabled={testMutation.isPending || !destination}
                data-testid="button-test"
              >
                <TestTube className="h-4 w-4 mr-2" />
                Test
              </Button>
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
              <FolderOpen className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-display font-semibold">Status & Folders</h2>
              <p className="text-xs text-muted-foreground">Current account status and folder structure</p>
            </div>
          </div>

          {destination ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-md border p-3">
                <span className="text-sm font-medium">Status</span>
                <StatusBadge status={destination.status} />
              </div>

              {destination.lastTestedAt && (
                <div className="flex items-center justify-between rounded-md border p-3">
                  <span className="text-sm font-medium">Last Tested</span>
                  <span className="text-xs font-mono text-muted-foreground">
                    {format(new Date(destination.lastTestedAt), 'MMM d, yyyy HH:mm')}
                  </span>
                </div>
              )}

              {destination.lastError && (
                <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3">
                  <p className="text-xs font-medium text-destructive">Last Error</p>
                  <p className="mt-1 text-xs font-mono text-destructive/90">
                    {destination.lastError}
                  </p>
                </div>
              )}

              {folders.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Discovered Folders ({folders.length})</p>
                  <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border p-3">
                    {folders.map((folder, idx) => (
                      <div
                        key={idx}
                        className="text-xs font-mono text-muted-foreground"
                        data-testid={`folder-${idx}`}
                      >
                        {folder.path}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-48 items-center justify-center rounded-md border border-dashed">
              <div className="text-center">
                <Server className="mx-auto h-8 w-8 text-muted-foreground/50" />
                <p className="mt-2 text-sm font-medium text-muted-foreground">
                  No destination configured
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Enter connection details to get started
                </p>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
