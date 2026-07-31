import { useState, useRef } from 'react';
import {
  useListSourceAccounts,
  useCreateSourceAccount,
  useImportSourceAccountsCsv,
  useEnableSourceAccount,
  useDisableSourceAccount,
  useTestSourceAccountConnection,
  useDiscoverSourceAccountFolders,
  getListSourceAccountsQueryKey,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StatusBadge } from '@/components/status-badge';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Plus, Search, Upload, TestTube, FolderOpen, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { DiscoveredFolder } from '@workspace/api-client-react';

const addAccountSchema = z.object({
  host: z.string().min(1, 'Host is required'),
  port: z.coerce.number().int().min(1).max(65535).default(993),
  username: z.string().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
  groupName: z.string().optional(),
  notes: z.string().optional(),
});

type AddAccountValues = z.infer<typeof addAccountSchema>;

export default function Accounts() {
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [foldersDialogOpen, setFoldersDialogOpen] = useState(false);
  const [discoveredFolders, setDiscoveredFolders] = useState<DiscoveredFolder[]>([]);
  const [importFile, setImportFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: accountsData, isLoading } = useListSourceAccounts();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const form = useForm<AddAccountValues>({
    resolver: zodResolver(addAccountSchema),
    defaultValues: { host: '', port: 993, username: '', password: '', groupName: '', notes: '' },
  });

  const createMutation = useCreateSourceAccount({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListSourceAccountsQueryKey() });
        toast({ title: 'Account added' });
        setAddOpen(false);
        form.reset();
      },
      onError: () => {
        toast({ title: 'Failed to add account', variant: 'destructive' });
      },
    },
  });

  const importMutation = useImportSourceAccountsCsv({
    mutation: {
      onSuccess: (result) => {
        queryClient.invalidateQueries({ queryKey: getListSourceAccountsQueryKey() });
        toast({
          title: 'Import complete',
          description: `Inserted: ${result.inserted}, Updated: ${result.updated}, Failed: ${result.failed}`,
        });
        setImportOpen(false);
        setImportFile(null);
      },
      onError: () => {
        toast({ title: 'Import failed', variant: 'destructive' });
      },
    },
  });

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
            description: `Latency: ${result.latencyMs}ms, Folders: ${result.folderCount ?? 0}`,
          });
        } else {
          toast({
            title: 'Connection failed',
            description: result.error ?? 'Unknown error',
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
        toast({ title: 'Discovery failed', description: 'Could not discover folders', variant: 'destructive' });
      },
    },
  });

  const accounts = accountsData?.items ?? [];
  const filteredAccounts = accounts.filter(
    (acc) =>
      acc.username.toLowerCase().includes(search.toLowerCase()) ||
      acc.host.toLowerCase().includes(search.toLowerCase()) ||
      (acc.groupName && acc.groupName.toLowerCase().includes(search.toLowerCase())),
  );

  const handleToggle = (id: string, currentStatus: string) => {
    if (currentStatus === 'active') {
      disableMutation.mutate({ id });
    } else {
      enableMutation.mutate({ id });
    }
  };

  const onSubmitAdd = (values: AddAccountValues) => {
    createMutation.mutate({
      data: {
        host: values.host,
        port: values.port,
        username: values.username,
        password: values.password,
        groupName: values.groupName || null,
        notes: values.notes || null,
        tags: [],
      },
    });
  };

  const handleImportSubmit = () => {
    if (!importFile) return;
    const formData = new FormData();
    formData.append('file', importFile);
    importMutation.mutate({ data: formData as never });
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
          <p className="text-sm text-muted-foreground">{accounts.length} IMAP accounts configured</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setImportOpen(true)} data-testid="button-import-csv">
            <Upload className="h-4 w-4 mr-2" />
            Import CSV
          </Button>
          <Button onClick={() => setAddOpen(true)} data-testid="button-add-account">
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
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Enabled</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Username</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Host</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Port</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Group</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Tags</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Status</th>
                <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredAccounts.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    No accounts found. Add one above or import a CSV.
                  </td>
                </tr>
              )}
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
                      <span className="text-xs rounded bg-muted px-2 py-1 font-medium">{account.groupName}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1 flex-wrap">
                      {account.tags.slice(0, 2).map((tag) => (
                        <span key={tag} className="text-xs rounded bg-primary/10 px-2 py-0.5 font-medium text-primary">
                          {tag}
                        </span>
                      ))}
                      {account.tags.length > 2 && (
                        <span className="text-xs text-muted-foreground">+{account.tags.length - 2}</span>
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
                        onClick={() => testMutation.mutate({ id: account.id })}
                        disabled={testMutation.isPending}
                        data-testid={`button-test-${account.id}`}
                        title="Test connection"
                      >
                        <TestTube className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => discoverMutation.mutate({ id: account.id })}
                        disabled={discoverMutation.isPending}
                        data-testid={`button-discover-${account.id}`}
                        title="Discover folders"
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

      {/* Add Account Dialog */}
      <Dialog open={addOpen} onOpenChange={(open) => { setAddOpen(open); if (!open) form.reset(); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Source Account</DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmitAdd)} className="space-y-4">
              <FormField
                control={form.control}
                name="host"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>IMAP Host</FormLabel>
                    <FormControl>
                      <Input placeholder="imap.example.com" data-testid="input-host" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="port"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Port</FormLabel>
                    <FormControl>
                      <Input type="number" placeholder="993" data-testid="input-port" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="username"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Username</FormLabel>
                    <FormControl>
                      <Input placeholder="user@example.com" data-testid="input-username" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Password</FormLabel>
                    <FormControl>
                      <Input type="password" placeholder="••••••••" data-testid="input-password" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="groupName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Group (optional)</FormLabel>
                    <FormControl>
                      <Input placeholder="e.g. Engineering" data-testid="input-group-name" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Notes (optional)</FormLabel>
                    <FormControl>
                      <Input placeholder="Any notes about this account" data-testid="input-notes" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createMutation.isPending} data-testid="button-submit-add-account">
                  {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Add Account
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Import CSV Dialog */}
      <Dialog open={importOpen} onOpenChange={(open) => { setImportOpen(open); if (!open) setImportFile(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Import Accounts from CSV</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              CSV must have a header row with columns:{' '}
              <code className="text-xs bg-muted px-1 py-0.5 rounded">
                host, port, username, password, groupName, tags, notes
              </code>
              . Tags are semicolon-separated.
            </p>
            <div className="space-y-2">
              <Label htmlFor="csv-file">CSV File</Label>
              <input
                id="csv-file"
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                data-testid="input-csv-file"
                onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="button-choose-file"
                >
                  <Upload className="mr-2 h-4 w-4" />
                  {importFile ? importFile.name : 'Choose file'}
                </Button>
                {importFile && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => { setImportFile(null); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleImportSubmit}
              disabled={!importFile || importMutation.isPending}
              data-testid="button-submit-import"
            >
              {importMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Import
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Discovered Folders Dialog */}
      <Dialog open={foldersDialogOpen} onOpenChange={setFoldersDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Discovered Folders ({discoveredFolders.length})</DialogTitle>
          </DialogHeader>
          <div className="space-y-1">
            {discoveredFolders.map((folder, idx) => (
              <div
                key={idx}
                className="rounded border px-3 py-2 text-sm font-mono"
                data-testid={`folder-item-${idx}`}
              >
                {folder.path}
              </div>
            ))}
            {discoveredFolders.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">No folders found.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
