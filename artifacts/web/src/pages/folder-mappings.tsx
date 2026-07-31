import { useState } from 'react';
import {
  useListMigrationRuns,
  useListFolderMappings,
  useCreateFolderMapping,
  useDeleteFolderMapping,
  getListFolderMappingsQueryKey,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Plus, Trash2 } from 'lucide-react';

export default function FolderMappings() {
  const { data: runsData } = useListMigrationRuns({ limit: 50 });
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const { data: mappingsData } = useListFolderMappings(selectedRunId || '', {
    query: { enabled: !!selectedRunId, queryKey: getListFolderMappingsQueryKey(selectedRunId || '') },
  });

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [sourcePattern, setSourcePattern] = useState('');
  const [destinationPattern, setDestinationPattern] = useState('');
  const [mappingType, setMappingType] = useState<'manual' | 'wildcard' | 'template'>('template');

  const createMutation = useCreateFolderMapping({
    mutation: {
      onSuccess: () => {
        if (selectedRunId) {
          queryClient.invalidateQueries({ queryKey: getListFolderMappingsQueryKey(selectedRunId) });
        }
        toast({ title: 'Mapping created' });
        setDialogOpen(false);
        setSourcePattern('');
        setDestinationPattern('');
      },
    },
  });

  const deleteMutation = useDeleteFolderMapping({
    mutation: {
      onSuccess: () => {
        if (selectedRunId) {
          queryClient.invalidateQueries({ queryKey: getListFolderMappingsQueryKey(selectedRunId) });
        }
        toast({ title: 'Mapping deleted' });
      },
    },
  });

  const runs = runsData?.items || [];
  const mappings = mappingsData?.items || [];

  const handleCreate = () => {
    if (!selectedRunId || !sourcePattern || !destinationPattern) {
      toast({
        title: 'Missing fields',
        description: 'Run, source pattern, and destination pattern are required',
        variant: 'destructive',
      });
      return;
    }

    createMutation.mutate({
      id: selectedRunId,
      data: {
        sourcePattern,
        destinationPattern,
        mappingType,
      },
    });
  };

  const handleDelete = (mappingId: string) => {
    if (!selectedRunId) return;
    deleteMutation.mutate({ id: selectedRunId, mappingId });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Folder Mappings</h1>
          <p className="text-sm text-muted-foreground">
            Configure folder mapping rules per migration run
          </p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button disabled={!selectedRunId} data-testid="button-add-mapping">
              <Plus className="h-4 w-4 mr-2" />
              Add Mapping
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New Folder Mapping</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="sourcePattern">Source Pattern</Label>
                <Input
                  id="sourcePattern"
                  value={sourcePattern}
                  onChange={(e) => setSourcePattern(e.target.value)}
                  placeholder="INBOX, Projects/*, or *"
                  data-testid="input-source-pattern"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="destinationPattern">Destination Pattern</Label>
                <Input
                  id="destinationPattern"
                  value={destinationPattern}
                  onChange={(e) => setDestinationPattern(e.target.value)}
                  placeholder="{account}/{folder}"
                  data-testid="input-destination-pattern"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="mappingType">Mapping Type</Label>
                <Select value={mappingType} onValueChange={(v) => setMappingType(v as any)}>
                  <SelectTrigger data-testid="select-mapping-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual">Manual</SelectItem>
                    <SelectItem value="wildcard">Wildcard</SelectItem>
                    <SelectItem value="template">Template</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                onClick={handleCreate}
                disabled={createMutation.isPending}
                className="w-full"
                data-testid="button-create-mapping"
              >
                Create Mapping
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <div className="border-b p-4">
          <Label htmlFor="runSelect">Select Migration Run</Label>
          <Select value={selectedRunId || ''} onValueChange={setSelectedRunId}>
            <SelectTrigger id="runSelect" className="mt-2" data-testid="select-run">
              <SelectValue placeholder="Choose a migration run" />
            </SelectTrigger>
            <SelectContent>
              {runs.map((run) => (
                <SelectItem key={run.id} value={run.id}>
                  Run {run.id.slice(0, 8)} • {run.status}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {selectedRunId ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b bg-muted/50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Source Pattern
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Destination Pattern
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Type
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Priority
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {mappings.map((mapping) => (
                  <tr key={mapping.id} className="hover:bg-muted/50" data-testid={`row-mapping-${mapping.id}`}>
                    <td className="px-4 py-3">
                      <span className="text-sm font-mono">{mapping.sourcePattern}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-sm font-mono">{mapping.destinationPattern}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs rounded bg-muted px-2 py-1 font-medium uppercase">
                        {mapping.mappingType}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-sm font-mono text-muted-foreground">{mapping.priority}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(mapping.id)}
                        disabled={deleteMutation.isPending}
                        data-testid={`button-delete-${mapping.id}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {mappings.length === 0 && (
              <div className="p-12 text-center text-muted-foreground">
                <p className="text-sm">No mappings configured</p>
              </div>
            )}
          </div>
        ) : (
          <div className="p-12 text-center text-muted-foreground">
            <p className="text-sm">Select a migration run to view mappings</p>
          </div>
        )}
      </Card>

      <Card className="p-6">
        <h2 className="font-display font-semibold mb-4">Pattern Examples</h2>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between rounded-md border p-3">
            <code className="font-mono">*</code>
            <span className="text-muted-foreground">All folders</span>
          </div>
          <div className="flex justify-between rounded-md border p-3">
            <code className="font-mono">Projects/*</code>
            <span className="text-muted-foreground">All subfolders under Projects</span>
          </div>
          <div className="flex justify-between rounded-md border p-3">
            <code className="font-mono">{'{account}/{folder}'}</code>
            <span className="text-muted-foreground">Nest under account name</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
