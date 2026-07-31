import { useState } from 'react';
import {
  useListSourceAccounts,
  useEnableSourceAccount,
  useDisableSourceAccount,
  useTestSourceAccountConnection,
  useDiscoverSourceAccountFolders,
  getListSourceAccountsQueryKey,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/status-badge';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Search, Upload, TestTube, FolderOpen } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { DiscoveredFolder } from '@workspace/api-client-react';

export default function Accounts() {
  const [search, setSearch] = useState('');
  const [foldersDialogOpen, setFoldersDialogOpen] = useState(false);
  const [discoveredFolders, setDiscoveredFolders] = useState<DiscoveredFolder[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);

  const { data: accountsData, isLoading } = useListSourceAccounts();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const enableMutation = useEnableSourceAccount({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListSourceAccountsQueryKey() });
        toast({ title: 'Account enabled' });
      },
    },
  });

  const disableMutation = useDisableSourceAccount({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListSourceAccountsQueryKey() });
        toast({ title: 'Account disabled' });
      },
    },
  });

  const testMutation = useTestSourceAccountConnection({
    mutation: {
      onSuccess: (result) => {
        if (result.success) {
          toast({
            title: 'Connection successful',
            description: `Latency: ${result.latencyMs}ms, Folders: ${result.folderCount || 0}`,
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

  const discoverMutation = useDiscoverSourceAccountFolders({
    mutation: {
      onSuccess: (result) => {
        setDiscoveredFolders(result.folders);
        setFoldersDialogOpen(true);
      },
      onError: () => {
        toast({
          title: 'Discovery failed',
          description: 'Could not discover folders',
          variant: 'destructive',
        });
      },
    },
  });

  const accounts = accountsData?.items || [];
  const filteredAccounts = accounts.filter(
    (acc) =>
      acc.username.toLowerCase().includes(search.toLowerCase()) ||
      acc.host.toLowerCase().includes(search.toLowerCase()) ||
      (acc.groupName && acc.groupName.toLowerCase().includes(search.toLowerCase()))
  );

  const handleToggle = (id: string, currentStatus: string) => {
    if (currentStatus === 'active') {
      disableMutation.mutate({ id });
    } else {
      enableMutation.mutate({ id });
    }
  };

  const handleTest = (id: string) => {
    testMutation.mutate({ id });
  };

  const handleDiscover = (id: string) => {
    setSelectedAccountId(id);
    discoverMutation.mutate({ id });
  };

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-sm text-muted-foreground">Loading accounts...</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Source Accounts</h1>
          <p className="text-sm text-muted-foreground">
            {accounts.length} IMAP accounts configured
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" data-testid="button-import-csv">
            <Upload className="h-4 w-4 mr-2" />
            Import CSV
          </Button>
          <Button data-testid="button-add-account">
            <Plus className="h-4 w-4 mr-2" />
            Add Account
          </Button>
        </div>
      </div>

      <Card>
        <div className="border-b p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by username, host, or group..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
              data-testid="input-search-accounts"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Enabled
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Username
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Host
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Port
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Group
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Tags
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Status
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredAccounts.map((account) => (
                <tr key={account.id} className="hover:bg-muted/50" data-testid={`row-account-${account.id}`}>
                  <td className="px-4 py-3">
                    <Switch
                      checked={account.status === 'active'}
                      onCheckedChange={() => handleToggle(account.id, account.status)}
                      data-testid={`switch-enable-${account.id}`}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-mono">{account.username}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-mono">{account.host}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-mono text-muted-foreground">{account.port}</span>
                  </td>
                  <td className="px-4 py-3">
                    {account.groupName && (
                      <span className="text-xs rounded bg-muted px-2 py-1 font-medium">
                        {account.groupName}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      {account.tags.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="text-xs rounded bg-primary/10 px-2 py-0.5 font-medium text-primary"
                        >
                          {tag}
                        </span>
                      ))}
                      {account.tags.length > 2 && (
                        <span className="text-xs text-muted-foreground">
                          +{account.tags.length - 2}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={account.status} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleTest(account.id)}
                        disabled={testMutation.isPending}
                        data-testid={`button-test-${account.id}`}
                      >
                        <TestTube className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDiscover(account.id)}
                        disabled={discoverMutation.isPending}
                        data-testid={`button-discover-${account.id}`}
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={foldersDialogOpen} onOpenChange={setFoldersDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Discovered Folders</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {discoveredFolders.map((folder, idx) => (
              <div
                key={idx}
                className="rounded border px-3 py-2 text-sm font-mono"
                data-testid={`folder-item-${idx}`}
              >
                {folder.path}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
