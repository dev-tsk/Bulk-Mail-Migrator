import { useState, useEffect } from 'react';
import {
  useGetSettings,
  useUpdateSettings,
  getGetSettingsQueryKey,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Settings as SettingsIcon, Save, Lock } from 'lucide-react';

export default function Settings() {
  const { data: settings } = useGetSettings();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [concurrencyLimit, setConcurrencyLimit] = useState(10);
  const [batchSize, setBatchSize] = useState(50);
  const [retryLimit, setRetryLimit] = useState(3);
  const [retryDelayMs, setRetryDelayMs] = useState(5000);

  useEffect(() => {
    if (settings) {
      setConcurrencyLimit(settings.concurrencyLimit);
      setBatchSize(settings.batchSize);
      setRetryLimit(settings.retryLimit);
      setRetryDelayMs(settings.retryDelayMs);
    }
  }, [settings]);

  const updateMutation = useUpdateSettings({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
        toast({ title: 'Settings saved' });
      },
      onError: () => {
        toast({
          title: 'Failed to save settings',
          variant: 'destructive',
        });
      },
    },
  });

  const handleSave = () => {
    updateMutation.mutate({
      data: {
        concurrencyLimit,
        batchSize,
        retryLimit,
        retryDelayMs,
      },
    });
  };

  if (!settings) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-sm text-muted-foreground">Loading settings...</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure migration performance and retry behavior
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
              <SettingsIcon className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-display font-semibold">Performance Settings</h2>
              <p className="text-xs text-muted-foreground">Control concurrency and batch sizes</p>
            </div>
          </div>

          <div className="space-y-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Concurrency Limit</Label>
                <span className="text-sm font-mono font-medium" data-testid="value-concurrency">
                  {concurrencyLimit}
                </span>
              </div>
              <Slider
                value={[concurrencyLimit]}
                onValueChange={(v) => setConcurrencyLimit(v[0])}
                min={1}
                max={20}
                step={1}
                data-testid="slider-concurrency"
              />
              <p className="text-xs text-muted-foreground">
                Number of source accounts to migrate concurrently
              </p>
            </div>

            <div className="space-y-3">
              <Label htmlFor="batchSize">Batch Size</Label>
              <Input
                id="batchSize"
                type="number"
                value={batchSize}
                onChange={(e) => setBatchSize(parseInt(e.target.value) || 50)}
                min={1}
                max={500}
                data-testid="input-batch-size"
              />
              <p className="text-xs text-muted-foreground">
                Number of messages to fetch per IMAP batch (1-500)
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
              <SettingsIcon className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-display font-semibold">Retry Policy</h2>
              <p className="text-xs text-muted-foreground">Configure failure retry behavior</p>
            </div>
          </div>

          <div className="space-y-6">
            <div className="space-y-3">
              <Label htmlFor="retryLimit">Retry Limit</Label>
              <Input
                id="retryLimit"
                type="number"
                value={retryLimit}
                onChange={(e) => setRetryLimit(parseInt(e.target.value) || 3)}
                min={0}
                max={10}
                data-testid="input-retry-limit"
              />
              <p className="text-xs text-muted-foreground">
                Maximum number of retries per failed operation (0-10)
              </p>
            </div>

            <div className="space-y-3">
              <Label htmlFor="retryDelay">Initial Retry Delay (ms)</Label>
              <Input
                id="retryDelay"
                type="number"
                value={retryDelayMs}
                onChange={(e) => setRetryDelayMs(parseInt(e.target.value) || 5000)}
                min={1000}
                step={1000}
                data-testid="input-retry-delay"
              />
              <p className="text-xs text-muted-foreground">
                Initial delay before retry (doubles each attempt)
              </p>
            </div>
          </div>
        </Card>
      </div>

      <Card className="p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
            <Lock className="h-5 w-5 text-muted-foreground" />
          </div>
          <div>
            <h2 className="font-display font-semibold">Security</h2>
            <p className="text-xs text-muted-foreground">Credential management</p>
          </div>
        </div>

        <Button variant="outline" disabled data-testid="button-re-encrypt">
          Re-encrypt All Credentials
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">
          Rotate encryption keys for all stored passwords (placeholder)
        </p>
      </Card>

      <div className="flex justify-end">
        <Button
          onClick={handleSave}
          disabled={updateMutation.isPending}
          data-testid="button-save-settings"
        >
          <Save className="h-4 w-4 mr-2" />
          Save Settings
        </Button>
      </div>
    </div>
  );
}
