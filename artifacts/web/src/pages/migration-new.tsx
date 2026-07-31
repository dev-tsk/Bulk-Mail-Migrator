import { useState } from 'react';
import { useLocation } from 'wouter';
import {
  useListSourceAccounts,
  useCreateMigrationRun,
} from '@workspace/api-client-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { ChevronRight, ChevronLeft, PlayCircle } from 'lucide-react';

export default function MigrationNew() {
  const [, setLocation] = useLocation();
  const { data: accountsData } = useListSourceAccounts({ status: 'active' });
  const { toast } = useToast();

  const [step, setStep] = useState(1);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [dateFilterFrom, setDateFilterFrom] = useState('');
  const [dateFilterTo, setDateFilterTo] = useState('');

  const createMutation = useCreateMigrationRun({
    mutation: {
      onSuccess: (run) => {
        toast({ title: 'Migration created' });
        setLocation(`/migrations/${run.id}/live`);
      },
      onError: () => {
        toast({
          title: 'Failed to create migration',
          variant: 'destructive',
        });
      },
    },
  });

  const accounts = accountsData?.items || [];

  const toggleAccount = (id: string) => {
    setSelectedAccountIds((prev) =>
      prev.includes(id) ? prev.filter((aid) => aid !== id) : [...prev, id]
    );
  };

  const toggleAll = () => {
    if (selectedAccountIds.length === accounts.length) {
      setSelectedAccountIds([]);
    } else {
      setSelectedAccountIds(accounts.map((a) => a.id));
    }
  };

  const handleLaunch = () => {
    if (selectedAccountIds.length === 0) {
      toast({
        title: 'No accounts selected',
        description: 'Select at least one account',
        variant: 'destructive',
      });
      return;
    }

    createMutation.mutate({
      data: {
        sourceAccountIds: selectedAccountIds,
        dateFilterFrom: dateFilterFrom || null,
        dateFilterTo: dateFilterTo || null,
      },
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">New Migration</h1>
        <p className="text-sm text-muted-foreground">
          Configure and launch a new migration run
        </p>
      </div>

      {/* Step Indicator */}
      <div className="flex items-center gap-2">
        {[1, 2, 3].map((s) => (
          <div key={s} className="flex items-center gap-2">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium ${
                s === step
                  ? 'bg-primary text-primary-foreground'
                  : s < step
                  ? 'bg-primary/20 text-primary'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {s}
            </div>
            <span className="text-sm font-medium text-muted-foreground">
              {s === 1 ? 'Select Accounts' : s === 2 ? 'Date Filter' : 'Review & Launch'}
            </span>
            {s < 3 && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
          </div>
        ))}
      </div>

      {/* Step 1: Select Accounts */}
      {step === 1 && (
        <Card>
          <div className="border-b p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold">Select Source Accounts</h2>
              <Button
                variant="outline"
                size="sm"
                onClick={toggleAll}
                data-testid="button-toggle-all"
              >
                {selectedAccountIds.length === accounts.length ? 'Deselect All' : 'Select All'}
              </Button>
            </div>
          </div>
          <div className="p-4 space-y-3 max-h-96 overflow-y-auto">
            {accounts.map((account) => (
              <div
                key={account.id}
                className="flex items-center gap-3 rounded-md border p-3"
                data-testid={`account-item-${account.id}`}
              >
                <Checkbox
                  checked={selectedAccountIds.includes(account.id)}
                  onCheckedChange={() => toggleAccount(account.id)}
                  data-testid={`checkbox-account-${account.id}`}
                />
                <div className="flex-1">
                  <p className="text-sm font-mono font-medium">{account.username}</p>
                  <p className="text-xs text-muted-foreground">{account.host}</p>
                </div>
                {account.groupName && (
                  <span className="text-xs rounded bg-muted px-2 py-1 font-medium">
                    {account.groupName}
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="border-t p-4 flex justify-between">
            <p className="text-sm text-muted-foreground">
              {selectedAccountIds.length} account{selectedAccountIds.length !== 1 ? 's' : ''} selected
            </p>
            <Button
              onClick={() => setStep(2)}
              disabled={selectedAccountIds.length === 0}
              data-testid="button-next-step-1"
            >
              Next
              <ChevronRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* Step 2: Date Filter */}
      {step === 2 && (
        <Card className="p-6">
          <h2 className="font-display font-semibold mb-4">Date Filter (Optional)</h2>
          <p className="text-sm text-muted-foreground mb-6">
            Only migrate messages within a specific date range. Leave blank to migrate all messages.
          </p>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="dateFrom">From Date</Label>
              <Input
                id="dateFrom"
                type="date"
                value={dateFilterFrom}
                onChange={(e) => setDateFilterFrom(e.target.value)}
                data-testid="input-date-from"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dateTo">To Date</Label>
              <Input
                id="dateTo"
                type="date"
                value={dateFilterTo}
                onChange={(e) => setDateFilterTo(e.target.value)}
                data-testid="input-date-to"
              />
            </div>
          </div>

          <div className="mt-6 flex justify-between">
            <Button
              variant="outline"
              onClick={() => setStep(1)}
              data-testid="button-back-step-2"
            >
              <ChevronLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
            <Button onClick={() => setStep(3)} data-testid="button-next-step-2">
              Next
              <ChevronRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* Step 3: Review & Launch */}
      {step === 3 && (
        <Card className="p-6">
          <h2 className="font-display font-semibold mb-4">Review & Launch</h2>

          <div className="space-y-4 mb-6">
            <div className="rounded-md border p-4">
              <p className="text-sm font-medium mb-2">Selected Accounts</p>
              <p className="text-2xl font-mono font-bold">{selectedAccountIds.length}</p>
            </div>

            {(dateFilterFrom || dateFilterTo) && (
              <div className="rounded-md border p-4">
                <p className="text-sm font-medium mb-2">Date Filter</p>
                <p className="text-sm font-mono">
                  {dateFilterFrom || '(any)'} → {dateFilterTo || '(any)'}
                </p>
              </div>
            )}

            <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-4">
              <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
                Ready to Launch
              </p>
              <p className="text-xs text-amber-600 dark:text-amber-500 mt-1">
                This will start the migration immediately. Monitor progress on the live dashboard.
              </p>
            </div>
          </div>

          <div className="flex justify-between">
            <Button
              variant="outline"
              onClick={() => setStep(2)}
              data-testid="button-back-step-3"
            >
              <ChevronLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
            <Button
              onClick={handleLaunch}
              disabled={createMutation.isPending}
              data-testid="button-launch"
            >
              <PlayCircle className="mr-2 h-4 w-4" />
              Launch Migration
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
